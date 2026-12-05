import {defineConfig} from 'vite';
import react from '@vitejs/plugin-react';

// Hasil build ditaruh di extension/panel (folder yang dimuat Chrome; kode sumber tetap di ui/).
export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    outDir: '../extension/panel',
    emptyOutDir: true,
    rollupOptions: {input: 'sidepanel.html'},
  },
});
