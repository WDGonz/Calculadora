/**
 * Genera capturas de pantalla para revisión visual (requiere Chrome o Edge).
 * Uso:  node tools/capture.mjs
 * Las imágenes quedan en tests/capturas/.
 *
 * Nota: el modo headless impone un ancho mínimo de ventana (~500 px), así que acá
 * solo se capturan vistas de escritorio. El layout móvil se verifica con las
 * pruebas de integración a 390 px y 320 px (tests/browser.test.mjs).
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from './serve.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUTPUT_DIR = path.join(ROOT, 'tests', 'capturas');

const CANDIDATES = [
    process.env.CALCULADORA_BROWSER,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium'
].filter(Boolean);

function findBrowser() {
    for (const candidate of CANDIDATES) {
        try {
            if (fs.statSync(candidate).isFile()) return candidate;
        } catch (error) {
            /* siguiente candidato */
        }
    }
    return null;
}

function capture(browser, profileDir, shot) {
    return new Promise((resolve, reject) => {
        const child = spawn(browser, [
            '--headless=new',
            '--disable-gpu',
            '--no-sandbox',
            '--hide-scrollbars',
            '--no-first-run',
            '--no-default-browser-check',
            '--no-proxy-server',
            `--user-data-dir=${profileDir}`,
            `--window-size=${shot.width},${shot.height}`,
            `--force-device-scale-factor=${shot.scale}`,
            '--virtual-time-budget=3000',
            `--screenshot=${path.join(OUTPUT_DIR, shot.file)}`,
            shot.url
        ], { stdio: 'ignore' });

        const timer = setTimeout(() => child.kill(), 60000);
        child.on('error', reject);
        child.on('close', (code) => {
            clearTimeout(timer);
            if (code === 0) resolve();
            else reject(new Error(`El navegador terminó con código ${code}`));
        });
    });
}

const browser = findBrowser();
if (!browser) {
    console.error('No se encontró Chrome ni Edge. Definí CALCULADORA_BROWSER.');
    process.exit(1);
}

fs.mkdirSync(OUTPUT_DIR, { recursive: true });

const server = createServer();
await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
});

const { port } = server.address();
const base = `http://127.0.0.1:${port}`;
const profileDir = path.join(os.tmpdir(), `calculadora-captura-${process.pid}-${Date.now()}`);
fs.mkdirSync(profileDir, { recursive: true });

const shots = [
    { file: 'escritorio-oscuro.png', url: `${base}/index.html?theme=dark`, width: 1000, height: 820, scale: 1.5 },
    { file: 'escritorio-claro.png', url: `${base}/index.html?theme=light`, width: 1000, height: 820, scale: 1.5 }
];

try {
    for (const shot of shots) {
        console.log(`Capturando ${shot.file} (${shot.width}x${shot.height})…`);
        await capture(browser, profileDir, shot);
    }
    console.log(`Listo: ${shots.length} capturas en tests/capturas/`);
} finally {
    server.close();
    try {
        fs.rmSync(profileDir, { recursive: true, force: true });
    } catch (error) {
        /* perfil temporal */
    }
}
