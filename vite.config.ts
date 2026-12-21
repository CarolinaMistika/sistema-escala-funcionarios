import fs from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

// HTTPS local: certificados gerados pelo mkcert na pasta certs/.
// Se não existirem, o sistema continua funcionando em HTTP.
const caminhoCert = 'certs/escala.pem'
const caminhoChave = 'certs/escala-key.pem'
const https =
  fs.existsSync(caminhoCert) && fs.existsSync(caminhoChave)
    ? { cert: fs.readFileSync(caminhoCert), key: fs.readFileSync(caminhoChave) }
    : undefined

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true, // permite acesso por outros dispositivos na rede local
    https,
    proxy: {
      '/api': {
        target: `${https ? 'https' : 'http'}://localhost:${process.env.PORTA_API ?? 3001}`,
        changeOrigin: true,
        secure: false,
      },
    },
  },
})
