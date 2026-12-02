import { defineConfig } from 'vite';
import angular from '@vitejs/plugin-angular';
import { resolve } from 'path';

export default defineConfig({
  plugins: [angular()],
  resolve: {
    alias: {
      '@app': resolve(__dirname, 'src/app'),
      '@env': resolve(__dirname, 'src/environments'),
      '@shared': resolve(__dirname, 'src/app/shared'),
      '@core': resolve(__dirname, 'src/app/core'),
    },
  },
  server: {
    port: 4200,
    proxy: {
      '/api/n8n': {
        target: 'http://localhost:5678',
        secure: false,
        changeOrigin: true,
      },
      '/api/functions': {
        target: 'http://localhost:5001',
        secure: false,
        changeOrigin: true,
      },
      '/api/workers': {
        target: 'http://localhost:8787',
        secure: false,
        changeOrigin: true,
      },
    },
  },
  css: {
    postcss: './postcss.config.js',
  },
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.spec.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'json', 'html'],
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.spec.ts', 'src/main.ts', 'src/main.server.ts', 'src/environments/**'],
    },
  },
});
