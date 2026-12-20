import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// L'API de développement est le serveur de TEST (5195 par défaut, DENIZ_API pour un autre). Jamais 5170, la vraie application.
export default defineConfig({
  plugins: [react()],
  base: '/',
  build: { outDir: 'dist/renderer', emptyOutDir: true, chunkSizeWarningLimit: 1500 },
  server: { port: Number(process.env.DENIZ_UI) || 5173, strictPort: true, hmr: { overlay: false }, proxy: { '/api': process.env.DENIZ_API || 'http://localhost:5195' }, watch: { ignored: ['**/archives/**', '**/apercu/**', '**/release/**', '**/docs/**', '**/devdata/**'] } },
});
