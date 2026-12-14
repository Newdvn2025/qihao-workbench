/**
 * Shared local reverse-proxy & WorkBuddy auto-detection handler.
 * Mounted by both `vite.config.ts` (npm run dev) and `server.mjs` (npm start).
 */

const LOCAL_PROXY_CANDIDATES = [
  { url: 'http://127.0.0.1:8787/v1', label: 'WorkBuddy 反代 (8787)' },
  { url: 'http://127.0.0.1:8788/v1', label: 'WorkBuddy 反代 (8788)' },
  { url: 'http://127.0.0.1:7863/v1', label: 'workbuddy2api (7863)' },
  { url: 'http://127.0.0.1:8080/v1', label: '本地反代 (8080)' },
  { url: 'http://127.0.0.1:3000/v1', label: '本地反代 (3000)' },
  { url: 'http://127.0.0.1:11434/v1', label: 'Ollama (11434)' },
]

export function normalizeBaseUrl(raw) {
  let trimmed = String(raw || '').trim()
  if (!trimmed) return ''
  if (!/^https?:\/\//i.test(trimmed)) return ''
  trimmed = trimmed.replace(/\/chat\/completions\/?$/i, '')
  trimmed = trimmed.replace(/\/models\/?$/i, '')
  trimmed = trimmed.replace(/\/+$/, '')
  return trimmed
}

function isLocalhostUrl(url) {
  try {
    const parsed = new URL(url)
    return parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost' || parsed.hostname === '::1'
  } catch {
    return false
  }
}

function formatNetworkError(err, baseUrl) {
  const code = err?.cause?.code || err?.code || ''
  const msg = err instanceof Error ? err.message : String(err)
  if (code === 'ECONNREFUSED' || /ECONNREFUSED/i.test(msg)) {
    if (isLocalhostUrl(baseUrl)) {
      return `无法连接到本机反代地址 ${baseUrl}（端口未启动）。请先启动 WorkBuddy 本地反代服务（如 workbuddy2api / WorkBuddy-Switch2api / proxy-hub）并核对端口，或切换为 DeepSeek / 阿里云百炼 / OpenAI 等自有 API Key。`
    }
    return `无法连接到上游服务 ${baseUrl}（连接被拒绝）。请检查地址是否正确。`
  }
  if (code === 'ENOTFOUND' || /ENOTFOUND/i.test(msg)) {
    return `无法解析域名 ${baseUrl}，请检查 API Base URL 拼写或网络连接。`
  }
  if (err?.name === 'TimeoutError' || /timeout|aborted/i.test(msg)) {
    return `请求 ${baseUrl} 超时，请稍后重试或检查上游服务状态。`
  }
  return `无法连接上游服务（${baseUrl}）：${msg}`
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

async function fetchWithOptionalLocalAuth(url, init, apiKey, baseUrl) {
  const buildHeaders = (token) => {
    const headers = { ...(init.headers || {}) }
    if (token) headers.authorization = `Bearer ${token}`
    return headers
  }

  let resp = await fetch(url, { ...init, headers: buildHeaders(apiKey) })
  // Some local OpenAI-compatible proxies reject missing Authorization header even when auth is disabled.
  if (resp.status === 401 && !apiKey && isLocalhostUrl(baseUrl)) {
    resp = await fetch(url, { ...init, headers: buildHeaders('sk-local-workbuddy') })
  }
  return resp
}

async function probeLocalProxy(baseUrl, token) {
  try {
    const resp = await fetchWithOptionalLocalAuth(
      `${baseUrl}/models`,
      { method: 'GET', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(550) },
      token,
      baseUrl
    )
    if (!resp.ok) {
      // 401/403/404 still means something is listening on that port
      return { reachable: resp.status < 500, baseUrl, models: [] }
    }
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
      const probes = await Promise.all(
        LOCAL_PROXY_CANDIDATES.map((c) => probeLocalProxy(c.url, env.token))
      )
      const hit = probes.find((p) => p.reachable)
      if (hit) {
        detectedBaseUrl = hit.baseUrl
        detectedModels = hit.models
        detectedSource = 'local-port'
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
    let baseUrl = ''
    try {
      const body = await readJsonBody(req)
      const env = resolveEnvConfig()
      baseUrl = normalizeBaseUrl(body.baseUrl || env.baseUrl || LOCAL_PROXY_CANDIDATES[0].url)
      if (!baseUrl) {
        sendJson(res, 400, { error: '请填写有效的 API Base URL（以 http:// 或 https:// 开头）' })
        return true
      }
      const apiKey = body.useServerToken ? env.token : (String(body.apiKey || '').trim() || env.token)

      const upstream = await fetchWithOptionalLocalAuth(
        `${baseUrl}/models`,
        { method: 'GET', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15000) },
        apiKey,
        baseUrl
      )
      const text = await upstream.text()
      if (!upstream.ok) {
        sendJson(res, upstream.status, {
          error: `拉取模型失败（HTTP ${upstream.status}）${upstream.status === 401 ? '：请检查 Token / API Key 是否正确' : ''}`,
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
        error: formatNetworkError(err, baseUrl || '上游服务'),
      })
    }
    return true
  }

  if (pathname === '/api/proxy/chat/completions' && req.method === 'POST') {
    let baseUrl = ''
    try {
      const body = await readJsonBody(req)
      const env = resolveEnvConfig()
      baseUrl = normalizeBaseUrl(body.baseUrl || env.baseUrl || LOCAL_PROXY_CANDIDATES[0].url)
      if (!baseUrl) {
        sendJson(res, 400, { error: '请填写有效的 API Base URL（以 http:// 或 https:// 开头）' })
        return true
      }
      const apiKey = body.useServerToken ? env.token : (String(body.apiKey || '').trim() || env.token)

      const upstream = await fetchWithOptionalLocalAuth(
        `${baseUrl}/chat/completions`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
          },
          body: JSON.stringify(body.payload || {}),
          signal: AbortSignal.timeout(120000),
        },
        apiKey,
        baseUrl
      )

      const contentType = upstream.headers.get('content-type') || 'application/json; charset=utf-8'
      const rawText = await upstream.text()
      res.writeHead(upstream.status, {
        'content-type': contentType,
        'cache-control': 'no-store',
      })
      res.end(rawText)
    } catch (err) {
      sendJson(res, 502, {
        error: formatNetworkError(err, baseUrl || '上游服务'),
      })
    }
    return true
  }

  return false
}
