import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const backendTarget = process.env.LOGIMIND_BACKEND_URL || 'http://127.0.0.1:8000';

const chunkGroups = [
  [
    /node_modules\/(recharts|victory-vendor|d3-|internmap|delaunator|robust-predicates|decimal\.js-light)/,
    'charts',
  ],
  [/node_modules\/lucide-react/, 'icons'],
  [/node_modules\/(react|react-dom|scheduler)\//, 'react-vendor'],
];

function manualChunks(id) {
  if (!id.includes('node_modules')) return undefined;
  for (const [pattern, name] of chunkGroups) {
    if (pattern.test(id)) return name;
  }
  return 'vendor';
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: backendTarget,
        changeOrigin: true,
      },
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks,
      },
    },
  },
});
