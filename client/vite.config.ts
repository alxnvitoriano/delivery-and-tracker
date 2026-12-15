/// <reference types="vitest/config" />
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
  // npm test: componentes num DOM simulado (jsdom), sem navegador nem API
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
    // cada teste começa com os mocks zerados
    mockReset: true,
  },
})
