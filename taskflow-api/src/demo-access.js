const audience = 'taskflow-d1'
const algorithm = { name: 'ECDSA', namedCurve: 'P-256' }
const signatureAlgorithm = { name: 'ECDSA', hash: 'SHA-256' }
const maxLifetime = 3600

function decode(value) {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0))
}

export async function hasD1Access(request, env, hostname) {
  if (env.D1_LOCAL === 'true' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname)) return true
  const match = /^Bearer ([A-Za-z0-9_-]{1,1024})\.([A-Za-z0-9_-]{86})$/i.exec(request.headers.get('Authorization') ?? '')
  if (!match || !env.D1_DEMO_PUBLIC_KEY) return false

  try {
    const [, payload, signature] = match
    const claims = JSON.parse(new TextDecoder().decode(decode(payload)))
    const now = Math.floor(Date.now() / 1000)
    if (claims.aud !== audience || !Number.isInteger(claims.iat) || !Number.isInteger(claims.exp) ||
        claims.iat > now || claims.exp <= now || claims.exp - claims.iat > maxLifetime) return false
    const key = await crypto.subtle.importKey('spki', decode(env.D1_DEMO_PUBLIC_KEY), algorithm, false, ['verify'])
    return await crypto.subtle.verify(signatureAlgorithm, key, decode(signature), new TextEncoder().encode(payload))
  } catch {
    return false
  }
}
