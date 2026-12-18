const key = 'taskflow.session'
export const session = {
  get: () => sessionStorage.getItem(key),
  set: token => sessionStorage.setItem(key, token),
  clear: () => sessionStorage.removeItem(key),
}

export async function api(path, method = 'GET', data) {
  const token = session.get()
  const response = await fetch(`/api${path}`, {
    method,
    cache: 'no-store',
    headers: {
      Accept: 'application/json',
      ...(data !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(data !== undefined ? { body: JSON.stringify(data) } : {}),
  })
  if (response.status === 401 && path !== '/auth/login' && token && session.get() === token) {
    session.clear()
    window.dispatchEvent(new Event('taskflow:unauthorized'))
  }
  const result = await response.json().catch(() => null)
  if (!response.ok || !result) {
    const error = new Error(result?.error || 'Помилка з’єднання із сервером. Спробуйте повторно.')
    error.status = response.status
    throw error
  }
  return result
}
