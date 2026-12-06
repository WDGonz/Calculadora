/**
 * Ejecuta las pruebas de integración de tests/browser.html en un Chrome/Edge headless.
 * Uso:  npm run test:browser
 * Requiere un navegador basado en Chromium. Se puede indicar con la variable CALCULADORA_BROWSER.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../tools/serve.mjs';

const CANDIDATES = [
    process.env.CALCULADORA_BROWSER,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
].filter(Boolean);

function findBrowser() {
    for (const candidate of CANDIDATES) {
        try {
            if (fs.statSync(candidate).isFile()) return candidate;
        } catch (error) {
            /* candidato inexistente: se prueba el siguiente */
        }
    }
    return null;
}

function decodeEntities(text) {
    return text
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&');
}

function fail(message) {
    console.error('FALLO: ' + message);
    process.exitCode = 1;
}

const browser = findBrowser();
if (!browser) {
    fail('no se encontró Chrome ni Edge. Definí CALCULADORA_BROWSER con la ruta al ejecutable.');
} else {
    const server = createServer();
    await new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(0, '127.0.0.1', resolve);
    });

    const { port } = server.address();
    const url = `http://127.0.0.1:${port}/tests/browser.html`;
    const dumpFile = path.join(os.tmpdir(), `calculadora-dom-${process.pid}-${Date.now()}.html`);
    const profileDir = path.join(os.tmpdir(), `calculadora-perfil-${process.pid}-${Date.now()}`);
    fs.mkdirSync(profileDir, { recursive: true });

    console.log(`Navegador: ${browser}`);
    console.log(`URL de prueba: ${url}`);

    const run = await new Promise((resolve) => {
        const descriptor = fs.openSync(dumpFile, 'w');
        const child = spawn(browser, [
            '--headless=new',
            '--disable-gpu',
            '--no-sandbox',
            '--hide-scrollbars',
            '--disable-extensions',
            '--no-first-run',
            '--no-default-browser-check',
            '--no-proxy-server',
            `--user-data-dir=${profileDir}`,
            '--virtual-time-budget=15000',
            '--dump-dom',
            url
        ], { stdio: ['ignore', descriptor, 'ignore'] });

        let timedOut = false;
        const timer = setTimeout(() => {
            timedOut = true;
            child.kill();
        }, 120000);

        function settle(result) {
            clearTimeout(timer);
            try {
                fs.closeSync(descriptor);
            } catch (error) {
                /* descriptor ya cerrado */
            }
            resolve(result);
        }

        child.on('error', (error) => settle({ error: error }));
        child.on('close', (code) => settle({ code: code, timedOut: timedOut }));
    });

    server.close();

    try {
        fs.rmSync(profileDir, { recursive: true, force: true });
    } catch (error) {
        /* perfil temporal: si no se puede borrar, no afecta el resultado */
    }

    if (run.error) {
        fail('no se pudo ejecutar el navegador: ' + run.error.message);
    } else if (run.timedOut) {
        fail('el navegador no terminó a tiempo.');
    }

    let dom = '';
    try {
        dom = fs.readFileSync(dumpFile, 'utf8');
    } catch (error) {
        fail('no se pudo leer la salida del navegador: ' + error.message);
    }

    try {
        fs.unlinkSync(dumpFile);
    } catch (error) {
        /* archivo temporal: si no se puede borrar, no afecta el resultado */
    }

    const match = /<pre id="out">([\s\S]*?)<\/pre>/.exec(dom);
    if (!match) {
        fail('la prueba no llegó a ejecutarse. Fragmento del DOM:\n' + dom.slice(0, 1200));
    } else {
        const report = decodeEntities(match[1]).trim();
        console.log(report);

        const summary = /RESUMEN: (\d+) correctas, (\d+) fallidas, (\d+) en total\./.exec(report);
        if (!summary) {
            fail('no se pudo interpretar el resumen de la prueba.');
        } else if (Number(summary[2]) > 0 || Number(summary[3]) === 0) {
            fail(`quedaron ${summary[2]} verificaciones fallidas.`);
        } else {
            console.log(`\nOK: ${summary[1]} verificaciones de integración superadas.`);
        }
    }
}
