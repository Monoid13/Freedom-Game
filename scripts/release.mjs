/**
 * Everything needed to hand the game out, in release/:
 *   index.html               the whole game in one file. Opens from disk, in an iframe, with or without storage.
 *   vesperstone-<version>.zip  the normal build, for a web host. It can be installed and played offline.
 *   node scripts/release.mjs
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve, sep } from 'node:path';
import { crc32, deflateRawSync } from 'node:zlib';
import { build } from 'vite';

const root = resolve(import.meta.dirname, '..');

/** One page out of a build: script, style and icon move inside, and whatever points to another file goes. */
export function onePage(dist) {
  const read = (path) => readFileSync(join(dist, path), 'utf8');
  let script = '';
  let html = read('index.html')
    .replace(/\s*<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src) => { script += read(src); return ''; })
    // A function, because a plain replacement would read the $ signs in minified code as commands.
    .replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) => `<style>${read(href)}</style>`)
    .replace(/<link rel="icon"[^>]*href="([^"]*icon-32\.png)"[^>]*>/, (_, href) => `<link rel="icon" type="image/png" href="data:image/png;base64,${readFileSync(join(dist, href)).toString('base64')}" />`)
    .replace(/\s*<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*href="\.[^>]*>/g, '')
    .replace(/\s*<meta (?:property="og:image|name="twitter:card)[^>]*>/g, '');
  html = html.replace('</body>', () => `  <script type="module">${script.replace(/<\/(?=script)/gi, '<\\/')}</script>\n  </body>`);
  const left = html.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, '').match(/(?:src|href)="(?!data:)[^"]*"/g);
  if (!script || left) throw new Error(`the page is not self-contained: ${left ?? 'no script found'}`);
  return html;
}

/** A zip file, small enough to write by hand. The same files always give the same bytes. */
export function zip(files) {
  const parts = [];
  const index = [];
  let at = 0;
  for (const { name, data } of files) {
    const path = Buffer.from(name, 'utf8');
    const packed = deflateRawSync(data, { level: 9 });
    // needs 2.0, UTF-8 names, deflate, 1 January 2026 at midnight
    const common = Buffer.alloc(26);
    [[20, 0, 2], [0x0800, 2, 2], [8, 4, 2], [0, 6, 2], [(46 << 9) | (1 << 5) | 1, 8, 2], [crc32(data), 10, 4], [packed.length, 14, 4], [data.length, 18, 4], [path.length, 22, 2]]
      .forEach(([value, offset, size]) => common.writeUIntLE(value, offset, size));
    const head = Buffer.concat([Buffer.from('PK\x03\x04'), common, path]);
    const tail = Buffer.alloc(14);
    tail.writeUInt32LE(at, 10);
    index.push(Buffer.from('PK\x01\x02'), Buffer.from([20, 0]), common, tail, path);
    parts.push(head, packed);
    at += head.length + packed.length;
  }
  const directory = Buffer.concat(index);
  const end = Buffer.alloc(18);
  end.writeUInt16LE(files.length, 4);
  end.writeUInt16LE(files.length, 6);
  end.writeUInt32LE(directory.length, 8);
  end.writeUInt32LE(at, 12);
  return Buffer.concat([...parts, directory, Buffer.from('PK\x05\x06'), end]);
}

export const filesOf = (dist) => readdirSync(dist, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
  .map((f) => join(f.parentPath, f.name)).sort().map((path) => ({ name: path.slice(dist.length + 1).split(sep).join('/'), data: readFileSync(path) }));

if (process.argv[1] === import.meta.filename) {
  const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  const dist = join(root, 'dist');
  const out = join(root, 'release');
  await build({ root, logLevel: 'warn' });
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const write = (name, data) => {
    writeFileSync(join(out, name), data);
    console.log(`release/${name}  ${(Buffer.byteLength(data) / 1024).toFixed(0)} kB`);
  };
  write('index.html', onePage(dist));
  write(`vesperstone-${version}.zip`, zip(filesOf(dist)));
}
