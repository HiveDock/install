import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {verify, render, offlineArchive, canonical, key} from '../install.mjs'

const read = path => readFileSync(new URL('../'+path, import.meta.url),'utf8')
const catalog = JSON.parse(read('release.json'))

test('默认入口只接受正式安装清单，签名覆盖模板、目标与版本', async () => {
  const release = await verify(catalog)
  assert.equal(release.channel,'stable')
  assert.match(release.compose,/HIVE_RELEASE_CHANNEL: "stable"/)
  await assert.rejects(verify(catalog, undefined, 'preview'))
  await assert.rejects(verify(JSON.parse(read('preview.json'))))
  const modified = structuredClone(catalog)
  modified.release.compose += '\n# modified'
  await assert.rejects(verify(modified),/签名/)
  const publicKey = await crypto.subtle.importKey('raw',Buffer.from(key,'hex'),'Ed25519',false,['verify'])
  for (const arch of ['arm64','amd64']) {
    const {order,signature} = release.targets[arch]
    // Stable orders may omit the channel. The signed installation catalog must specify it.
    assert.equal(Object.hasOwn(order,'channel') ? order.channel : 'stable','stable')
    assert.ok(await crypto.subtle.verify('Ed25519',publicKey,Buffer.from(signature,'hex'),Buffer.from(canonical(order))))
    assert.equal(order.app,'babyvideo')
    assert.match(order.sha,/^[0-9a-f]{64}$/)
    assert.equal(order.device,'public-'+arch)
    assert.equal(order.rollback,false)
    assert.equal(release.tag,'v'+release.platform+'-app.'+order.version)
    const {size, sha256} = release.offline[arch]
    assert.equal(offlineArchive(release,size,sha256),arch)
  }
})

test('正式配置固定五个镜像的版本与摘要，离线配置不拉取镜像', async () => {
  const release = await verify(catalog)
  const args = [release,'192.168.1.20','/volume1/docker/HiveDockData','8643']
  const online = render(...args)
  const offline = render(...args,true)
  for (const role of ['core','media','web','postgres','gateway']) {
    const ref = release.images[role.toUpperCase()]
    assert.ok(ref.startsWith('ghcr.io/hivedock/'+role+':'+release.tag.slice(1)+'@sha256:'))
    assert.ok(online.includes(ref))
  }
  for (const yaml of [online,offline]) {
    assert.doesNotMatch(yaml,/@[A-Z]+@|:latest|docker\.sock|privileged/)
    assert.ok(yaml.includes('192.168.1.20:8643:8643'))
    assert.ok(yaml.includes('/volume1/docker/HiveDockData/apps/babyvideo/incoming:/inbox:ro'))
  }
  assert.match(offline,/pull_policy: never/)
  assert.match(offline,/postgres:16-alpine/)
  assert.doesNotMatch(offline,/@sha256:/)
})
