import { createHash, randomBytes } from 'node:crypto'

const week = 7 * 24 * 60 * 60
// Both halves must fit in a single base64 JSON response on Vercel.
const maxHalf = 1536 * 1024

// Check the proof and write the second half atomically, even across instances.
const finish = `
  local proof = redis.call('HGET', KEYS[1], 'proof')
  if not proof then return 404 end
  if proof ~= ARGV[1] then return 403 end
  if redis.call('HSETNX', KEYS[1], 'second', ARGV[2]) == 0 then return 409 end
  redis.call('EXPIRE', KEYS[1], ARGV[3])
  return 200`

function reply(res, status, data = {}) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(data))
}

export default async function handler(req, res) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN
  if (!url || !token) return reply(res, 503, { error: 'Storage is not configured' })

  async function redis(...command) {
    const response = await fetch(url, {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(command), signal: AbortSignal.timeout(15000)
    })
    if (!response.ok) throw new Error('Storage unavailable')
    const { result, error } = await response.json()
    if (error) throw new Error('Storage operation failed')
    return result
  }

  const { method, headers } = req
  const id = req.query.id
  if (id !== undefined && (typeof id !== 'string' || !/^[\w-]{22}$/.test(id))) return reply(res, 404)
  const key = 'booth:' + (id || randomBytes(16).toString('base64url'))
  try {
    if (id && method === 'GET') {
      const [first, second] = await redis('HMGET', key, 'first', 'second')
      return first ? reply(res, 200, { first, second }) : reply(res, 404)
    }
    if (id && method === 'HEAD') {
      const count = await redis('HLEN', key)
      return reply(res, count === 0 ? 404 : count === 3 ? 200 : 204)
    }
    if (method !== (id ? 'PUT' : 'POST')) return reply(res, 405)
    const proof = headers['x-proof']
    if (!id && !/^[a-f0-9]{64}$/.test(proof)) return reply(res, 400)
    if (headers['content-type'] !== 'application/octet-stream') return reply(res, 400)
    const body = req.body
    if (!Buffer.isBuffer(body) || body.length <= 28) return reply(res, 400)
    if (body.length > maxHalf) return reply(res, 413)
    const half = body.toString('base64')
    if (!id) {
      await redis('EVAL', `
        redis.call('HSET', KEYS[1], 'proof', ARGV[1], 'first', ARGV[2])
        return redis.call('EXPIRE', KEYS[1], ARGV[3])`, 1, key, proof, half, week)
      return reply(res, 201, { id: key.slice(6) })
    }
    const hash = createHash('sha256').update(headers['x-token'] || '').digest('hex')
    return reply(res, await redis('EVAL', finish, 1, key, hash, half, week))
  } catch {
    return reply(res, 502, { error: 'Storage unavailable' })
  }
}
