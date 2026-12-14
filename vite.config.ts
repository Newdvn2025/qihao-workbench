import { defineConfig, type Plugin } from 'vite'
import { handleApiRequest } from './proxy-handler.mjs'

function localProxyPlugin(): Plugin {
  return {
    name: 'qihao-local-proxy',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!req.url?.startsWith('/api/')) {
          next()
          return
        }
        handleApiRequest(req, res)
          .then((handled) => {
            if (!handled) next()
          })
          .catch((err) => next(err))
      })
    },
  }
}

export default defineConfig({
  plugins: [localProxyPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rolldownOptions: {
      onwarn(warning, warn) {
        if (warning.code === 'MODULE_LEVEL_DIRECTIVE' && warning.id?.includes('lucide-react')) {
          return
        }
        warn(warning)
      },
    },
  },
})
