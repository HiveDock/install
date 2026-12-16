import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash, generateKeyPairSync, sign } from 'node:crypto'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { canonical } from '../install.mjs'
import { execFileSync } from 'node:child_process'
import { authenticate, configDigest, checkIndex, checkManifest, repositories, verifyFiles } from '../scripts/publish-images.mjs'

const tag='v3.1.0-app.1.0.0'
const digest = s=>'sha256:'+createHash('sha256').update(s).digest('hex')
const archives={amd64:digest('amd64'),arm64:digest('arm64')}
const {publicKey,privateKey}=generateKeyPairSync('ed25519')
const pub=publicKey.export({type:'spki',format:'der'}).subarray(-32).toString('hex')
function signed(overrides={}) {
  const publication={format:1,purpose:'HiveDock/install:ghcr',tag,archives,...overrides}
  return {publication,signature:sign(null,Buffer.from(canonical(publication)),privateKey).toString('hex')}
}

test('only an offline signature bound to the exact tag and both architectures is accepted',async()=>{
  assert.deepEqual(await authenticate(signed(),tag,pub),archives)
  await assert.rejects(authenticate(signed(),tag))
  await assert.rejects(authenticate(signed(),tag+'1',pub))
  await assert.rejects(authenticate(signed({purpose:'release'}),tag,pub))
  await assert.rejects(authenticate(signed({archives:{arm64:archives.arm64}}),tag,pub))
  const changed=signed()
  changed.publication.archives={...archives,arm64:archives.amd64}
  await assert.rejects(authenticate(changed,tag,pub))
})
test('both archives must match before loading either one',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'ghcr-test-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  for(const name of Object.keys(archives)) writeFileSync(join(dir,'hivedock-'+name+'.tar'),name)
  await verifyFiles(dir,archives)
  writeFileSync(join(dir,'hivedock-amd64.tar'),'other')
  await assert.rejects(verifyFiles(dir,archives))
})
test('fixed destinations only and postgres stays offline',()=>{
  for(const value of ['latest','--help','v1.1.1-app.1.0.0/abc','v1.1.1-app.01.2.3'])
    assert.throws(()=>repositories(value))
  const refs=repositories(tag)
  assert.deepEqual(refs,['core','media','web','gateway'].map(r=>'ghcr.io/hivedock/'+r+':'+tag.slice(1)))
  const entries=[...refs,'postgres:16-alpine'].map(r=>({RepoTags:[r]}))
  checkManifest(entries,refs)
  assert.throws(()=>checkManifest([...entries,entries[0]],refs))
  entries[1].RepoTags.push('unexpected')
  assert.throws(()=>checkManifest(entries,refs))
})
test('an index must contain both expected Linux digests',()=>{
  const manifests=Object.keys(archives).map(architecture=>({platform:{os:'linux',architecture},digest:archives[architecture]}))
  checkIndex({manifests},archives)
  assert.throws(()=>checkIndex({manifests:manifests.slice(0,1)},archives))
  manifests[0].digest=archives.arm64
  assert.throws(()=>checkIndex({manifests},archives))
})
test('config digest is taken from the archive, independent of the local engine image ID',t=>{
  const dir=mkdtempSync(join(tmpdir(),'ghcr-config-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const bytes='{"os":"linux","architecture":"arm64"}\n'
  const Config=digest(bytes).slice(7)+'.json'
  writeFileSync(join(dir,Config),bytes)
  const file=join(dir,'example.tar')
  execFileSync('tar',['-cf',file,'-C',dir,Config])
  assert.equal(configDigest(file,{Config},'arm64'),digest(bytes))
  assert.throws(()=>configDigest(file,{Config},'amd64'))
  assert.throws(()=>configDigest(file,{Config:'../'+Config},'arm64'))
})

test('publish only the verified upstream PostgreSQL in addition to the four platform roles',async()=>{
  const {publishTargets}=await import('../scripts/publish-images.mjs')
  const pairs=publishTargets(tag)
  assert.equal(pairs.length,5)
  assert.deepEqual(pairs[4],['postgres:16-alpine','ghcr.io/hivedock/postgres:3.1.0-app.1.0.0'])
  assert.equal(new Set(pairs.map(([,ref])=>ref)).size,5)
  assert.throws(()=>publishTargets('latest'))
})
