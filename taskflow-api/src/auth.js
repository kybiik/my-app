import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { Buffer } from 'node:buffer'
import { HttpError, body, json } from './http.js'

const derive = promisify(scrypt)
const hash = value => createHash('sha256').update(value).digest('hex')
const now = () => Math.floor(Date.now() / 1000)
const windowSeconds = 600

function credentials(data) {
  const email = typeof data.email === 'string' ? data.email.trim().toLowerCase() : ''
  const { password } = data
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== 'string' || password.length < 12 || password.length > 128) {
    throw new HttpError(400, 'Введіть коректний email і пароль від 12 до 128 символів.')
  }
  return { email, password }
}

function key(password, salt) {
  return derive(password, Buffer.from(salt, 'hex'), 32, { N: 16384, r: 8, p: 5, maxmem: 64 * 1024 * 1024 })
}

// Count attempts atomically before expensive password verification.
async function rateLimit(db, request, email, action) {
  const timestamp = now()
  const ip = request.headers.get('CF-Connecting-IP') || 'local'
  const limits = [[`ip:${ip}`, 40], [`${action}:email:${email}`, 8]]
  for (const [name, max] of limits) {
    const row = await db.prepare(`INSERT INTO auth_attempts (key, window_start, attempts) VALUES (?, ?, 1)
      ON CONFLICT(key) DO UPDATE SET
      attempts = CASE WHEN window_start <= ? THEN 1 ELSE MIN(attempts + 1, ?) END,
      window_start = CASE WHEN window_start <= ? THEN excluded.window_start ELSE window_start END
      RETURNING window_start, attempts`)
      .bind(hash(name), timestamp, timestamp - windowSeconds, max + 1, timestamp - windowSeconds).first()
    if (row.attempts > max) {
      throw new HttpError(429, 'Забагато спроб. Повторіть пізніше.', {
        'Retry-After': String(Math.max(1, row.window_start + windowSeconds - timestamp)),
      })
    }
  }
  // Prune old counters on accepted authentication requests.
  await db.prepare('DELETE FROM auth_attempts WHERE window_start <= ?').bind(timestamp - 86400).run()
}

async function startSession(db, user) {
  const token = randomBytes(32).toString('hex')
  const timestamp = now()
  const expiresAt = timestamp + 28800
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(timestamp),
    db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)')
      .bind(hash(token), user.id, expiresAt),
  ])
  return { token, expiresAt, user: { id: user.id, email: user.email } }
}

export async function currentUser(request, db) {
  const token = /^Bearer ([a-f0-9]{64})$/.exec(request.headers.get('Authorization') ?? '')?.[1]
  if (!token) throw new HttpError(401, 'Потрібна чинна сесія.', { 'WWW-Authenticate': 'Bearer' })
  const tokenHash = hash(token)
  const user = await db.prepare(`SELECT u.id, u.email, s.expires_at AS expiresAt
    FROM sessions s JOIN users u ON s.user_id = u.id WHERE s.token_hash = ? AND s.expires_at > ?`)
    .bind(tokenHash, now()).first()
  if (!user) throw new HttpError(401, 'Сесію завершено. Увійдіть повторно.', { 'WWW-Authenticate': 'Bearer' })
  return { ...user, tokenHash }
}

export async function authRoute(request, db, path) {
  const action = path.slice('/api/auth/'.length)
  const expected = { register: 'POST', login: 'POST', me: 'GET', logout: 'POST' }
  if (!Object.hasOwn(expected, action)) throw new HttpError(404, 'Маршрут не знайдено.')
  if (request.method !== expected[action]) throw new HttpError(405, 'Непідтримуваний метод.', { Allow: expected[action] })

  if (action === 'register' || action === 'login') {
    const { email, password } = credentials(await body(request))
    await rateLimit(db, request, email, action)
    if (action === 'register') {
      const salt = randomBytes(16).toString('hex')
      const derived = (await key(password, salt)).toString('hex')
      const user = { id: crypto.randomUUID(), email }
      const result = await db.prepare(`INSERT INTO users (id,email,password_hash,salt) VALUES (?,?,?,?)
        ON CONFLICT(email) DO NOTHING`).bind(user.id, email, derived, salt).run()
      if (!result.meta.changes) throw new HttpError(409, 'Цей email уже зареєстровано.')
      return json(await startSession(db, user), 201)
    }
    const user = await db.prepare('SELECT id,email,password_hash,salt FROM users WHERE email = ?').bind(email).first()
    const actual = await key(password, user?.salt ?? '00'.repeat(16))
    const expectedHash = Buffer.from(user?.password_hash ?? '00'.repeat(32), 'hex')
    if (!timingSafeEqual(actual, expectedHash) || !user) throw new HttpError(401, 'Неправильний email або пароль.')
    return json(await startSession(db, user))
  }

  const { id, email, expiresAt, tokenHash } = await currentUser(request, db)
  if (action === 'me') return json({ id, email, expiresAt })
  await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(tokenHash).run()
  return json({ ok: true })
}
