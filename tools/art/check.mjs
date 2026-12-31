// Checks contract/demo.json and every picture it names. Run: node tools/art/check.mjs
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { COLORS, FEELINGS, KINDS } from '../../web/src/shared/words.ts';

const root = fileURLToPath(new URL('../../', import.meta.url)), wrong = [];
const say = (where, what) => wrong.push(`${where}: ${what}`), need = (ok, where, what) => ok || say(where, what);
const { artists, people, works } = JSON.parse(readFileSync(root + 'contract/demo.json', 'utf8'));
const count = text => text.trim().split(/\s+/).length, whole = n => Number.isInteger(n);
const unique = (list, what) => list.forEach((v, i) => need(list.indexOf(v) === i, what, `"${v}" appears twice`));
const keys = (value, names, where) => need(Object.keys(value).sort().join() === names.split(' ').sort().join(), where, `has fields ${Object.keys(value)}`);
const slug = /^[a-z0-9]+(-[a-z0-9]+)*$/;

/** Walks the tags of a picture: well formed, only drawing elements, nothing that loads or runs. */
function checkPicture(file, where, width, height) {
  const text = readFileSync(file, 'utf8'), open = [], allowed = new Set(['svg', 'g', 'path', 'clipPath']);
  need(Buffer.byteLength(text) < 60 * 1024, where, 'picture is 60 KB or more');
  need(!/NaN|undefined|Infinity/.test(text), where, 'picture has a broken number');
  need(!/\son\w+=|href|style=|filter|<!|<\?|url\((?!#)/.test(text), where, 'picture has something that is not plain drawing');
  let end = 0;
  for (const tag of text.matchAll(/<(\/?)([A-Za-z]+)((?:\s+[a-zA-Z:-]+="[^"<&]*")*)\s*(\/?)>/g)) {
    need(!text.slice(end, tag.index).trim(), where, 'picture has stray text'); end = tag.index + tag[0].length;
    need(allowed.has(tag[2]), where, `picture uses <${tag[2]}>`);
    const names = [...tag[3].matchAll(/([a-zA-Z:-]+)=/g)].map(m => m[1]); need(new Set(names).size === names.length, where, 'picture repeats an attribute');
    if (tag[1]) need(open.pop() === tag[2], where, `picture closes <${tag[2]}> in the wrong place`); else if (!tag[4]) open.push(tag[2]);
  }
  need(!open.length && !text.slice(end).trim(), where, 'picture is not closed');
  const [, w, h, vw, vh] = text.match(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" width="(\d+)" height="(\d+)" viewBox="0 0 (\d+) (\d+)">/) ?? [];
  need(w && w === vw && h === vh, where, 'picture size and viewBox differ');
  need(Math.abs(w / h / (width / height) - 1) < 0.01, where, `picture is ${w} by ${h}, the work is ${width} by ${height}`);
}

unique(artists.map(a => a.id), 'artists'); unique(people.map(p => p.email), 'people'); unique(works.map(w => w.id), 'works'); unique(works.flatMap(w => w.choices.map(c => c.sku)), 'skus');
need(artists.length === 6 && works.length === 24, 'demo', 'should hold 6 artists and 24 works');
need(people.filter(p => p.role === 'owner').length === 1, 'people', 'should have one owner');

for (const a of artists) {
  keys(a, 'id name place line story active version', a.id); need(slug.test(a.id), a.id, 'bad id');
  need(count(a.story) >= 60 && count(a.story) <= 120, a.id, `story has ${count(a.story)} words`);
  need(works.filter(w => w.artistId === a.id).length === 4, a.id, 'should have four works');
  need(people.filter(p => p.artistId === a.id && p.role === 'artist').length === 1, a.id, 'should have one sign-in');
}
for (const p of people) { keys(p, 'email name role artistId', p.email); need(/^[a-z]+@pretend\.example$/.test(p.email), p.email, 'bad address'); need(p.role === 'owner' ? p.artistId === null : artists.some(a => a.id === p.artistId), p.email, 'unknown artist'); }
for (const w of works) {
  keys(w, 'id artistId artistName title kind medium year words image alt width height feelings colors subjects state publishedAt version choices', w.id);
  need(slug.test(w.id), w.id, 'bad id'); need(artists.some(a => a.id === w.artistId && a.name === w.artistName), w.id, 'unknown artist'); need(w.kind in KINDS, w.id, `kind ${w.kind}`);
  need(count(w.words) >= 25 && count(w.words) <= 60, w.id, `words are ${count(w.words)} long`); need(w.alt.length > 40, w.id, 'alt text is too short');
  for (const [name, list, known, lo, hi] of [['feelings', w.feelings, FEELINGS, 1, 3], ['colors', w.colors, COLORS, 1, 4], ['subjects', w.subjects, null, 2, 6]]) {
    need(list.length >= lo && list.length <= hi, w.id, `${list.length} ${name}`); unique(list, `${w.id} ${name}`);
    list.forEach(v => need(known ? v in known : /^[a-z][a-z ]*$/.test(v), w.id, `${name}: ${v}`));
  }
  need([w.width, w.height, w.year, w.version].every(whole), w.id, 'numbers must be whole');
  need(w.state === 'live' ? new Date(w.publishedAt).getUTCFullYear() === 2026 : w.state === 'draft' && w.publishedAt === null, w.id, 'state and publishedAt disagree');
  need(w.choices.length > 0, w.id, 'has nothing to buy');
  for (const c of w.choices) {
    keys(c, 'sku label width height price stock edition', c.sku); need(/^[A-Z0-9-]{1,40}$/.test(c.sku), w.id, `sku ${c.sku}`);
    need(whole(c.price) && c.price >= 1800 && c.price <= 90000, c.sku, `price ${c.price}`);
    need(whole(c.stock) && c.stock >= 0 && c.stock <= (c.edition ?? 1), c.sku, `stock ${c.stock} of ${c.edition ?? 1}`);
    need(Math.abs(c.width / c.height / (w.width / w.height) - 1) < 0.01, c.sku, 'shape differs from the work');
  }
  const file = `${root}web/public/${w.image}`;
  if (existsSync(file)) checkPicture(file, w.id, w.width, w.height); else say(w.id, `no picture at ${w.image}`);
}
for (const f of readdirSync(root + 'web/public/art')) need(works.some(w => w.image === `art/${f}`), f, 'belongs to no work');
need(works.filter(w => w.state === 'live').length === 22, 'works', 'should be 22 live and 2 drafts');
for (const text of [...artists.flatMap(a => [a.story, a.line]), ...works.flatMap(w => [w.words, w.alt, w.title, w.medium])]) need(!/[\u2013\u2014]| - |\b(just|simply|oops)\b/i.test(text), 'text', `wording to fix in "${text.slice(0, 50)}"`);

if (wrong.length) { console.error(wrong.join('\n')); process.exit(1); }
console.log(`Checked ${artists.length} artists, ${people.length} people, ${works.length} works and their pictures. All good.`);
