import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {render,verify,canonical} from '../install.mjs'
const compose=readFileSync(new URL('../compose.template.yaml',import.meta.url),'utf8')
const images=Object.fromEntries(['CORE','WEB','MEDIA','GATEWAY','POSTGRES'].map(name=>[name,'ghcr.io/hivedock/'+name.toLowerCase()+':1.0.0@sha256:'+'a'.repeat(64)]))
const doc={compose,images,format:1,channel:'stable'}
test('同源挂载与离线模式',()=>{
  const text=render(doc,'192.168.1.5','/volume2/家庭 资料/蜂巢','8643',true)
  assert.equal(text.match(/babyvideo\/incoming:/g).length,1)
  assert.ok(text.includes('babyvideo:/data"'))
  assert.ok(text.includes('incoming:/inbox:ro'))
  assert.ok(!text.includes('tmp:/data/tmp') && !text.includes('media:/data/media'))
  assert.match(text,/pull_policy: never/)
  assert.doesNotMatch(text,/@[A-Z]+@|:latest|docker\.sock|privileged|@sha256:/)
})
test('拒绝路径逃逸、替换变量及公网地址',()=>{
  for (const p of ['/volume1/a/../b','/volume1/','/volume1/a$HOME','/volume1/a\nb']) assert.throws(()=>render(doc,'10.1.1.1',p))
  assert.throws(()=>render(doc,'8.8.8.8','/volume1/hive'))
})
test('跨语言清单签名与篡改',async()=>{
  const kp=await crypto.subtle.generateKey('Ed25519',true,['sign','verify'])
  const pub=Buffer.from(await crypto.subtle.exportKey('raw',kp.publicKey)).toString('hex')
  const signature=Buffer.from(await crypto.subtle.sign('Ed25519',kp.privateKey,new TextEncoder().encode(canonical(doc)))).toString('hex')
  assert.deepEqual(await verify({release:doc,signature},pub),doc)
  await assert.rejects(()=>verify({release:{...doc,compose:'changed'},signature},pub))
})
test('离线也拒绝 latest',()=>{
  assert.throws(()=>render({...doc,images:{...images,WEB:images.WEB.replace(':1.0.0@',':latest@')}},'10.1.1.1','/volume1/test','8643',true))
})

test('限制离线归档大小、摘要、架构及文件名',async()=>{
  const {offlineArchive}=await import('../install.mjs')
  const sha256='d'.repeat(64)
  const manifest={offline:{amd64:{name:'hivedock-amd64.tar',sha256,size:21}}}
  assert.equal(offlineArchive(manifest,21,sha256),'amd64')
  assert.throws(()=>offlineArchive(manifest,31,sha256))
  assert.throws(()=>offlineArchive(manifest,21,'c'.repeat(64)))
  assert.throws(()=>offlineArchive({offline:{arm64:manifest.offline.amd64}},21,sha256))
})
