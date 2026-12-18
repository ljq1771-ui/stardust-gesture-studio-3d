import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('@mediapipe/tasks-vision')) return 'mediapipe-vision';
          if (id.includes('node_modules/three/')) return 'three-core';
        },
      },
    },
  },
  plugins: [
    react(),
    {
      name: 'desktop-shutdown-endpoint',
      configureServer(server) {
        server.middlewares.use('/__shutdown', (req, res) => {
          if (req.method !== 'POST') {
            res.statusCode = 405;
            res.end('Method Not Allowed');
            return;
          }
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ ok: true }));
          // Gracefully close Vite server and terminate Node process
          setTimeout(() => {
            server.close().finally(() => process.exit(0));
          }, 120);
        });
      },
    },
  ],
});
