import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { defineConfig, normalizePath } from 'vite';
import react from '@vitejs/plugin-react';

const root = normalizePath(fileURLToPath(new URL('.', import.meta.url)));
const serverDirectories = [`${root}api/`, `${root}server/`];

// Components use the .js extension, so tell Vite/esbuild to parse JSX in .js files.
export default defineConfig({
  define: {
    __NEWSPAPER_IMAGE__: JSON.stringify(existsSync(root + 'public/memories/hero/newspaper.webp')
      ? '/memories/hero/newspaper.webp' : null),
  },
  plugins: [
    {
      name: 'matches-server-boundary',
      enforce: 'pre',
      transform(_code, id) {
        const path = normalizePath(id.split('?')[0]);
        if (serverDirectories.some((directory) => path.startsWith(directory))) {
          this.error('Server modules are unavailable to Vite');
        }
      },
    },
    react({ include: /\.(js|jsx)$/ }),
  ],
  server: {
    fs: {
      deny: [
        '.env', '.env.*', '*.{crt,pem}', '**/.git/**',
        '*service-account*.json', '*service_account*.json', 'aachenopenmatchesapi-*.json',
        ...serverDirectories.map((directory) => `${directory}**`),
      ],
    },
  },
  esbuild: { loader: 'jsx', include: /src\/.*\.jsx?$/, exclude: [] },
  optimizeDeps: { esbuildOptions: { loader: { '.js': 'jsx' } } },
});
