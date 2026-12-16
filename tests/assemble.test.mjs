import test from 'node:test'
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {rebuild} from '../scripts/assemble.mjs'

const buf=s=>Buffer.from(s)
const sha=s=>createHash('sha256').update(s).digest('hex')
test('draft assembly preserves original offsets and adjacent upstream blobs',async()=>{
  const gaps=[[0,1,sha('a'),'python'],[3,2,sha('de'),'caddy'],[5,1,sha('f'),'postgres']]
  const get=async repo=>buf(({python:'a',caddy:'de',postgres:'f'})[repo])
  assert.deepEqual(await rebuild(buf('bcg'),gaps,get),buf('abcdefg'))
  assert.deepEqual(await rebuild(buf('xyz'),[],get),buf('xyz'))
  await assert.rejects(rebuild(buf('bcg'),gaps,async()=>buf('z')))
})
test('invalid offsets, repository names and digest syntax fail before any network request',async()=>{
  let calls=0
  const get=async()=>{calls++; return buf('x')}
  const valid=[0,1,sha('x'),'python']
  for(const gap of [[4,1,sha('x'),'python'],[1,-1,sha('x'),'python'],[1,1,sha('x'),'other'],[1,1,'bad','python'],valid])
    await assert.rejects(rebuild(buf('a'),[valid,gap],get))
  assert.equal(calls,0)
})
