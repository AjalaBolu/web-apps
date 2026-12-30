import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [react(), VitePWA({
    registerType: 'prompt',
    manifest: {
      id: '/', name: 'Notes · Personal Notebook', short_name: 'Notes',
      start_url: '/', scope: '/', display: 'standalone',
      theme_color: '#000000', background_color: '#ffffff',
      icons: [
        { src: '/icons/notes-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icons/notes-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    // Only precache build artifacts. Auth, database and photo requests stay on the network.
    workbox: {
      globPatterns: ['index.html', 'assets/*.{js,css,woff2}', 'icons/*.png', 'manifest.webmanifest'],
      navigateFallbackAllowlist: [/^\/(?:index\.html)?(?:\?.*)?$/],
      runtimeCaching: [],
    },
  })],
})
