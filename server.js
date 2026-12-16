import { createServer } from 'node:http'
import { mkdirSync, readFileSync, readdirSync } from 'node:fs'
import { randomBytes, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { extname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = fileURLToPath(new URL('./public/', import.meta.url))
const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.mp3': 'audio/mpeg',
  '.woff2': 'font/woff2', '.txt': 'text/plain'
}
const files = new Set(readdirSync(root))
const week = 7 * 24 * 3600 * 1000
const maxSize = 2 * 1024 * 1024

function respond(res, status, data = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

function serveFile(req, res, name, type) {
  const body = readFileSync(join(root, name))
  const headers = { 'Content-Type': type, 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes' }
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range)
  if (range && req.method === 'GET') {
    const start = Number(range[1])
    const end = Math.min(range[2] ? Number(range[2]) : body.length - 1, body.length - 1)
    if (start > end) {
      res.writeHead(416, { 'Content-Range': 'bytes */' + body.length })
      return res.end()
    }
    res.writeHead(206, {
      ...headers, 'Content-Length': end - start + 1,
      'Content-Range': `bytes ${start}-${end}/${body.length}`
    })
    return res.end(body.subarray(start, end + 1))
  }
  res.writeHead(200, { ...headers, 'Content-Length': body.length })
  res.end(req.method === 'HEAD' ? undefined : body)
}

async function readHalf(req) {
  if (req.headers['content-type'] !== 'application/octet-stream') return null
  const chunks = []
  let length = 0
  for await (const chunk of req) {
    length += chunk.length
    if (length > maxSize) return null
    chunks.push(chunk)
  }
  return length > 28 ? Buffer.concat(chunks) : null
}

export function boothServer(filename, now = Date.now) {
  const db = new DatabaseSync(filename)
  db.exec(`CREATE TABLE IF NOT EXISTS strips (
    id TEXT PRIMARY KEY, proof TEXT, expires INTEGER, first BLOB, second BLOB
  );
  CREATE INDEX IF NOT EXISTS expiry ON strips(expires);`)
  const clean = () => db.prepare('DELETE FROM strips WHERE expires <= ?').run(now())
  clean()
  const timer = setInterval(clean, 600000).unref()

  async function api(req, res, path) {
    const { method, headers } = req
    const match = /^\/api\/strips(?:\/([\w-]{22}))?$/.exec(path)
    if (!match) return respond(res, 404)
    const id = match[1]
    if (method === 'POST' && !id) {
      const proof = headers['x-proof']
      if (!/^[\da-f]{64}$/.test(proof)) return respond(res, 400)
      const first = await readHalf(req)
      if (!first) return respond(res, 400)
      const key = randomBytes(16).toString('base64url')
      db.prepare('INSERT INTO strips VALUES (?, ?, ?, ?, NULL)').run(key, proof, now() + week, first)
      return respond(res, 201, { id: key })
    }
    if (!id) return respond(res, 405)
    if (method === 'PUT') {
      const second = await readHalf(req)
      if (!second) return respond(res, 400)
      const proof = createHash('sha256').update(headers['x-token'] || '').digest('hex')
      const result = db.prepare(`UPDATE strips SET second = ?, expires = ?
        WHERE id = ? AND proof = ? AND expires > ? AND second IS NULL`)
        .run(second, now() + week, id, proof, now())
      if (result.changes) return respond(res, 200)
      const row = db.prepare('SELECT proof FROM strips WHERE id = ? AND expires > ?').get(id, now())
      return respond(res, !row ? 404 : row.proof !== proof ? 403 : 409)
    }
    if (method === 'HEAD') {
      const row = db.prepare('SELECT second IS NOT NULL AS done FROM strips WHERE id = ? AND expires > ?').get(id, now())
      return respond(res, !row ? 404 : row.done ? 200 : 204)
    }
    if (method !== 'GET') return respond(res, 405)
    const row = db.prepare('SELECT first, second FROM strips WHERE id = ? AND expires > ?').get(id, now())
    if (!row) return respond(res, 404)
    respond(res, 200, {
      first: Buffer.from(row.first).toString('base64'),
      second: row.second ? Buffer.from(row.second).toString('base64') : null
    })
  }

  const server = createServer(async (req, res) => {
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=()')
    res.setHeader('Content-Security-Policy', "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
    try {
      const path = req.url.split('?')[0]
      if (path.startsWith('/api/')) return await api(req, res, path)
      const name = path === '/' ? 'index.html' : path.slice(1)
      const type = types[extname(name)]
      if (!files.has(name) || !type) return respond(res, 404)
      serveFile(req, res, name, type)
    } catch (error) {
      if (!req.destroyed) {
        console.error(error.message)
        respond(res, 500)
      }
    }
  })
  server.on('close', () => { clearInterval(timer); db.close() })
  return server
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.env.DATA_DIR || './data'
  mkdirSync(dir, { recursive: true })
  const port = Number(process.env.PORT || 3000)
  boothServer(join(dir, 'booth.sqlite')).listen(port, process.env.HOST || '127.0.0.1',
    () => console.log(`Other Half is running at http://localhost:${port}`))
}
