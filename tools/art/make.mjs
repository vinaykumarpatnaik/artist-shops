// Draws every picture and writes contract/demo.json. Run: node tools/art/make.mjs [work-id ...]
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { blocks } from './blocks.mjs';
import { demo } from './catalog.mjs';
import { cuts } from './cuts.mjs';
import { rooms } from './rooms.mjs';
import { tides } from './tides.mjs';
import { torn } from './torn.mjs';
import { weaves } from './weaves.mjs';

const root = fileURLToPath(new URL('../../', import.meta.url)), only = process.argv.slice(2);

mkdirSync(root + 'web/public/art', { recursive: true });
for (const [id, draw] of Object.entries({ ...tides, ...rooms, ...blocks, ...weaves, ...cuts, ...torn })) {
  if (only.length && !only.includes(id)) continue;
  const text = draw();
  writeFileSync(`${root}web/public/art/${id}.svg`, text);
  console.log(`${id} ${(Buffer.byteLength(text) / 1024).toFixed(1)} KB`);
}
writeFileSync(root + 'contract/demo.json', JSON.stringify(demo, null, 2) + '\n');
