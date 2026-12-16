// Never execute an imported image. The distribution private key stays offline.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync, spawnSync } from 'node:child_process'
import { createReadStream, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { canonical, key } from '../install.mjs'

const arches = ['arm64','amd64']
const roles = ['core','media','web','gateway']
const digest = /^sha256:[0-9a-f]{64}$/
const version = String.raw`(?:0|[1-9]\d{0,5})(?:\.(?:0|[1-9]\d{0,5})){2}`
export function tagVersion(tag) {
  assert.match(tag, new RegExp('^v'+version+'-app\\.'+version+'$'), 'Invalid publication tag')
  return tag.slice(1)
}

export async function authenticate({publication, signature}, tag, pub=key) {
  tagVersion(tag)
  assert.match(signature, /^[0-9a-f]{128}$/)
  const signer = await crypto.subtle.importKey('raw', Buffer.from(pub, 'hex'), 'Ed25519', false, ['verify'])
  assert(await crypto.subtle.verify('Ed25519', signer, Buffer.from(signature,'hex'),
    Buffer.from(canonical(publication))), 'Invalid publication signature')
  assert.equal(publication.format, 1)
  assert.equal(publication.purpose, 'HiveDock/install:ghcr')
  assert.equal(publication.tag, tag)
  assert.deepEqual(Object.keys(publication.archives).sort(), [...arches].sort())
  for (const arch of arches) assert.match(publication.archives[arch], digest)
  return publication.archives
}

export async function verifyFiles(directory, archives) {
  for (const arch of arches) {
    const hash = createHash('sha256')
    for await (const part of createReadStream(join(directory,'hivedock-'+arch+'.tar'))) hash.update(part)
    assert.equal('sha256:'+hash.digest('hex'), archives[arch], 'Wrong archive for '+arch)
  }
}
export function repositories(tag) {
  const stamp = tagVersion(tag)
  return roles.map(role => 'ghcr.io/hivedock/'+role+':'+stamp)
}
// Keep the upstream offline name. Online users only need GHCR.
export function publishTargets(tag) {
  const pairs = repositories(tag).map(name=>[name,name])
  pairs.push(['postgres:16-alpine','ghcr.io/hivedock/postgres:'+tagVersion(tag)])
  return pairs
}

export function checkManifest(entries, refs) {
  const tags = entries.map(({RepoTags}) => {
    assert.equal(RepoTags.length, 1)
    return RepoTags[0]
  })
  assert.deepEqual(tags.sort(), [...refs,'postgres:16-alpine'].sort())
}

// Containerd may expose the index or manifest as .Id. The registry's
// manifest.config.digest always hashes the exact configuration bytes.
export function configDigest(file, entry, arch) {
  assert.match(entry.Config, /^(?:blobs\/sha256\/[0-9a-f]{64}|[0-9a-f]{64}\.json)$/)
  const raw = execFileSync('tar',['-xOf',file,entry.Config],{maxBuffer:8*1024*1024})
  const config = JSON.parse(raw)
  assert.equal(config.os,'linux')
  assert.equal(config.architecture,arch)
  const sha = createHash('sha256').update(raw).digest('hex')
  assert(entry.Config==='blobs/sha256/'+sha || entry.Config===sha+'.json')
  return 'sha256:'+sha
}

function run(command,...args) {
  return execFileSync(command,args,{encoding:'utf8', maxBuffer:8*1024*1024}).trim()
}
const docker = (...args) => run('docker',...args)
const inspect = ref => {
  const result = spawnSync('docker',['buildx','imagetools','inspect',ref,'--raw'],{encoding:'utf8'})
  if (result.status===0) return JSON.parse(result.stdout)
  if (result.status!==null && /: not found|manifest unknown/i.test(result.stderr)) return null
  throw Error('Cannot verify existing registry tag '+ref+': '+result.stderr)
}
export function checkIndex(index, children) {
  assert.equal(index.manifests.length, arches.length)
  for (const arch of arches) {
    const child = index.manifests.find(m=>m.platform.os==='linux' && m.platform.architecture===arch)
    assert(child && child.digest===children[arch], 'Unexpected index entry for '+arch)
  }
}

async function publish(directory, tag, archives) {
  await verifyFiles(directory,archives)
  const refs = repositories(tag)
  const targets = publishTargets(tag)
  const ids = {}
  for (const arch of arches) {
    const file = join(directory,'hivedock-'+arch+'.tar')
    const entries = JSON.parse(run('tar','-xOf',file,'manifest.json'))
    checkManifest(entries, refs)
    docker('load','--platform','linux/'+arch,'--input',file)
    ids[arch] = {}
    for (const [local,ref] of targets) {
      const [image] = JSON.parse(docker('image','inspect',local))
      assert.equal(image.Os,'linux')
      assert.equal(image.Architecture,arch)
      ids[arch][ref] = configDigest(file, entries.find(e=>e.RepoTags[0]===local), arch)
      docker('tag',local,ref+'-'+arch)
    }
  }
  // A retry may reuse an identical digest, never replace another release.
  for (const [,ref] of targets) {
    const children = {}
    const current = inspect(ref)
    for (const arch of arches) {
      const dest = ref+'-'+arch
      let manifest = inspect(dest)
      if (!manifest) {
        assert(!current, 'Cannot repair an existing release automatically')
        docker('push','--platform','linux/'+arch,dest)
        manifest = inspect(dest)
      }
      assert.equal(manifest.config.digest,ids[arch][ref], 'Remote image differs: '+dest)
      const summary = docker('buildx','imagetools','inspect',dest)
      const sha = summary.match(/^Digest:\s+(sha256:[a-f0-9]{64})$/m)?.[1]
      assert.match(sha,digest)
      assert.equal(inspect(ref.slice(0,ref.lastIndexOf(':'))+'@'+sha).config.digest,ids[arch][ref])
      children[arch] = sha
    }
    if (!current) docker('buildx','imagetools','create','-t',ref,
      ...arches.map(arch=>ref.slice(0,ref.lastIndexOf(':'))+'@'+children[arch]))
    checkIndex(inspect(ref),children)
    console.log('Verified linux/arm64 + linux/amd64',ref)
  }
}
if (process.argv[1] === import.meta.filename) {
  const [, , mode, tag, directory] = process.argv
  tagVersion(tag)
  assert(['tag','signature','publish'].includes(mode))
  if (mode!=='tag') {
    const message = JSON.parse(readFileSync(join(directory,'publication.json')))
    const archives = await authenticate(message,tag)
    if (mode==='publish') await publish(directory,tag,archives)
  }
}
