import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.VITE_BASE_PATH || '/',
  plugins: [react()],
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2022',
    cssCodeSplit: true,
    rollupOptions: {
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (
            normalized.includes('vite/preload-helper') ||
            normalized.includes('vite/modulepreload-polyfill') ||
            normalized.includes('commonjsHelpers')
          ) {
            return 'react-vendor';
          }
          if (!normalized.includes('/node_modules/')) return undefined;

          if (
            normalized.includes('/node_modules/react/') ||
            normalized.includes('/node_modules/react-dom/') ||
            normalized.includes('/node_modules/react-router-dom/') ||
            normalized.includes('/node_modules/react-router/') ||
            normalized.includes('/node_modules/scheduler/')
          ) {
            return 'react-vendor';
          }

          if (
            normalized.includes('/node_modules/zustand/') ||
            normalized.includes('/node_modules/axios/')
          ) {
            return 'state-http';
          }

          if (
            normalized.includes('/node_modules/yjs/') ||
            normalized.includes('/node_modules/y-websocket/') ||
            normalized.includes('/node_modules/y-protocols/') ||
            normalized.includes('/node_modules/lib0/')
          ) {
            return 'crdt-vendor';
          }

          if (
            normalized.includes('/node_modules/monaco-editor/esm/vs/basic-languages/') ||
            normalized.includes('/node_modules/monaco-editor/esm/vs/language/')
          ) {
            return 'monaco-languages';
          }

          if (
            normalized.includes('/node_modules/y-monaco/') ||
            normalized.includes('/node_modules/@monaco-editor/react/') ||
            normalized.includes('/node_modules/@monaco-editor/loader/') ||
            normalized.includes('/node_modules/monaco-editor/')
          ) {
            return 'monaco-core';
          }

          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/actuator': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:8080',
        ws: true,
      },
    },
  },
  preview: {
    port: 3000,
    proxy: {
      '/api': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/actuator': {
        target: 'http://localhost:8080',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:8080',
        ws: true,
      },
    },
  },
  test: {
    environment: 'jsdom',
    pool: 'vmThreads',
    maxWorkers: 1,
    testTimeout: 15000,
    globals: true,
    setupFiles: './src/test/setup.ts',
    exclude: ['e2e/**', 'node_modules/**', 'dist/**'],
  },
});
