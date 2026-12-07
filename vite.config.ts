import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// GitHub Pages serves the app under /StoryLab/; local dev serves it at /.
const base = process.env.BASE_PATH ?? '/'

export default defineConfig({
  base,
  plugins: [
    react(),
    VitePWA({
      // Ask before switching to a new version (UpdatePrompt), so an edit in progress isn't reloaded away.
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.ico', 'apple-touch-icon-180x180.png', 'icon.svg'],
      manifest: {
        name: 'StoryLab',
        short_name: 'StoryLab',
        description: 'Turn photos and videos into one story video, on your phone.',
        theme_color: '#0b0b0f',
        background_color: '#0b0b0f',
        display: 'standalone',
        orientation: 'portrait',
        start_url: base,
        scope: base,
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // The WASM fallbacks (HEIC ~2 MB, AAC) are cached too, so the app works offline after the first visit.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,wasm,webmanifest}'],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
      },
    }),
  ],
  worker: { format: 'es' },
  // Dev on a phone over HTTPS (WebCodecs and the mic need it): Tailscale Serve (*.ts.net) or a Cloudflare quick
  // tunnel (*.trycloudflare.com). Run with TUNNEL=1 behind a tunnel so live reload connects on 443.
  server: {
    allowedHosts: ['.ts.net', '.trycloudflare.com'],
    hmr: process.env.TUNNEL ? { clientPort: 443 } : undefined,
  },
})
