// Server statis kecil untuk `npm run verify` saat `astro preview` tidak bisa dinyalakan
// (Astro hanya mengizinkan satu preview per proyek; sesi lain bisa sedang memakainya).
// Pakai: VERIFY_STATIC=1 npm.cmd run verify   (lihat verify.config.mjs)
// Perilaku disamakan dengan preview: /dir/ -> index.html, rute tak dikenal -> 404.html berstatus 404.
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { join, extname, normalize, sep } from 'node:path';

const [dir = 'dist', port = '4322'] = process.argv.slice(2);
const root = join(process.cwd(), dir);
const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.xml': 'application/xml', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

const resolve = async (pathname) => {
  const safe = normalize(decodeURIComponent(pathname)).replace(/^([\\/]|\.\.)+/, '');
  let file = join(root, safe);
  if (!file.startsWith(root + sep) && file !== root) return null;
  const info = await stat(file).catch(() => null);
  if (info?.isDirectory()) file = join(file, 'index.html');
  return (await stat(file).catch(() => null))?.isFile() ? file : null;
};

createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://x');
  const file = await resolve(pathname);
  const target = file ?? join(root, '404.html');
  const body = await readFile(target).catch(() => Buffer.from('Not found'));
  res.writeHead(file ? 200 : 404, { 'content-type': types[extname(target)] ?? 'application/octet-stream', 'content-length': body.length });
  res.end(req.method === 'HEAD' ? undefined : body);
}).listen(Number(port), '127.0.0.1', () => console.log(`static ${dir} di http://127.0.0.1:${port}`));
