import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

import { localApi } from './worker/localApi.ts';

export default defineConfig({
  plugins: [react(), localApi()],
  server: { port: 5173, strictPort: true },
});
