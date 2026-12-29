import { readFileSync } from 'node:fs'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string }

const SITE_URL = 'https://aman0-007.github.io/tooki/'

/** `--mode site` builds the public website: the landing page alone, from src/site.tsx, with link previews. */
const website: Plugin = {
  name: 'website',
  transformIndexHtml: {
    order: 'pre',
    handler: (html) => html
      .replace('/src/main.tsx', '/src/site.tsx')
      .replace(/ *<link rel="manifest".*\n/, '')
      .replace('<title>Tooki</title>', `<title>Tooki</title>
    <link rel="canonical" href="${SITE_URL}" />
    <meta property="og:type" content="website" />
    <meta property="og:url" content="${SITE_URL}" />
    <meta property="og:title" content="Tooki: nobody walks into your API" />
    <meta property="og:description" content="The API gateway you run yourself: keys, rate limits, caching and a live log." />
    <meta property="og:image" content="${SITE_URL}social-preview.png" />
    <meta name="twitter:card" content="summary_large_image" />`),
  },
  generateBundle() {
    this.emitFile({ type: 'asset', fileName: 'social-preview.png', source: readFileSync(new URL('../.github/assets/social-preview.png', import.meta.url)) })
  },
}

// Same-origin /api proxy so the session cookie works without CORS.
export default defineConfig(({ mode }) => ({
  base: mode === 'site' ? new URL(SITE_URL).pathname : '/',
  build: { outDir: mode === 'site' ? 'dist-site' : 'dist' },
  plugins: [react(), tailwindcss(), mode === 'site' && website],
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // /docs is the control plane's Swagger UI, linked from the landing page.
    proxy: {
      '/api': { target: 'http://127.0.0.1:8081' },
      '/docs': { target: 'http://127.0.0.1:8081' },
      // Route test panel: same-origin path to the data plane, so no CORS change is needed.
      // Cookies never cross: the dashboard session must not reach the gateway or an upstream,
      // and an upstream must not set cookies on the dashboard origin.
      '/gw': {
        target: process.env.GW_PROXY_TARGET || 'http://127.0.0.1:8080',
        rewrite: (p) => p.replace(/^\/gw/, '') || '/',
        configure: (proxy) => {
          proxy.on('proxyReq', (req) => req.removeHeader('cookie'))
          proxy.on('proxyRes', (res) => {
            delete res.headers['set-cookie']
          })
        },
      },
    },
  },
}))
