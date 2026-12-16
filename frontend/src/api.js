const readCookie = (name) => document.cookie.split('; ').find(row => row.startsWith(`${name}=`))?.split('=')[1]
export async function csrf() {
  await fetch('/api/auth/csrf/', { credentials: 'include' })
}
export async function api(path, options = {}) {
  const headers = { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...(options.headers || {}) }
  if (!['GET', 'HEAD', 'OPTIONS'].includes((options.method || 'GET').toUpperCase())) {
    const token = readCookie('csrftoken')
    if (token) headers['X-CSRFToken'] = decodeURIComponent(token)
  }
  const response = await fetch(path.startsWith('/api') ? path : `/api${path}`, {
    credentials: 'include', ...options, headers,
    body: options.body && typeof options.body !== 'string' ? JSON.stringify(options.body) : options.body,
  })
  if (response.status === 204) return null
  const type = response.headers.get('content-type') || ''
  if (!response.ok) {
    let error = `Request failed (${response.status})`
    if (type.includes('json')) {
      const payload = await response.json()
      error = Object.entries(payload).map(([key, value]) => `${key === 'detail' ? '' : `${key}: `}${Array.isArray(value) ? value.join(' ') : typeof value === 'string' ? value : JSON.stringify(value)}`).join(' · ')
    }
    throw new Error(error)
  }
  if (type.includes('text/csv')) return response.blob()
  return response.json()
}
export const rows = async (path) => {
  const result = await api(path)
  if (Array.isArray(result)) { result.pageInfo = { count: result.length, next: false, previous: false }; return result }
  const data = result?.results || []
  data.pageInfo = { count: result?.count || data.length, next: Boolean(result?.next), previous: Boolean(result?.previous) }
  return data
}
export async function allRows(path) {
  const collected = []
  let current = path
  while (current) {
    const result = await api(current)
    if (Array.isArray(result)) return collected.concat(result)
    collected.push(...(result?.results || []))
    current = result?.next ? (() => { const next = new URL(result.next, window.location.origin); return next.pathname + next.search })() : null
  }
  return collected
}
