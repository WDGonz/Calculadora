/**
 * Servidor estático mínimo (sin dependencias) para desarrollo y pruebas.
 * Uso:  npm start     → http://127.0.0.1:4173
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SELF = fileURLToPath(import.meta.url);

const MIME_TYPES = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.ico': 'image/x-icon',
    '.webmanifest': 'application/manifest+json'
};

export function createServer() {
    return http.createServer((request, response) => {
        let pathname;

        try {
            pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
        } catch (error) {
            response.writeHead(400, { 'content-type': 'text/plain; charset=utf-8' }).end('Solicitud inválida');
            return;
        }

        if (pathname.endsWith('/')) pathname += 'index.html';

        const filePath = path.resolve(ROOT, '.' + pathname);
        if (filePath !== ROOT && !filePath.startsWith(ROOT + path.sep)) {
            response.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' }).end('Prohibido');
            return;
        }

        fs.stat(filePath, (error, stats) => {
            if (error || !stats.isFile()) {
                response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('No encontrado');
                return;
            }

            const type = MIME_TYPES[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
            response.writeHead(200, {
                'content-type': type,
                'cache-control': 'no-store',
                'x-content-type-options': 'nosniff'
            });
            fs.createReadStream(filePath).pipe(response);
        });
    });
}

if (process.argv[1] === SELF) {
    const port = Number(process.env.PORT) || 4173;
    createServer().listen(port, '127.0.0.1', () => {
        console.log(`Calculadora disponible en http://127.0.0.1:${port}`);
    });
}
