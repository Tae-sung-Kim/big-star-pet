import { resolve } from 'node:path';
import { defineConfig } from 'electron-vite';

const alias = { '@shared': resolve(import.meta.dirname, 'src/shared') };

export default defineConfig({
  main: { resolve: { alias } },
  preload: { resolve: { alias } },
  renderer: {
    root: resolve(import.meta.dirname, 'src/renderer'),
    resolve: { alias },
    build: {
      rollupOptions: {
        input: {
          pet: resolve(import.meta.dirname, 'src/renderer/pet/index.html'),
          chat: resolve(import.meta.dirname, 'src/renderer/chat/index.html'),
        },
      },
    },
  },
});
