/**
 * Shared local reverse-proxy & WorkBuddy auto-detection handler.
 * Mounted by both `vite.config.ts` (npm run dev) and `server.mjs` (npm start).
 */

const LOCAL_PROXY_CANDIDATES = [
  'http://127.0.0.1:8787/v1',
  'http://127.0.0.1:8788/v1',
]

function normalizeBaseUrl(raw) {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '')
  if (!trimmed) return ''
  if (!/^https?:\/\//i.test(trimmed)) return ''
  return trimmed
}

function readJsonBody(req, maxBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let total = 0
    req.on('data', (chunk) => {
      total += chunk.length
      if (total > maxBytes) {
        reject(new Error('请求体过大'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8')
        resolve(text ? JSON.parse(text) : {})
      } catch {
        reject(new Error('JSON 格式无效'))
      }
    })
    req.on('error', reject)
  })
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  })
  res.end(body)
}

async function probeLocalProxy(baseUrl, token) {
  try {
    const headers = {}
    if (token) headers.authorization = `Bearer ${token}`
    const resp = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(700),
    })
    if (!resp.ok) return { reachable: true, baseUrl, models: [] }
    const data = await resp.json().catch(() => null)
    const models = Array.isArray(data?.data)
      ? data.data.map((m) => m?.id).filter(Boolean).slice(0, 40)
      : []
    return { reachable: true, baseUrl, models }
  } catch {
    return { reachable: false, baseUrl, models: [] }
  }
}

function resolveEnvConfig() {
  const baseUrl = normalizeBaseUrl(
    process.env.WORKBUDDY_PROXY_URL ||
    process.env.WORKBUDDY_BASE_URL ||
    process.env.OPENAI_BASE_URL ||
    ''
  )
  const token = String(
    process.env.WORKBUDDY_TOKEN ||
    process.env.WORKBUDDY_API_KEY ||
    process.env.OPENAI_API_KEY ||
    ''
  ).trim()
  const model = String(
    process.env.WORKBUDDY_MODEL ||
    process.env.OPENAI_MODEL ||
    ''
  ).trim()
  return { baseUrl, token, model }
}

/**
 * Handles `/api/*` routes. Returns true if handled, false otherwise.
 */
export async function handleApiRequest(req, res) {
  const url = new URL(req.url || '/', 'http://127.0.0.1')
  const pathname = url.pathname

  if (pathname === '/api/health' && req.method === 'GET') {
    sendJson(res, 200, { ok: true, mode: 'local-proxy' })
    return true
  }

  if (pathname === '/api/workbuddy-status' && req.method === 'GET') {
    const env = resolveEnvConfig()
    let detectedBaseUrl = env.baseUrl
    let detectedModels = []
    let detectedSource = env.baseUrl ? 'env' : ''

    if (env.baseUrl) {
      const probe = await probeLocalProxy(env.baseUrl, env.token)
      if (probe.reachable) detectedModels = probe.models
    } else {
      for (const candidate of LOCAL_PROXY_CANDIDATES) {
        const probe = await probeLocalProxy(candidate, env.token)
        if (probe.reachable) {
          detectedBaseUrl = probe.baseUrl
          detectedModels = probe.models
          detectedSource = 'local-port'
          break
        }
      }
    }

    sendJson(res, 200, {
      proxyAvailable: true,
      hasServerToken: Boolean(env.token),
      detectedBaseUrl,
      detectedModel: env.model || detectedModels[0] || '',
      detectedModels,
      detectedSource,
    })
    return true
  }

  if (pathname === '/api/proxy/models' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req)
      const env = resolveEnvConfig()
      const baseUrl = normalizeBaseUrl(body.baseUrl || env.baseUrl || LOCAL_PROXY_CANDIDATES[0])
      if (!baseUrl) {
        sendJson(res, 400, { error: '请填写有效的 API Base URL（以 http:// 或 https:// 开头）' })
        return true
      }
      const apiKey = body.useServerToken ? env.token : (String(body.apiKey || '').trim() || env.token)
      const headers = { accept: 'application/json' }
      if (apiKey) headers.authorization = `Bearer ${apiKey}`

      const upstream = await fetch(`${baseUrl}/models`, {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(15000),
      })
      const text = await upstream.text()
      if (!upstream.ok) {
        sendJson(res, upstream.status, {
          error: `拉取模型失败（HTTP ${upstream.status}）`,
          detail: text.slice(0, 300),
        })
        return true
      }
      const json = JSON.parse(text)
      const models = Array.isArray(json?.data)
        ? json.data.map((m) => m?.id).filter(Boolean)
        : []
      sendJson(res, 200, { models })
    } catch (err) {
      sendJson(res, 502, {
        error: err instanceof Error ? `无法连接上游服务：${err.message}` : '无法连接上游服务',
      })
    }
    return true
  }

  if (pathname === '/api/proxy/chat/completions' && req.method === 'POST') {
    try {
      const body = await readJsonBody(req)
      const env = resolveEnvConfig()
      const baseUrl = normalizeBaseUrl(body.baseUrl || env.baseUrl || LOCAL_PROXY_CANDIDATES[0])
      if (!baseUrl) {
        sendJson(res, 400, { error: '请填写有效的 API Base URL（以 http:// 或 https:// 开头）' })
        return true
      }
      const apiKey = body.useServerToken ? env.token : (String(body.apiKey || '').trim() || env.token)
      const headers = {
        'content-type': 'application/json',
        accept: 'application/json',
      }
      if (apiKey) headers.authorization = `Bearer ${apiKey}`

      const upstream = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify(body.payload || {}),
        signal: AbortSignal.timeout(120000),
      })

      const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8'
      const rawText = await upstream.text()
      res.writeHead(upstream.status, {
        'content-type': contentType,
        'cache-control': 'no-store',
      })
      res.end(rawText)
    } catch (err) {
      sendJson(res, 502, {
        error: err instanceof Error ? `反代请求失败：${err.message}` : '反代请求失败',
      })
    }
    return true
  }

  return false
}
