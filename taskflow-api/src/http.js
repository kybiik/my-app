export class HttpError extends Error {
  constructor(status, message, headers = {}) {
    super(message)
    this.status = status
    this.headers = headers
  }
}

export function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers: { 'Cache-Control': 'no-store', ...headers } })
}

export async function body(request) {
  const type = request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()
  if (type !== 'application/json') throw new HttpError(415, 'Очікується application/json.')
  const reader = request.body?.getReader()
  if (!reader) throw new HttpError(400, 'Відсутнє тіло запиту.')
  const decoder = new TextDecoder()
  let size = 0
  let source = ''
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      size += value.byteLength
      if (size > 32768) {
        await reader.cancel()
        throw new HttpError(413, 'Завелике тіло запиту.')
      }
      source += decoder.decode(value, { stream: true })
    }
    source += decoder.decode()
  } finally {
    reader.releaseLock()
  }
  let data
  try { data = JSON.parse(source) } catch { throw new HttpError(400, 'Некоректний JSON.') }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new HttpError(400, 'Очікується JSON-об’єкт.')
  return data
}

export function text(value, max, required = true) {
  if (typeof value !== 'string' || value.length > max || (required && !value.trim())) {
    throw new HttpError(400, 'Некоректна довжина тексту.')
  }
  return value.trim()
}

export const isUUID = value => typeof value === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value)
