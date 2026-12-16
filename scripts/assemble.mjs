// Reconstruct the original signed tar bytes in a draft. No image is executed.
// Reuse only hash-verified public dependencies from Docker Hub or HiveDock GHCR.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync, readdirSync, writeFileSync, statSync} from 'node:fs'
import {join} from 'node:path'
import {authenticate, verifyFiles} from './publish-images.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const limit = 1024 * 1024 * 1024
export function blobSource(repo,sha) {
  assert(typeof sha==='string' && /^[a-f0-9]{64}$/.test(sha))
  const hive = ['hivedock/core','hivedock/media'].includes(repo)
  assert(hive || ['caddy','postgres','python'].includes(repo))
  const path=hive ? repo : 'library/'+repo
  const service=hive ? 'ghcr.io' : 'registry.docker.io'
  const auth = new URL(hive ? 'https://ghcr.io/token' : 'https://auth.docker.io/token')
  auth.search = new URLSearchParams({service,scope:'repository:'+path+':pull'})
  const host = hive ? 'ghcr.io' : 'registry-1.docker.io'
  return {auth, url:'https://'+host+'/v2/'+path+'/blobs/sha256:'+sha}
}
async function fetchBlob(repo, sha, size) {
  const {auth,url}=blobSource(repo,sha)
  const grant = await fetch(auth, {signal:AbortSignal.timeout(30000)})
  assert(grant.ok, 'Docker Hub grant unavailable')
  const {token} = await grant.json()
  const response = await fetch(url,{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(120000)})
  assert(response.ok, 'Upstream blob unavailable: '+repo+' '+response.status)
  const bytes = Buffer.alloc(size)
  let pos = 0
  for await (const block of response.body) {
    bytes.set(block,pos)
    pos+=block.length
  }
  assert.equal(pos,size)
  return bytes
}

export async function rebuild(parts, gaps, get=fetchBlob) {
  assert(Array.isArray(gaps) && gaps.length<=32)
  let total=parts.length, cursor=0
  for(const [offset,size,sha,repo] of gaps) {
    assert(Number.isSafeInteger(offset) && offset>=cursor && offset<=total)
    assert(Number.isSafeInteger(size) && size>0 && size<=256*1024*1024)
    blobSource(repo,sha)
    cursor=offset+size
    total+=size
  }
  assert(total>0 && total<=limit)
  const out=Buffer.alloc(total)
  let src=0, dst=0
  for(const [offset,size,sha,repo] of gaps) {
    parts.copy(out,dst,src,src+offset-dst)
    src+=offset-dst
    const blob=await get(repo,sha,size)
    assert.equal(blob.length,size)
    assert.equal(hash(blob),sha)
    blob.copy(out,offset)
    dst=offset+size
  }
  parts.copy(out,dst,src)
  return out
}
export async function assemble(dir,tag,get) {
  const read=name=>JSON.parse(readFileSync(join(dir,name)))
  const expected=await authenticate(read('publication.json'),tag)
  const layout=read('hivedock-layout.json')
  const names=readdirSync(dir)
  for (const arch of ['arm64','amd64']) {
    const prefix='hivedock-'+arch+'.part-'
    const files=names.filter(n=>n.startsWith(prefix)).sort()
    assert(files.length>0 && files.length<=128)
    files.forEach((n,i)=>assert.equal(n,prefix+String(i).padStart(3,'0')))
    assert(files.reduce((total,n)=>total+statSync(join(dir,n)).size,0)<=limit)
    const parts=Buffer.concat(files.map(n=>readFileSync(join(dir,n))))
    const archive=await rebuild(parts,layout[arch],get)
    assert.equal('sha256:'+hash(archive),expected[arch])
    writeFileSync(join(dir,'hivedock-'+arch+'.tar'),archive,{flag:'wx'})
    console.log('Verified',arch,expected[arch])
  }
  await verifyFiles(dir,expected)
}
if (process.argv[1]===import.meta.filename) await assemble(process.argv[2],process.argv[3])
