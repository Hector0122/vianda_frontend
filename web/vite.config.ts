import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'
import { VitePWA } from 'vite-plugin-pwa'

// Fondo oscuro de la app (src/index.css): el manifest solo acepta uno.
const FONDO = '#121a12'

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate', // la versión nueva se instala sola la próxima vez que abres la app
      manifest: {
        name: 'Vianda',
        short_name: 'Vianda',
        description: 'Qué cocinar con lo que hay en casa',
        lang: 'es',
        start_url: '/',
        display: 'standalone',
        theme_color: FONDO,
        background_color: FONDO,
        icons: [
          { src: '/icono-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icono-512.png', sizes: '512x512', type: 'image/png' },
          // el tazón cabe en el 80 % central, así que el mismo ícono sirve de maskable
          { src: '/icono-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,woff2}'],
        navigateFallbackDenylist: [/^\/api\//],
      },
    }),
  ],
  // En desarrollo, /api va al Worker local (`pnpm dev` en ../worker) o al que diga VIANDA_API.
  // La tabla de alimentos es del Worker (../worker/src/alimentos.ts): se usa también aquí, sin señal.
  server: { fs: { allow: ['..'] }, proxy: { '/api': { target: process.env.VIANDA_API ?? 'http://localhost:8787', changeOrigin: true } } },
  test: { globals: true, environment: 'node' },
})
