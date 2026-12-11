import { readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, loadEnv, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/** Puts the OAuth client of the extension (VITE_EXTENSION_CLIENT_ID) into the built manifest. */
const extensionManifest = (clientId: string | undefined): Plugin => ({
  name: 'extension-manifest',
  closeBundle() {
    const file = 'dist-extension/manifest.json';
    const manifest = JSON.parse(readFileSync(file, 'utf8'));
    if (clientId) manifest.oauth2 = { client_id: clientId, scopes: ['https://www.googleapis.com/auth/webmasters.readonly'] };
    else this.warn('VITE_EXTENSION_CLIENT_ID is not set: sign-in will not work in this extension build');
    writeFileSync(file, JSON.stringify(manifest, null, 2) + '\n');
  },
});

// The OAuth client allows exactly http://localhost:5173 and http://127.0.0.1:5173.
// `--mode extension` builds the same page as a Chrome extension: relative paths, plus the files in extension/.
export default defineConfig(({ mode }) => ({
  plugins: [react(), mode === 'extension' && extensionManifest(loadEnv(mode, process.cwd()).VITE_EXTENSION_CLIENT_ID)],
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
