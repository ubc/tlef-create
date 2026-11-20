import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";
import { allowSandboxedH5PLibraryPreflight } from "./routes/create/middleware/h5pAssetHeaders.js";

// Vite's own CORS middleware handles OPTIONS before the API proxy. Install
// the same narrowly scoped public-library policy used by Express ahead of it.
const h5pLibraryPreflight: Plugin = {
  name: "create-h5p-library-preflight",
  configureServer(server) {
    server.middlewares.use(allowSandboxedH5PLibraryPreflight);
  },
  configurePreviewServer(server) {
    server.middlewares.use(allowSandboxedH5PLibraryPreflight);
  },
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  server: {
    host: "::",
    port: 8092,
    proxy: {
      '/api': {
        target: 'http://localhost:8051',
        changeOrigin: true,
        secure: false,
      },
      '/h5p-preview-files': {
        target: 'http://localhost:8051',
        changeOrigin: true,
        secure: false,
      }
    }
  },
  plugins: [
    h5pLibraryPreflight,
    react(),
    mode === 'development' &&
    componentTagger(),
  ].filter(Boolean),
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  css: {
    modules: {
      // Enable CSS modules for .module.css files
      localsConvention: 'camelCase',
    },
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
  },
}));
