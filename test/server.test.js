import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { boothServer } from '../server.js'

const day = 86400000
const first = randomBytes(200)
const second = randomBytes(300)
const token = randomBytes(32).toString('hex')
const proof = createHash('sha256').update(token).digest('hex')
const send = (url, method, body, secret = token) => fetch(url, {
  method, body, headers:{'content-type':'application/octet-stream','x-proof':proof,'x-token':secret}
})

async function booth(t) {
  let time = 0
  const server = boothServer(':memory:', () => time).listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/api/strips'
  return {
    url, advance: days => time += day * days,
    async create() {
      const response = await send(url, 'POST', first)
      assert.equal(response.status, 201)
      return url + '/' + (await response.json()).id
    }
  }
}

test('a link returns both halves and only accepts a single completion', async t => {
  const server = await booth(t)
  const url = await server.create()
  const status = async () => (await fetch(url, {method:'HEAD'})).status
  assert.equal(await status(), 204)
  assert.deepEqual(await (await fetch(url)).json(), {first:first.toString('base64'),second:null})
  assert.equal((await send(url, 'PUT', second, 'invalid')).status, 403)
  const attempts = await Promise.all([send(url, 'PUT', second),send(url, 'PUT', second)])
  assert.deepEqual(attempts.map(response => response.status).sort(), [200,409])
  assert.equal(await status(), 200)
  assert.deepEqual(await (await fetch(url)).json(), {
    first:first.toString('base64'), second:second.toString('base64')
  })
})

test('an open strip expires after a week and completion resets that week', async t => {
  const server = await booth(t)
  const waiting = await server.create()
  const done = await server.create()
  server.advance(6)
  assert.equal((await send(done, 'PUT', second)).status, 200)
  server.advance(1)
  assert.equal((await fetch(waiting)).status, 404)
  assert.equal((await send(waiting, 'PUT', second)).status, 404)
  assert.equal((await fetch(done)).status, 200)
  server.advance(6)
  assert.equal((await fetch(done)).status, 404)
})

test('invalid payloads are rejected and internal files are not public', async t => {
  const {url} = await booth(t)
  assert.equal((await send(url, 'POST', Buffer.alloc(10))).status, 400)
  assert.equal((await send(url, 'POST', Buffer.alloc(2097153))).status, 400)
  assert.equal((await fetch(new URL('/data/booth.sqlite',url))).status, 404)
  assert.equal((await fetch(new URL('/server.js',url))).status, 404)
})

test('music can be loaded in byte ranges by mobile browsers', async t => {
  const {url} = await booth(t)
  const song = new URL('/song.mp3',url)
  const response = await fetch(song, {headers:{range:'bytes=0-1'}})
  assert.equal(response.status, 206)
  assert.equal((await response.arrayBuffer()).byteLength, 2)
  assert.equal((await fetch(song, {headers:{range:'bytes=99999999-'}})).status, 416)
})
