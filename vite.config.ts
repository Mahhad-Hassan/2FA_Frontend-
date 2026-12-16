import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = env.FRAPPE_ORIGIN
    ? {
        '/api': {
          target: env.FRAPPE_ORIGIN,
          changeOrigin: true,
          secure: true,
        },
      }
    : undefined

  return {
    plugins: [react()],
    server: proxy ? { proxy } : undefined,
  }
})
