import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    proxy: {
      // Proxy for .NET API
      '/api/GhlAuth': {
        target: 'https://dentalapi.varianceinfotech.com',
        changeOrigin: true,
        secure: false,
      },
      // Proxy for GoHighLevel API
      '/ghl-api': {
        target: 'https://services.leadconnectorhq.com',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/ghl-api/, ''),
        secure: false,
      }
    }
  }
})
