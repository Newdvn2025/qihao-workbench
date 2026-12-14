import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { handleApiRequest } from './proxy-handler.mjs'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

// Auto-load local .env if present (Node 20.12+ / 22+ built-in)
const envPath = path.join(__dirname, '.env')
if (fs.existsSync(envPath) && typeof process.loadEnvFile === 'function') {
  try {
    process.loadEnvFile(envPath)
  } catch {
    // ignore malformed .env
  }
}

const DIST_DIR = path.join(__dirname, 'dist')
const HOST = process.env.HOST || '127.0.0.1'
const PORT = Number(process.env.PORT || 4173)

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
}

function serveStatic(req, res) {
  const url = new URL(req.url || '/', `http://${HOST}:${PORT}`)
  const safePath = path.normalize(decodeURIComponent(url.pathname)).replace(/^(\.\.[/\\])+/, '')
  let filePath = path.join(DIST_DIR, safePath === '/' ? 'index.html' : safePath)

  if (!filePath.startsWith(DIST_DIR) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    filePath = path.join(DIST_DIR, 'index.html')
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' })
    res.end('未找到构建产物，请先运行 npm run build')
    return
  }

  const ext = path.extname(filePath).toLowerCase()
  res.writeHead(200, { 'content-type': MIME[ext] || 'application/octet-stream' })
  fs.createReadStream(filePath).pipe(res)
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url?.startsWith('/api/')) {
      const handled = await handleApiRequest(req, res)
      if (handled) return
    }
    serveStatic(req, res)
  } catch (err) {
    res.writeHead(500, { 'content-type': 'application/json; charset=utf-8' })
    res.end(JSON.stringify({ error: err instanceof Error ? err.message : '服务内部错误' }))
  }
})

server.listen(PORT, HOST, () => {
  const workbuddyUrl = process.env.WORKBUDDY_PROXY_URL || process.env.OPENAI_BASE_URL
  console.log(`\n🚀 起号工作台已启动: http://${HOST}:${PORT}`)
  if (workbuddyUrl) {
    console.log(`🔌 已检测到环境变量反代上游: ${workbuddyUrl}`)
  } else {
    console.log(`💡 支持在页面右上角配置自有 API Key，或直接接入本机 WorkBuddy 反代 (如 http://127.0.0.1:8787/v1)`)
  }
  console.log()
})
