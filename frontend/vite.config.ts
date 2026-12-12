import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The FastAPI backend serves the API, the SSE stream and rendered media.
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': 'http://localhost:8000',
      '/media': 'http://localhost:8000',
    },
  },
})
