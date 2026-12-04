// Baut die Android-Fassung: alle Module und Stylesheets gebündelt in www/ (npx vite build).
// Die Web-Version (GitHub Pages) lädt die Module weiterhin einzeln, ganz ohne Build.
import { defineConfig } from 'vite';

export default defineConfig({
  base: './', // die App lädt ihre Dateien lokal aus dem APK
  publicDir: false,
  build: {
    outDir: 'www',
    emptyOutDir: true,
    target: 'es2022',
    modulePreload: false,
  },
});
