import type { AddressInfo } from 'node:net';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createDoor } from './door.ts';
import { loadSite } from './files.ts';
import { connect } from './service.ts';
import { readSettings, SettingsProblem } from './settings.ts';

const log = (entry: Record<string, unknown>) => { process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), ...entry })}\n`); };

async function start() {
  const settings = readSettings(process.env, process.env.DIST ?? fileURLToPath(new URL('../dist', import.meta.url)));
  const packed = new Map();
  const sites = await Promise.all(settings.sides.map(async side => ({ side, files: await loadSite(join(settings.dist, side.name), packed) })));
  const missing = sites.filter(s => !s.files.has('/index.html')).map(s => `The ${s.side.name} is not built. Run "npm run build" in the web folder first.`);
  if (missing.length) throw new SettingsProblem(missing);

  const services = { gallery: connect(settings.gallery), orders: connect(settings.orders) };
  const servers = sites.map(({ side, files }) => ({ side, server: createDoor({ settings, side, files, services, log }) }));
  await Promise.all(servers.map(({ side, server }) => new Promise<void>((done, fail) => {
    server.once('error', fail).listen(side.port, settings.host, () => {
      log({ level: 'info', side: side.name, listening: `${settings.host}:${(server.address() as AddressInfo).port}`, open: side.origin });
      done();
    });
  })));

  const stop = () => {
    for (const { server } of servers) { server.close(); server.closeIdleConnections(); }
    // Whoever is still being served gets ten seconds to finish.
    setTimeout(() => process.exit(0), 10_000).unref();
    void Promise.all(servers.map(({ server }) => new Promise(done => server.once('close', done)))).then(() => { services.gallery.close(); services.orders.close(); });
  };
  process.once('SIGTERM', stop).once('SIGINT', stop);
}

start().catch((e: unknown) => {
  const busy = (e as NodeJS.ErrnoException).code === 'EADDRINUSE';
  process.stderr.write(`${e instanceof SettingsProblem ? e.message : busy ? `Something else is already using port ${(e as { port?: number }).port}.` : e instanceof Error ? e.stack : String(e)}\n`);
  process.exit(1);
});
