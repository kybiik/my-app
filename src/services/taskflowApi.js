const baseUrl = (import.meta.env?.VITE_TASKFLOW_API_URL || 'http://localhost:8787').replace(/\/+$/, '')

async function apiRequest(path, { method = 'GET', body, timeoutMs = 5000 } = {}) {
  if (!Number.isInteger(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2_147_483_647) {
    throw new RangeError('Час очікування має бути від 1 до 2147483647 мс.')
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      body,
      signal: controller.signal,
      headers: {
        Accept: 'application/json',
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
    })
    const data = await response.json().catch(() => null)
    controller.signal.throwIfAborted()
    if (!response.ok) {
      throw Object.assign(new Error(data?.message || data?.error || 'Помилка API'), {
        status: response.status,
        details: data,
      })
    }
    if (data === null) throw new Error('API повернув відповідь без JSON.')
    return data
  } catch (error) {
    if (controller.signal.aborted) {
      throw Object.assign(new Error('Перевищено час очікування відповіді TaskFlow API.', { cause: error }), {
        name: 'TimeoutError',
      })
    }
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export function getHealth(options) {
  return apiRequest('/api/health', options)
}

export function getTasks({ status = '', search = '', priority = '', limit, offset, timeoutMs } = {}) {
  const params = new URLSearchParams()
  if (status) params.set('status', status)
  if (search) params.set('q', search)
  if (priority) params.set('priority', priority)
  if (limit !== undefined) params.set('limit', limit)
  if (offset !== undefined) params.set('offset', offset)
  const query = params.toString()
  return apiRequest(`/api/tasks${query ? `?${query}` : ''}`, { timeoutMs })
}

export function getTask(id, options) {
  return apiRequest(`/api/tasks/${encodeURIComponent(id)}`, options)
}

export function validateTask(task, options) {
  return apiRequest('/api/tasks/validate', { ...options, method: 'POST', body: JSON.stringify(task) })
}

export function getStats(options) {
  return apiRequest('/api/stats', options)
}
