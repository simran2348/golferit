import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { devvit } from '@devvit/start/vite';
import wasm from 'vite-plugin-wasm';

export default defineConfig({
  // wasm(): Rapier imports its .wasm file directly (ES module integration).
  plugins: [wasm(), react(), tailwind(), devvit()],
});
