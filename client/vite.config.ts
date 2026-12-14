import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import tailwindcss from '@tailwindcss/vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    // em dev, /api vai para o Express: mesma origem para o front e o cookie de sessão
    proxy: {
      '/api': 'http://localhost:5000',
    },
  },
})
