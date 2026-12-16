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

test('绿联新装和离线配置只启动常驻服务，存储检查通过后才启动使用数据的容器',()=>{
  for (const offline of [false,true]) {
    const text=render(doc,'192.168.1.5','/volume2/家庭 资料/蜂巢','8643',offline)
    const services=text.split('\nservices:\n')[1].split('\nnetworks:\n')[0]
    assert.deepEqual([...services.matchAll(/^  (\w+):$/gm)].map(m=>m[1]),['storage','db','api','backup','video','reader','web'])
    assert.doesNotMatch(text,/service_completed_successfully|restart: "no"|command: \[init\]|qa-check|sleep infinity/)
    const storage=services.split('\n  db:')[0]
    for (const value of ['network_mode: none', 'command: [storage]', 'HIVE_REQUIRE_INSTALLED: "0"', 'read_only: true','/health/ready','tmpfs:', 'healthcheck:', "os.chdir('/target')", 'os.path.isdir(p)', 'not os.path.islink(p)']) assert.ok(storage.includes(value))
    for (const name of ['db','video','reader']) {
      const spec=services.split('\n  '+name+':\n')[1].split(/\n  \w+:/)[0]
      assert.match(spec,/storage: \{condition: service_healthy\}/)
    }
  }
})

test('公开预览需显式选择，禁止跨通道和用更新清单安装',async()=>{
  const keys=await crypto.subtle.generateKey('Ed25519',true,['sign','verify'])
  const pub=Buffer.from(await crypto.subtle.exportKey('raw',keys.publicKey)).toString('hex')
  const sign=async release=>({release,signature:Buffer.from(await crypto.subtle.sign(
    'Ed25519',keys.privateKey,new TextEncoder().encode(canonical(release)))).toString('hex')})
  const preview={...doc,channel:'preview',compose:compose.replace('HIVE_RELEASE_CHANNEL: "stable"','HIVE_RELEASE_CHANNEL: "preview"')}
  const message=await sign(preview)
  await assert.rejects(verify(message,pub))
  await assert.rejects(verify(await sign(doc),pub,'preview'))
  await assert.rejects(verify(await sign({...preview,compose}),pub,'preview'))
  await assert.rejects(verify(await sign({...preview,kind:'app-update'}),pub,'preview'))
  assert.deepEqual(await verify(message,pub,'preview'),preview)
})

test('PostgreSQL 在线使用签名镜像，离线使用归档原标签',()=>{
  const mirror={...doc,images:{...images,POSTGRES:'ghcr.io/hivedock/postgres:3.1.3-app.1.0.3@sha256:'+'a'.repeat(64)}}
  const args=[mirror,'192.168.1.2','/volume1/HD','8643']
  assert.ok(render(...args).includes(mirror.images.POSTGRES))
  assert.ok(render(...args,true).includes('image: "postgres:16-alpine"'))
})
