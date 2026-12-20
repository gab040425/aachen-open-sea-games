import { createServer } from 'vite';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import sports from '../src/data/sports.js';
import merch from '../src/data/merch.js';

const origin = 'https://www.aachenopen.de';
const routes = [
  { path: '/memories', title: 'Memories | Aachen Hackenberg Open: SEA Games 2026', description: 'The ACOP Chronicle revisits the champions, comebacks and community of 5–6 December 2026 in Aachen.' },
  { path: '/matches', title: 'Matches & Results | Aachen Hackenberg Open: SEA Games', description: 'Follow every match, every score, every victory. Tournament schedule and results for 5–6 December 2026.' },
  { path: '/', title: 'Aachen Hackenberg Open: SEA Games 2026', description: 'Three nations. One arena. Join Aachen Hackenberg Open: SEA Games on 5–6 December 2026 for sport, culture and community.' },
  ...sports.map(({ slug, name, description }) => ({ path: `/sports/${slug}`, title: `${name} | Aachen Hackenberg Open: SEA Games`, description })),
  { path: '/merchandise', title: 'Official Merchandise | Aachen Hackenberg Open: SEA Games', description: 'Explore official Aachen Hackenberg Open: SEA Games merchandise.' },
  ...merch.map(({ slug, name }) => ({ path: `/merchandise/${slug}`, title: `${name} | Aachen Hackenberg Open: SEA Games`, description: `Explore the ${name} and its design story at Aachen Hackenberg Open: SEA Games.` })),
];
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const vite = await createServer({ server: { middlewareMode: true }, appType: 'custom', logLevel: 'error' });
try {
  const { render } = await vite.ssrLoadModule('/src/entry-server.js');
  const template = await readFile('dist/index.html', 'utf8');
  // Dynamic match IDs are not known at build time. Serve an unhydrated shell
  // instead of the prerendered homepage through the route-specific SPA fallback.
  await writeFile('dist/matches-shell.html', template.replace(/<title>[^<]*<\/title>/, '<title>Match | Aachen Hackenberg Open: SEA Games</title>'));
  const renderedAt = Date.now();
  for (const route of routes) {
    const body = render(route.path, renderedAt);
    if (!body || !body.includes('<main')) throw new Error(`Missing rendered content for ${route.path}`);
    const meta = `<link rel="canonical" href="${origin}${route.path}"><meta property="og:title" content="${escapeHtml(route.title)}"><meta property="og:description" content="${escapeHtml(route.description)}"><meta property="og:url" content="${origin}${route.path}">`;
    const html = template
      .replace(/<title>[^<]*<\/title>/, `<title>${escapeHtml(route.title)}</title>`)
      .replace(/<meta name="description" content="[^"]*">/, `<meta name="description" content="${escapeHtml(route.description)}">${meta}`)
      .replace('<div id="root"></div>', `<div id="root" data-rendered-at="${renderedAt}">${body}</div>`);
    const target = path.join('dist', route.path.slice(1), 'index.html');
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, html);
    // Vite preview resolves extensionless /memories to .html before its homepage fallback.
    if (route.path === '/memories') await writeFile('dist/memories.html', html);
    console.log(`Prerendered ${route.path}`);
  }
} finally {
  await vite.close();
}
