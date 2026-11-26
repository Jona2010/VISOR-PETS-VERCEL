import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readFile, stat } from 'node:fs/promises';
const root = fileURLToPath(new URL('../public/', import.meta.url));
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8', '.mp4':'video/mp4', '.webp':'image/webp', '.png':'image/png', '.svg':'image/svg+xml', '.wasm':'application/wasm', '.pdf':'application/pdf' };
const server = http.createServer(async (req, res) => {
    try {
        const url = new URL(req.url, 'http://localhost');
        const filename = path.resolve(root, '.' + decodeURIComponent(url.pathname === '/' ? '/visor.html' : url.pathname));
        if (!filename.startsWith(root)) { res.writeHead(403).end(); return; }
        await stat(filename);
        res.writeHead(200, { 'Content-Type': types[path.extname(filename)] || 'application/octet-stream', 'X-Content-Type-Options':'nosniff' });
        res.end(await readFile(filename));
    } catch { res.writeHead(404).end('No encontrado'); }
});
server.listen(Number(process.env.PORT || 8765), '127.0.0.1', () => console.log('Visor: http://127.0.0.1:' + server.address().port));
