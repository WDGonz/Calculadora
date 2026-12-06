/*!
 * Calculadora · interfaz de usuario
 * Conecta el motor de cálculo con el DOM y maneja tema, historial y teclado.
 */
(function () {
    'use strict';

    var Engine = window.CalculatorEngine;

    if (!Engine) {
        if (window.console) {
            window.console.error('Calculadora: no se pudo cargar engine.js.');
        }
        return;
    }

    var STORAGE_KEYS = {
        theme: 'calculadora.tema',
        history: 'calculadora.historial'
    };
    var THEMES = ['light', 'dark'];
    var TOAST_DURATION = 1800;

    var calculator = new Engine.Calculator();

    var elements = {
        calculator: document.getElementById('calculator'),
        displayTop: document.getElementById('display-top'),
        displayMain: document.getElementById('display-main'),
        keypad: document.getElementById('keypad'),
        copyButton: document.getElementById('copy-button'),
        themeToggle: document.getElementById('theme-toggle'),
        historyToggle: document.getElementById('history-toggle'),
        historyPanel: document.getElementById('history-panel'),
        historyList: document.getElementById('history-list'),
        historyEmpty: document.getElementById('history-empty'),
        historyClear: document.getElementById('history-clear'),
        historyClose: document.getElementById('history-close'),
        backdrop: document.getElementById('backdrop'),
        toast: document.getElementById('toast'),
        announcer: document.getElementById('announcer')
    };

    var missing = Object.keys(elements).filter(function (name) {
        return !elements[name];
    });
    if (missing.length) {
        if (window.console) {
            window.console.error('Calculadora: faltan elementos del DOM:', missing.join(', '));
        }
        return;
    }

    var lastFocused = null;
    var toastTimer = 0;
    var themeMedia = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
    var appRoot = document.querySelector('.app');

    /* ------------------------------------------------------------------
     * Almacenamiento (con protección para navegadores que lo bloquean)
     * ------------------------------------------------------------------ */

    function readStorage(key) {
        try {
            return window.localStorage.getItem(key);
        } catch (error) {
            return null;
        }
    }

    function writeStorage(key, value) {
        try {
            window.localStorage.setItem(key, value);
        } catch (error) {
            /* Sin persistencia: la app sigue funcionando. */
        }
    }

    /* ------------------------------------------------------------------
     * Tema
     * ------------------------------------------------------------------ */

    function systemTheme() {
        return themeMedia && themeMedia.matches ? 'light' : 'dark';
    }

    function currentTheme() {
        var value = document.documentElement.dataset.theme;
        return THEMES.indexOf(value) !== -1 ? value : systemTheme();
    }

    function applyTheme(theme, persist) {
        document.documentElement.dataset.theme = theme;

        elements.themeToggle.setAttribute(
            'aria-label',
            theme === 'dark' ? 'Cambiar a tema claro' : 'Cambiar a tema oscuro'
        );
        elements.themeToggle.setAttribute('title', theme === 'dark' ? 'Tema claro' : 'Tema oscuro');

        var meta = document.querySelector('meta[name="theme-color"]');
        if (meta) {
            meta.setAttribute('content', theme === 'dark' ? '#0b1020' : '#eef2f9');
        }

        if (persist) {
            writeStorage(STORAGE_KEYS.theme, theme);
        }
    }

    /* ------------------------------------------------------------------
     * Pantalla
     * ------------------------------------------------------------------ */

    function fitDisplay() {
        var main = elements.displayMain;

        // El estado de error tiene su propio tamaño y color definidos por CSS.
        if (main.dataset.status === 'error') {
            if (main.style.fontSize) main.style.removeProperty('font-size');
            return;
        }

        var text = main.textContent || '';
        var available = main.clientWidth;

        if (!available || available < 10) return;

        var size = Math.min(46, Math.max(13, available / (Math.max(text.length, 1) * 0.58)));
        var next = size.toFixed(1) + 'px';
        if (main.style.fontSize !== next) {
            main.style.fontSize = next;
        }
    }

    function announce(view) {
        var message = '';
        if (view.status === 'result') {
            message = 'Resultado: ' + view.main.replace(/\u202F/g, ' ');
        } else if (view.status === 'error') {
            message = 'Error. ' + view.top;
        }
        elements.announcer.textContent = message;
    }

    function render(options) {
        var opts = options || {};
        var view = calculator.getView();

        elements.displayTop.textContent = view.top;
        elements.displayMain.textContent = view.main;
        elements.displayMain.dataset.status = view.status;
        elements.calculator.dataset.status = view.status;

        if (view.status === 'error') {
            elements.displayMain.style.removeProperty('font-size');
        } else {
            fitDisplay();
        }

        elements.copyButton.disabled = view.status !== 'result';

        if (opts.announce) announce(view);
        if (opts.history) renderHistory();
    }

    /* ------------------------------------------------------------------
     * Historial
     * ------------------------------------------------------------------ */

    function clearNode(node) {
        if (typeof node.replaceChildren === 'function') {
            node.replaceChildren();
            return;
        }
        while (node.firstChild) node.removeChild(node.firstChild);
    }

    function renderHistory() {
        var items = calculator.history;
        var fragment = document.createDocumentFragment();

        for (var index = 0; index < items.length; index += 1) {
            var item = items[index];
            var row = document.createElement('li');
            var button = document.createElement('button');

            button.type = 'button';
            button.className = 'history-item';
            button.dataset.index = String(index);
            button.setAttribute(
                'aria-label',
                'Usar el resultado ' + Engine.formatNumber(item.value, { grouping: false }) +
                ' de la operación ' + Engine.pretty(item.expression)
            );

            var expression = document.createElement('span');
            expression.className = 'history-expression';
            expression.textContent = Engine.pretty(item.expression);

            var result = document.createElement('span');
            result.className = 'history-result';
            result.textContent = Engine.formatNumber(item.value);

            button.appendChild(expression);
            button.appendChild(result);
            row.appendChild(button);
            fragment.appendChild(row);
        }

        clearNode(elements.historyList);
        elements.historyList.appendChild(fragment);
        elements.historyEmpty.hidden = items.length > 0;
        elements.historyClear.disabled = items.length === 0;
    }

    function persistHistory() {
        writeStorage(
            STORAGE_KEYS.history,
            JSON.stringify(calculator.history.slice(0, Engine.MAX_HISTORY))
        );
        renderHistory();
    }

    function loadHistory() {
        var raw = readStorage(STORAGE_KEYS.history);
        if (!raw) return;

        try {
            var parsed = JSON.parse(raw);
            calculator.importHistory(parsed);
        } catch (error) {
            /* Datos corruptos: se ignoran sin romper la app. */
        }
    }

    function isPanelOpen() {
        return elements.historyPanel.classList.contains('is-open');
    }

    function openHistory() {
        if (isPanelOpen()) return;

        renderHistory();
        lastFocused = document.activeElement;

        elements.historyPanel.classList.add('is-open');
        elements.backdrop.classList.add('is-open');
        elements.historyPanel.removeAttribute('inert');
        elements.historyPanel.setAttribute('aria-hidden', 'false');
        elements.historyToggle.setAttribute('aria-expanded', 'true');
        if (appRoot) appRoot.setAttribute('inert', '');

        window.setTimeout(function () {
            elements.historyPanel.focus();
        }, 60);
    }

    function closeHistory() {
        if (!isPanelOpen()) return;

        elements.historyPanel.classList.remove('is-open');
        elements.backdrop.classList.remove('is-open');
        elements.historyPanel.setAttribute('aria-hidden', 'true');
        elements.historyToggle.setAttribute('aria-expanded', 'false');
        if (appRoot) appRoot.removeAttribute('inert');

        window.setTimeout(function () {
            if (!isPanelOpen()) {
                elements.historyPanel.setAttribute('inert', '');
            }
        }, 350);

        if (lastFocused && typeof lastFocused.focus === 'function') {
            lastFocused.focus();
        } else {
            elements.historyToggle.focus();
        }
    }

    function trapFocus(event) {
        if (event.key !== 'Tab') return;

        var focusable = elements.historyPanel.querySelectorAll('button:not([disabled])');
        if (!focusable.length) return;

        var first = focusable[0];
        var last = focusable[focusable.length - 1];

        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    }

    /* ------------------------------------------------------------------
     * Avisos y portapapeles
     * ------------------------------------------------------------------ */

    function showToast(message) {
        elements.toast.textContent = message;
        elements.toast.classList.add('is-visible');
        window.clearTimeout(toastTimer);
        toastTimer = window.setTimeout(function () {
            elements.toast.classList.remove('is-visible');
        }, TOAST_DURATION);
    }

    function legacyCopy(text) {
        var area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();

        var copied = false;
        try {
            copied = document.execCommand('copy');
        } catch (error) {
            copied = false;
        }

        document.body.removeChild(area);
        return copied;
    }

    function copyResult() {
        var view = calculator.getView();
        if (view.status !== 'result') return;

        var text = Engine.formatNumber(calculator.value, { grouping: false, maxDecimals: 12 });

        function success() {
            showToast('Resultado copiado');
        }

        function failure() {
            if (legacyCopy(text)) {
                success();
            } else {
                showToast('No se pudo copiar');
            }
        }

        if (navigator.clipboard && navigator.clipboard.writeText) {
            navigator.clipboard.writeText(text).then(success, failure);
        } else {
            failure();
        }
    }

    /* ------------------------------------------------------------------
     * Entrada de datos
     * ------------------------------------------------------------------ */

    function pressKey(key) {
        calculator.press(key);
        var isEquals = key === '=';
        render({ announce: isEquals, history: isEquals });
        if (isEquals) persistHistory();
    }

    function flashKey(key) {
        var button = elements.keypad.querySelector('.key[data-key="' + key + '"]');
        if (!button) return;

        button.classList.add('is-active');
        window.clearTimeout(button._flashTimer);
        button._flashTimer = window.setTimeout(function () {
            button.classList.remove('is-active');
        }, 130);
    }

    function keyFromEvent(event) {
        var key = event.key;

        if (key >= '0' && key <= '9' && key.length === 1) return key;
        if (key === 'x' || key === 'X') return '*';
        if (key === 'c' || key === 'C') return 'clear';
        if (key === 'n' || key === 'N') return 'negate';

        switch (key) {
            case '.': case ',': return '.';
            case '+': case '-': case '*': case '/': return key;
            case '%': return '%';
            case '(': case ')': return key;
            case '=': case 'Enter': return '=';
            case 'Backspace': return 'delete';
            case 'Delete': case 'Escape': return 'clear';
            default: return null;
        }
    }

    /* ------------------------------------------------------------------
     * Eventos
     * ------------------------------------------------------------------ */

    elements.keypad.addEventListener('click', function (event) {
        var button = event.target.closest('button[data-key]');
        if (!button || !elements.keypad.contains(button)) return;
        pressKey(button.dataset.key);
    });

    elements.themeToggle.addEventListener('click', function () {
        applyTheme(currentTheme() === 'dark' ? 'light' : 'dark', true);
    });

    elements.historyToggle.addEventListener('click', function () {
        if (isPanelOpen()) {
            closeHistory();
        } else {
            openHistory();
        }
    });

    elements.historyClose.addEventListener('click', closeHistory);
    elements.historyPanel.addEventListener('keydown', trapFocus);

    elements.historyClear.addEventListener('click', function () {
        calculator.history = [];
        persistHistory();
        showToast('Historial borrado');
    });

    elements.historyList.addEventListener('click', function (event) {
        var button = event.target.closest('.history-item');
        if (!button) return;

        var index = Number(button.dataset.index);
        var item = calculator.history[index];
        if (!item) return;

        calculator.setValue(item.value);
        render();
        closeHistory();
        showToast('Resultado cargado');
    });

    elements.backdrop.addEventListener('click', closeHistory);
    elements.copyButton.addEventListener('click', copyResult);

    window.addEventListener('keydown', function (event) {
        if (event.defaultPrevented) return;

        if (event.ctrlKey || event.metaKey) {
            if ((event.key === 'c' || event.key === 'C') && !String(window.getSelection())) {
                event.preventDefault();
                copyResult();
            }
            return;
        }

        if (event.altKey || event.key === 'Tab') return;

        if (event.key === 'Escape' && isPanelOpen()) {
            event.preventDefault();
            closeHistory();
            return;
        }

        if (isPanelOpen()) return;

        var key = keyFromEvent(event);
        if (!key) return;

        event.preventDefault();
        flashKey(key);
        pressKey(key);
    });

    if (typeof ResizeObserver === 'function') {
        new ResizeObserver(fitDisplay).observe(elements.displayMain.parentElement);
    }
    window.addEventListener('resize', fitDisplay);

    if (themeMedia) {
        var handleSystemTheme = function () {
            if (!readStorage(STORAGE_KEYS.theme)) {
                applyTheme(systemTheme(), false);
            }
        };
        if (typeof themeMedia.addEventListener === 'function') {
            themeMedia.addEventListener('change', handleSystemTheme);
        } else if (typeof themeMedia.addListener === 'function') {
            themeMedia.addListener(handleSystemTheme);
        }
    }

    /* ------------------------------------------------------------------
     * Inicio
     * ------------------------------------------------------------------ */

    applyTheme(currentTheme(), false);
    loadHistory();
    render();
    renderHistory();
    document.documentElement.dataset.app = 'listo';
})();
