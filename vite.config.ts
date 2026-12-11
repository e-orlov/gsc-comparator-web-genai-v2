import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// The OAuth client allows exactly http://localhost:5173 and http://127.0.0.1:5173.
// `--mode extension` builds the same page as a Chrome extension: relative paths, plus the files in extension/.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  server: { host: 'localhost', port: 5173, strictPort: true },
  preview: { host: 'localhost', port: 5173, strictPort: true },
  base: mode === 'extension' ? './' : '/',
  publicDir: mode === 'extension' ? 'extension' : 'public',
  build: {
    outDir: mode === 'extension' ? 'dist-extension' : 'dist',
    modulePreload: { polyfill: false },
    chunkSizeWarningLimit: 2500, // VChart alone is big; this is a local tool
    rollupOptions: { output: { manualChunks: { vchart: ['@visactor/vchart', '@visactor/react-vchart'] } } },
  },
}));
