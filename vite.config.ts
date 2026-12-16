import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'prompt',
        manifestFilename: 'manifest.webmanifest',
        includeManifestIcons: false,
        manifest: {
          id: '/',
          name: 'ClickKart',
          short_name: 'ClickKart',
          description: 'Shop Smart. Shop Everything.',
          start_url: '/',
          scope: '/',
          display: 'standalone',
          orientation: 'portrait',
          theme_color: '#008577',
          background_color: '#ffffff',
          categories: ['shopping', 'lifestyle'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        },
        workbox: {
          cleanupOutdatedCaches: true,
          clientsClaim: true,
          globPatterns: ['**/*.{js,css,html,ico,png,svg,woff,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//, /^\/offline\.html$/],
          runtimeCaching: [
            // Never cache authentication, payments, checkout, cart, wishlist, orders, private account, or dashboard APIs
            {
              urlPattern: ({url}) =>
                /^\/api\/(auth|cart|wishlist|orders|checkout|payment|coupons|seller|admin|assistant|catalog\/search-history)/.test(
                  url.pathname,
                ),
              handler: 'NetworkOnly',
            },
            // Public catalog data uses NetworkFirst so shoppers get live inventory & fallback when offline
            {
              urlPattern: ({url, request}) =>
                request.method === 'GET' &&
                /^\/api\/catalog\/(meta|products|search-suggestions)/.test(url.pathname),
              handler: 'NetworkFirst',
              options: {
                cacheName: 'clickkart-catalog-api-v2',
                networkTimeoutSeconds: 4,
                expiration: {
                  maxEntries: 80,
                  maxAgeSeconds: 60 * 60 * 24,
                },
                cacheableResponse: {
                  statuses: [200],
                },
                plugins: [
                  {
                    cacheWillUpdate: async ({response}) => {
                      if (!response || response.status !== 200) return null;
                      const ct = (response.headers.get('content-type') || '').toLowerCase();
                      return ct.includes('json') ? response : null;
                    },
                    cachedResponseWillBeUsed: async ({cachedResponse}) => {
                      if (!cachedResponse) return null;
                      const ct = (cachedResponse.headers.get('content-type') || '').toLowerCase();
                      return ct.includes('json') ? cachedResponse : null;
                    },
                  },
                ],
              },
            },
            // Local storefront & product imagery copied into dist/src/assets/images
            {
              urlPattern: ({url, request}) =>
                request.method === 'GET' && url.pathname.startsWith('/src/assets/images/'),
              handler: 'CacheFirst',
              options: {
                cacheName: 'clickkart-product-images',
                expiration: {
                  maxEntries: 60,
                  maxAgeSeconds: 60 * 60 * 24 * 30,
                },
                cacheableResponse: {
                  statuses: [200],
                },
              },
            },
            // Google Fonts stylesheets & font files
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {
                  statuses: [0, 200],
                },
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
