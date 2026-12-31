// Checks the types, then builds each side into dist/<side>. Every side is its own site, so nobody downloads another's code.
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const web = fileURLToPath(new URL('..', import.meta.url));
function run(file, args, env = {}) {
  const { status } = spawnSync(process.execPath, [join(web, 'node_modules', file), ...args], { cwd: web, stdio: 'inherit', env: { ...process.env, ...env } });
  if (status !== 0) process.exit(status ?? 1);
}

if (!process.argv.includes('--no-types')) run('typescript/bin/tsc', ['--noEmit']);
rmSync(join(web, 'dist'), { recursive: true, force: true });

const sites = ['shop', 'studio', 'office', ...(existsSync(join(web, 'sites/demo/index.html')) ? ['demo'] : [])], sizes = [];
for (const site of sites) {
  run('vite/bin/vite.js', ['build', '--logLevel', 'warn'], { SITE: site });
  // The content policy would block these in the browser, silently for most people. Better to stop here.
  const html = readFileSync(join(web, 'dist', site, 'index.html'), 'utf8');
  if (/<script(?![^>]*\ssrc=)|<style|\sstyle=|\son\w+=/i.test(html)) { console.error(`dist/${site}/index.html has a script or style written into the page. Move it to a file.`); process.exit(1); }
  const folder = join(web, 'dist', site, 'assets'), weigh = end => readdirSync(folder).filter(f => f.endsWith(end)).reduce((n, f) => n + gzipSync(readFileSync(join(folder, f))).length, 0);
  sizes.push({ site, 'script KB': Math.round(weigh('.js') / 102.4) / 10, 'style KB': Math.round(weigh('.css') / 102.4) / 10 });
}
console.log('Built, as sent to the browser:');
console.table(sizes);
