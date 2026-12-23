// Local preview: build, serve dist/ on --port (default 10393), rebuild when guides/, site/ or data/ change.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIST = path.join(ROOT, 'dist');
const port = Number(process.argv[process.argv.indexOf('--port') + 1]) || 10393;
const build = () => { try { execFileSync(process.execPath, [path.join(ROOT, 'scripts/build.mjs')], {stdio: 'inherit'}); } catch (e) { console.error('build failed'); } };
build();
let timer = null;
for (const d of ['guides', 'site', 'data']) fs.watch(path.join(ROOT, d), {recursive: true}, () => { clearTimeout(timer); timer = setTimeout(build, 300); });
const TYPES = {'.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf'};
http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  let file = path.join(DIST, p);
  if (!file.startsWith(DIST)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
  if (!fs.existsSync(file)) { res.writeHead(404, {'content-type': 'text/plain'}); return res.end('not found'); }
  res.writeHead(200, {'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store'});
  fs.createReadStream(file).pipe(res);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}/`));
