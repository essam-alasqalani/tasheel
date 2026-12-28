import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      selfDestroying: true,
      registerType: 'autoUpdate',
      manifest: {
        name: 'تسهيل | Tasheel',
        short_name: 'تسهيل',
        description: 'تسهيل — برنامج ذكي لحفظ ومراجعة القرآن الكريم وتعلّم الإنجليزية بالاسترجاع النشط (FSRS)',
        theme_color: '#0f172a',
        background_color: '#020617',
        display: 'standalone',
        dir: 'rtl',
        lang: 'ar',
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        cleanupOutdatedCaches: true,
        skipWaiting: true,
        clientsClaim: true,
      },
    }),
  ],
});
