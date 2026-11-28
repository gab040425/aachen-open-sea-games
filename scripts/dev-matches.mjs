import { createServer } from 'vite';
import matchesHandler from '../api/matches.js';

const server = await createServer({
  server: { host: '127.0.0.1', port: 5173 },
  plugins: [{
    name: 'local-matches-api',
    configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        if (req.url?.split('?')[0] !== '/api/matches') return next();
        void matchesHandler(req, res);
      });
    },
  }],
});
await server.listen();
server.printUrls();
