/**
 * Pruebas de integración en navegador real.
 * Se cargan desde tests/browser.html y los resultados se escriben en <pre id="out">.
 */
(function () {
    'use strict';

    var frame = document.getElementById('frame');
    var output = document.getElementById('out');
    var results = [];
    var pageErrors = [];

    function record(ok, name, detail) {
        results.push({ ok: ok, name: name, detail: detail || '' });
    }

    function check(name, actual, expected) {
        var ok = Object.is(actual, expected);
        record(ok, name, ok ? '' : 'esperado ' + JSON.stringify(expected) + ' · obtenido ' + JSON.stringify(actual));
    }

    function checkTrue(name, value, detail) {
        record(!!value, name, value ? '' : (detail || 'condición falsa'));
    }

    function renderResults(error) {
        if (error) {
            record(false, 'Error inesperado en la prueba', String((error && error.stack) || error));
        }
        if (pageErrors.length) {
            record(false, 'Errores de JavaScript en la página', pageErrors.join(' | '));
        }

        var passed = results.filter(function (item) { return item.ok; }).length;
        var failed = results.length - passed;

        var lines = results.map(function (item) {
            return (item.ok ? 'PASS ' : 'FAIL ') + item.name + (item.detail ? ' — ' + item.detail : '');
        });

        output.textContent = [
            'RESUMEN: ' + passed + ' correctas, ' + failed + ' fallidas, ' + results.length + ' en total.'
        ].concat(lines).join('\n');

        document.title = failed === 0 ? 'OK · ' + passed + ' pruebas' : 'FALLO · ' + failed + ' de ' + results.length;
    }

    function run() {
        var win = frame.contentWindow;
        var doc = frame.contentDocument;

        if (!win || !doc) throw new Error('No se pudo acceder al iframe');

        var main = doc.getElementById('display-main');
        var top = doc.getElementById('display-top');
        var keypad = doc.getElementById('keypad');
        var historyToggle = doc.getElementById('history-toggle');
        var historyPanel = doc.getElementById('history-panel');
        var historyList = doc.getElementById('history-list');
        var themeToggle = doc.getElementById('theme-toggle');
        var copyButton = doc.getElementById('copy-button');

        if (!main || !keypad || !historyPanel) throw new Error('La página no tiene la estructura esperada');

        win.addEventListener('error', function (event) {
            pageErrors.push(String((event && event.message) || 'error'));
        });
        win.addEventListener('unhandledrejection', function (event) {
            pageErrors.push('promesa rechazada: ' + String(event && event.reason));
        });

        function press() {
            for (var index = 0; index < arguments.length; index += 1) {
                var key = arguments[index];
                var button = keypad.querySelector('[data-key="' + key + '"]');
                if (!button) throw new Error('No existe la tecla "' + key + '"');
                button.click();
            }
        }

        function keyboard(key) {
            var event = new win.KeyboardEvent('keydown', { key: key, bubbles: true, cancelable: true });
            win.dispatchEvent(event);
            return event;
        }

        /* ---------------- Estado inicial ---------------- */

        check('estado inicial muestra 0', main.textContent, '0');
        check('estado inicial sin línea superior', top.textContent, '');
        check('el resultado empieza sin poder copiarse', copyButton.disabled, true);

        /* ---------------- Operaciones con clics ---------------- */

        press('1', '2');
        check('los dígitos se escriben', main.textContent, '12');
        check('un número solo no muestra vista previa', top.textContent, '');

        press('+', '3');
        check('vista previa en vivo', top.textContent, '= 15');
        check('expresión con símbolos legibles', main.textContent, '12 + 3');

        press('=');
        check('el resultado reemplaza a la expresión', main.textContent, '15');
        check('línea superior con la operación', top.textContent, '12 + 3 =');
        check('el resultado se puede copiar', copyButton.disabled, false);

        press('*', '2', '=');
        check('se encadena desde el resultado', main.textContent, '30');

        press('7');
        check('un dígito después de = inicia un cálculo nuevo', main.textContent, '7');
        check('estado de edición tras reiniciar', main.dataset.status, 'input');

        press('clear');
        check('AC limpia la pantalla', main.textContent, '0');
        check('AC desactiva el botón de copiar', copyButton.disabled, true);

        press('0', '.', '5', '.');
        check('solo se permite un separador decimal', main.textContent, '0.5');

        press('clear', '2', '+', '3', '*', '4', '=');
        check('respeta la precedencia de operadores', main.textContent, '14');

        press('clear', '5', '/', '0', '=');
        check('la división por cero muestra Error', main.textContent, 'Error');
        check('la división por cero marca el estado', main.dataset.status, 'error');
        checkTrue('la división por cero explica el motivo', top.textContent.indexOf('dividir por cero') !== -1, top.textContent);

        press('7');
        check('se recupera después de un error', main.textContent, '7');

        press('clear', '5', '0', '%', '=');
        check('el porcentaje se calcula como x/100', main.textContent, '0.5');

        press('clear', '9', 'negate');
        check('el cambio de signo se refleja en pantalla', main.textContent, '−9');
        press('=');
        check('el resultado negativo se conserva', main.textContent, '-9');

        /* ---------------- Teclado ---------------- */

        var escapeEvent = keyboard('Escape');
        checkTrue('Escape vacía la pantalla', escapeEvent.defaultPrevented, 'el evento no se interceptó');
        check('Escape limpia el cálculo', main.textContent, '0');

        keyboard('4');
        keyboard('+');
        keyboard('5');
        keyboard('Enter');
        check('el teclado calcula con Enter', main.textContent, '9');

        keyboard('Escape');
        keyboard('1');
        keyboard('2');
        keyboard('3');
        keyboard('Backspace');
        check('Retroceso borra el último carácter', main.textContent, '12');

        keyboard('c');
        keyboard('8');
        keyboard('x');
        keyboard('2');
        keyboard('Enter');
        check('la tecla x multiplica', main.textContent, '16');

        keyboard('c');
        keyboard('1');
        keyboard('0');
        keyboard('/');
        keyboard('4');
        keyboard('Enter');
        check('la tecla / divide', main.textContent, '2.5');

        /* ---------------- Presentación ---------------- */

        press('clear');
        press('9', '9', '9', '9', '9', '9', '9', '9', '9', '9', '9', '9', '9', '9', '9');
        checkTrue(
            'los números largos se ajustan a la pantalla',
            main.scrollWidth <= main.clientWidth + 1,
            'scrollWidth ' + main.scrollWidth + ' > clientWidth ' + main.clientWidth
        );

        checkTrue(
            'la página no se desborda horizontalmente',
            doc.documentElement.scrollWidth <= win.innerWidth + 1,
            'scrollWidth ' + doc.documentElement.scrollWidth + ' vs viewport ' + win.innerWidth
        );

        /* ---------------- Historial ---------------- */

        press('clear', '6', '+', '6', '=');
        historyToggle.click();
        checkTrue('el panel de historial se abre', historyPanel.classList.contains('is-open'));
        check('el historial anuncia su estado', historyToggle.getAttribute('aria-expanded'), 'true');
        checkTrue('el historial registra los cálculos', historyList.children.length >= 5, 'entradas: ' + historyList.children.length);

        var firstItem = historyList.querySelector('.history-item');
        checkTrue('el historial es seleccionable', !!firstItem);

        if (firstItem) {
            var firstResult = firstItem.querySelector('.history-result').textContent;
            firstItem.click();
            check('al elegir un histórico se cierra el panel', historyPanel.classList.contains('is-open'), false);
            checkTrue('el histórico se carga en la pantalla', main.textContent !== '0', 'pantalla: ' + main.textContent);
            checkTrue('el valor coincide con el histórico', main.textContent === firstResult || main.textContent === '−' + firstResult, main.textContent + ' vs ' + firstResult);
        }

        var stored = null;
        try {
            stored = win.localStorage.getItem('calculadora.historial');
        } catch (error) {
            stored = null;
        }
        checkTrue('el historial queda guardado', !!stored && JSON.parse(stored).length > 0);

        /* ---------------- Tema ---------------- */

        var initialTheme = doc.documentElement.dataset.theme;
        themeToggle.click();
        var nextTheme = doc.documentElement.dataset.theme;
        checkTrue('el botón de tema cambia el tema', nextTheme !== initialTheme, initialTheme + ' → ' + nextTheme);
        check(
            'el botón de tema actualiza su etiqueta',
            themeToggle.getAttribute('aria-label'),
            nextTheme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'
        );
        themeToggle.click();
        check('el tema vuelve al original', doc.documentElement.dataset.theme, initialTheme);

        /* ---------------- Accesibilidad estructural ---------------- */

        check('el documento declara español', doc.documentElement.lang, 'es');
        check('el teclado tiene 20 teclas', keypad.querySelectorAll('.key').length, 20);

        var unnamed = Array.prototype.filter.call(keypad.querySelectorAll('.key'), function (button) {
            return !(button.getAttribute('aria-label') || button.textContent.trim());
        });
        check('todas las teclas tienen nombre accesible', unnamed.length, 0);

        var wrongType = Array.prototype.filter.call(doc.querySelectorAll('button'), function (button) {
            return button.type !== 'button';
        });
        check('todos los botones son type=button', wrongType.length, 0);

        var ids = Array.prototype.map.call(doc.querySelectorAll('[id]'), function (element) {
            return element.id;
        });
        check('no hay identificadores duplicados', ids.length, new Set(ids).size);

        /* ---------------- Pantalla chica (320 px) ---------------- */

        frame.style.width = '320px';
        frame.style.height = '640px';

        checkTrue(
            'a 320 px la página no se desborda',
            doc.documentElement.scrollWidth <= 321,
            'scrollWidth ' + doc.documentElement.scrollWidth
        );

        var keypadBox = keypad.getBoundingClientRect();
        checkTrue(
            'a 320 px el teclado entra completo',
            keypadBox.left >= 0 && keypadBox.right <= 320,
            JSON.stringify({ left: keypadBox.left, right: keypadBox.right })
        );

        press('clear', '1', '2', '3', '4', '5', '6', '7', '8', '9');
        checkTrue(
            'a 320 px los números se ajustan a la pantalla',
            main.scrollWidth <= main.clientWidth + 1,
            'scrollWidth ' + main.scrollWidth + ' > clientWidth ' + main.clientWidth
        );
    }

    function start() {
        try {
            run();
        } catch (error) {
            record(false, 'Error al ejecutar las pruebas', String((error && error.message) || error));
        }
        renderResults();
    }

    // Se espera el marcador que la app deja al terminar de inicializarse.
    (function waitForApp(intentos) {
        var doc = frame.contentDocument;
        if (doc && doc.documentElement && doc.documentElement.dataset.app === 'listo') {
            start();
            return;
        }
        if (intentos >= 400) {
            start();
            return;
        }
        window.setTimeout(function () {
            waitForApp(intentos + 1);
        }, 25);
    })(0);
})();
