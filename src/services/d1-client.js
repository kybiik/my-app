const loopback = ['localhost', '127.0.0.1', '[::1]']
const localHost = loopback.includes(location.hostname)
const defaultBase = localHost ? 'http://localhost:8787' : 'https://taskflow-api.vadimchubar-bin.workers.dev'
const base = (import.meta.env.VITE_API_URL || defaultBase).replace(/\/+$/, '')

export const requiresServerToken = !localHost || !loopback.includes(new URL(base).hostname)

export function createD1Client(token) {
  async function request(path, method = 'GET', body) {
    let response
    try {
      response = await fetch(`${base}/api/${path}`, {
        method,
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: {
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch (error) {
      if (error.name === 'TimeoutError') throw new Error('Сервер не відповів вчасно.', { cause: error })
      throw new Error('Не вдалося підключитися до сервера.', { cause: error })
    }
    if (response.status === 204) return
    const value = await response.json().catch(() => null)
    if (!response.ok) throw new Error(value?.error || `Помилка сервера (${response.status}).`)
    return value?.data ?? value
  }

  function resource(name) {
    const item = id => `${name}/${encodeURIComponent(id)}`
    return {
      list: (query = '') => request(`${name}${query}`),
      get: id => request(item(id)),
      create: data => request(name, 'POST', data),
      update: (id, data) => request(item(id), 'PUT', data),
      remove: id => request(item(id), 'DELETE'),
    }
  }

  return { projects: resource('projects'), tasks: resource('tasks') }
}
