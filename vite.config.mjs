import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': { target: 'http://127.0.0.1:8787', changeOrigin: true },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('/node_modules/')) return undefined;
          if (id.includes('/node_modules/three/')) return 'three-core';
          if (id.includes('/node_modules/@react-three/fiber/')) return 'react-three-fiber';
          if (id.includes('/node_modules/@react-three/drei/') || id.includes('/node_modules/three-stdlib/')) return 'three-helpers';
          return undefined;
        },
      },
    },
  },
  test: { environment: 'node' },
});
