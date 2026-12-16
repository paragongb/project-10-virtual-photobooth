const endpoint = '/api/strips'
const bytes = text => Uint8Array.from(atob(text), c => c.charCodeAt(0))
const hex = data => Array.from(new Uint8Array(data), b => b.toString(16).padStart(2, '0')).join('')
const digest = data => crypto.subtle.digest('SHA-256', data).then(hex)
const encode = text => new TextEncoder().encode(text)

function getKey(secret) {
  return crypto.subtle.importKey('raw', bytes(secret), 'AES-GCM', false, ['encrypt', 'decrypt'])
}

// Bind the ciphertext to its column so one half cannot be replayed as the other.
async function encrypt(secret, photos, side) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encode(side) },
    await getKey(secret), encode(JSON.stringify(photos))
  )
  return new Blob([iv, data], { type: 'application/octet-stream' })
}

async function decrypt(secret, value, side) {
  const data = bytes(value)
  const plain = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: data.slice(0, 12), additionalData: encode(side) },
    await getKey(secret), data.slice(12)
  )
  const photos = JSON.parse(new TextDecoder().decode(plain))
  if (!Array.isArray(photos) || photos.length !== 4 ||
      photos.some(src => typeof src !== 'string' || !src.startsWith('data:image/jpeg;base64,'))) {
    throw new Error('Invalid photos')
  }
  return photos
}

async function request(path, options) {
  const response = await fetch(path, { ...options, signal: AbortSignal.timeout(20000) })
  if (!response.ok) throw Object.assign(new Error('Session unavailable'), { status: response.status })
  return response
}

export function parseLink() {
  const match = /^#(mine|join)=([\w-]{22})\.([\w-]{43})$/.exec(location.hash)
  if (!match) throw new Error('Incomplete link')
  const secret = match[3].replaceAll('-', '+').replaceAll('_', '/') + '='
  return { id: match[2], secret, mine: match[1] === 'mine' }
}

export function link({ id, secret }, mode = 'join') {
  const code = secret.replaceAll('+', '-').replaceAll('/', '_').replace('=', '')
  return location.origin + '/#' + mode + '=' + id + '.' + code
}

export async function create(photos) {
  const secret = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
  const token = await digest(bytes(secret))
  const response = await request(endpoint, {
    method: 'POST', headers: { 'x-proof': await digest(encode(token)) },
    body: await encrypt(secret, photos, 'first')
  })
  const { id } = await response.json()
  return { id, secret, mine: true }
}

export async function finish({ id, secret }, photos) {
  await request(endpoint + '/' + id, {
    method: 'PUT', headers: { 'x-token': await digest(bytes(secret)) },
    body: await encrypt(secret, photos, 'second')
  })
}

export async function complete({ id }) {
  return (await request(endpoint + '/' + id, { method:'HEAD' })).status === 200
}

export async function load({ id, secret }) {
  const { first, second } = await (await request(endpoint + '/' + id)).json()
  return {
    left: await decrypt(secret, first, 'first'),
    right: second ? await decrypt(secret, second, 'second') : []
  }
}
