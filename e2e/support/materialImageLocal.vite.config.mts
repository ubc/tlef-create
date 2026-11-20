// Material-image-only QA copy. Existing Audio/IFrame/AR harnesses are unchanged.
import { defineConfig, mergeConfig } from 'vite';
import base from '../../vite.config.mts';
import path from 'node:path';

export default defineConfig(env => {
  const runId = process.env.CREATE_MATERIAL_IMAGE_LOCAL_UI_RUN_ID;
  if (!/^[a-f0-9]{32}$/.test(runId || '')) throw new Error('MATERIAL_IMAGE_LOCAL_UI_RUN_ID_REQUIRED');
  const proxy = Object.fromEntries(['/api', '/h5p-preview-files'].map(route => [route, {
    target: 'http://localhost:8151', changeOrigin: true, secure: false
  }]));
  return mergeConfig(typeof base === 'function' ? base(env) : base, {
    envDir: path.resolve('output/h5p-material-image-local-ui', runId!, 'empty-env'),
    server: { host: '127.0.0.1', port: 8152, strictPort: true, proxy },
    preview: { host: '127.0.0.1', port: 8152, strictPort: true, proxy },
    build: { outDir: path.resolve('output/h5p-material-image-local-ui', runId!, 'dist'), emptyOutDir: true }
  });
});
