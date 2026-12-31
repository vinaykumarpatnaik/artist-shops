// For working on the pages: each side on its own port, changes shown as you save. The two services have to be running (see start.sh).
//   npm run dev            all three sides
//   npm run dev -- shop    one of them
import { createServer } from 'vite';
import { createDoor } from '../server/door.ts';
import { pack } from '../server/files.ts';
import { connect } from '../server/service.ts';
import { readSettings } from '../server/settings.ts';

const only = process.argv[2];
const settings = readSettings({
  SIDE: only ?? 'all', DEMO: 'true', SERVICE_KEY: 'demo-service-key-not-a-secret', GALLERY_URL: 'http://127.0.0.1:8081', ORDERS_URL: 'http://127.0.0.1:8082', RATE_SCALE: '100', ...process.env,
}, '');
const services = { gallery: connect(settings.gallery), orders: connect(settings.orders) };
// The pages come from Vite here. The front door only answers for the API, so an empty page will do.
const files = new Map([['/index.html', { ...(await pack(Buffer.from('<title></title>'), 1)), type: 'text/html', cache: 'no-cache' }]]);

for (const side of settings.sides) {
  createDoor({ settings, side, files, services, log: e => { if (e.level !== 'info') console.error(side.name, e); } }).listen(side.port, settings.host);
  process.env.SITE = side.name;
  // The front door checks where changes come from, so it is told its own address instead of Vite's.
  const pass = { target: side.origin, changeOrigin: true, headers: { origin: side.origin } };
  const vite = await createServer({ configFile: new URL('../vite.config.ts', import.meta.url).pathname, server: { port: side.port - 3614, strictPort: true, proxy: { '/api': pass, '/pictures': pass, '^/sign-(in|out)$': pass } } });
  await vite.listen();
  console.log(`${side.name.padEnd(7)} ${vite.resolvedUrls?.local[0]}`);
}
