import { createServer } from 'vite';
import matchesHandler from '../api/matches.js';
import standingsHandler from '../api/standings.js';

const handlers = new Map([['/api/matches', matchesHandler], ['/api/standings', standingsHandler]]);

const server = await createServer({
  server: { host: '127.0.0.1', port: 5173 },
  plugins: [{
    name: 'local-matches-api',
    configureServer(vite) {
      vite.middlewares.use((req, res, next) => {
        const handler = handlers.get(req.url?.split('?')[0]);
        if (!handler) return next();
        void handler(req, res);
      });
    },
  }],
});
await server.listen();
server.printUrls();
