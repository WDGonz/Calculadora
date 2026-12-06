/*!
 * Calculadora · motor de cálculo
 * Núcleo puro: no toca el DOM ni depende de librerías, así se puede probar con Node.
 * Se expone como `window.CalculatorEngine` en el navegador y como módulo CommonJS en Node.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.CalculatorEngine = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAX_EXPRESSION_LENGTH = 42;
  var MAX_INPUT_DIGITS = 15;
  var MAX_HISTORY = 50;
  var DISPLAY_DECIMALS = 10;
  var GROUP_SEPARATOR = '\u202F';
  var EXPONENTIAL_BIG = 1e15;
  var EXPONENTIAL_SMALL = 1e-9;
  var OPERATORS = '+-*/';

  /* ------------------------------------------------------------------ *
   * Errores
   * ------------------------------------------------------------------ */

  function CalculatorError(code, message) {
    this.name = 'CalculatorError';
    this.code = code;
    this.message = message || code;
    if (Error.captureStackTrace) {
      Error.captureStackTrace(this, CalculatorError);
    } else {
      this.stack = new Error(this.message).stack;
    }
  }
  CalculatorError.prototype = Object.create(Error.prototype);
  CalculatorError.prototype.constructor = CalculatorError;

  /* ------------------------------------------------------------------ *
   * Utilidades numéricas
   * ------------------------------------------------------------------ */

  function isDigit(char) {
    return char >= '0' && char <= '9';
  }

  function isOperatorChar(char) {
    return typeof char === 'string' && char.length === 1 && OPERATORS.indexOf(char) !== -1;
  }

  /**
   * Limpia el ruido inevitable del punto flotante (0.1 + 0.2 = 0.30000000000000004).
   * Se conservan 15 dígitos significativos, que es el límite real de un double,
   * de modo que nunca se pierde precisión de entrada (máximo 15 dígitos).
   */
  function normalize(value) {
    if (!Number.isFinite(value) || value === 0) return value;
    var rounded = Number(value.toPrecision(15));
    if (!Number.isFinite(rounded)) return value;
    return Object.is(rounded, -0) ? 0 : rounded;
  }

  /* ------------------------------------------------------------------ *
   * Tokenizador
   * ------------------------------------------------------------------ */

  function tokenize(source) {
    var tokens = [];
    var index = 0;
    var length = source.length;

    while (index < length) {
      var char = source[index];

      if (char === ' ' || char === '\t') {
        index += 1;
        continue;
      }

      if (isDigit(char) || char === '.') {
        var literal = '';
        while (index < length && (isDigit(source[index]) || source[index] === '.')) {
          literal += source[index];
          index += 1;
        }

        // Notación científica (aparece al encadenar resultados muy grandes o muy chicos).
        if (index < length && (source[index] === 'e' || source[index] === 'E')) {
          var cursor = index + 1;
          var sign = '';
          if (cursor < length && (source[cursor] === '+' || source[cursor] === '-')) {
            sign = source[cursor];
            cursor += 1;
          }
          if (cursor < length && isDigit(source[cursor])) {
            var exponent = '';
            while (cursor < length && isDigit(source[cursor])) {
              exponent += source[cursor];
              cursor += 1;
            }
            literal += 'e' + sign + exponent;
            index = cursor;
          }
        }

        if (literal.indexOf('.') !== literal.lastIndexOf('.')) {
          throw new CalculatorError('invalid-number', 'Número no válido');
        }
        if (literal === '.' || literal === '') {
          throw new CalculatorError('invalid-number', 'Número no válido');
        }

        var number = Number(literal);
        if (!Number.isFinite(number)) {
          throw new CalculatorError('overflow', 'El resultado es demasiado grande');
        }

        tokens.push({ type: 'number', value: number });
        continue;
      }

      if (char === '%') {
        tokens.push({ type: 'percent', value: '%' });
        index += 1;
        continue;
      }

      if (isOperatorChar(char)) {
        tokens.push({ type: 'operator', value: char });
        index += 1;
        continue;
      }

      if (char === '(' || char === ')') {
        tokens.push({ type: 'paren', value: char });
        index += 1;
        continue;
      }

      throw new CalculatorError('invalid-character', 'Carácter no válido');
    }

    return tokens;
  }

  /* ------------------------------------------------------------------ *
   * Parser por descenso recursivo (precedencia y asociatividad correctas)
   * ------------------------------------------------------------------ */

  function Parser(tokens) {
    this.tokens = tokens;
    this.index = 0;
  }

  Parser.prototype.peek = function () {
    return this.tokens[this.index];
  };

  Parser.prototype.consume = function () {
    var token = this.tokens[this.index];
    this.index += 1;
    return token;
  };

  Parser.prototype.parse = function () {
    var value = this.parseExpression();
    if (this.index < this.tokens.length) {
      throw new CalculatorError('unexpected-token', 'Expresión no válida');
    }
    return value;
  };

  Parser.prototype.parseExpression = function () {
    var value = this.parseTerm();
    var token = this.peek();
    while (token && token.type === 'operator' && (token.value === '+' || token.value === '-')) {
      this.consume();
      var right = this.parseTerm();
      value = normalize(token.value === '+' ? value + right : value - right);
      token = this.peek();
    }
    return value;
  };

  Parser.prototype.parseTerm = function () {
    var value = this.parseUnary();
    var token = this.peek();
    while (token && token.type === 'operator' && (token.value === '*' || token.value === '/')) {
      this.consume();
      var right = this.parseUnary();
      if (token.value === '/') {
        if (right === 0) {
          throw new CalculatorError('division-by-zero', 'No se puede dividir por cero');
        }
        value = normalize(value / right);
      } else {
        value = normalize(value * right);
      }
      token = this.peek();
    }
    return value;
  };

  Parser.prototype.parseUnary = function () {
    var token = this.peek();
    if (token && token.type === 'operator' && (token.value === '-' || token.value === '+')) {
      this.consume();
      var value = this.parseUnary();
      return token.value === '-' ? -value : value;
    }
    return this.parsePostfix();
  };

  Parser.prototype.parsePostfix = function () {
    var value = this.parsePrimary();
    while (this.peek() && this.peek().type === 'percent') {
      this.consume();
      value = normalize(value / 100);
    }
    return value;
  };

  Parser.prototype.parsePrimary = function () {
    var token = this.peek();

    if (!token) {
      throw new CalculatorError('incomplete', 'La expresión está incompleta');
    }

    if (token.type === 'number') {
      this.consume();
      return token.value;
    }

    if (token.type === 'paren' && token.value === '(') {
      this.consume();
      var value = this.parseExpression();
      var closing = this.peek();
      if (!closing || closing.type !== 'paren' || closing.value !== ')') {
        throw new CalculatorError('unbalanced', 'Falta cerrar un paréntesis');
      }
      this.consume();
      return value;
    }

    if (token.type === 'paren' && token.value === ')') {
      throw new CalculatorError('unbalanced', 'Hay un paréntesis de más');
    }

    throw new CalculatorError('incomplete', 'La expresión está incompleta');
  };

  /* ------------------------------------------------------------------ *
   * API de cálculo y formato
   * ------------------------------------------------------------------ */

  function evaluate(source) {
    var text = source == null ? '' : String(source);
    if (!text.replace(/\s+/g, '')) {
      throw new CalculatorError('empty', 'La expresión está vacía');
    }

    var tokens = tokenize(text);
    if (!tokens.length) {
      throw new CalculatorError('empty', 'La expresión está vacía');
    }

    var value = new Parser(tokens).parse();

    if (typeof value !== 'number' || Number.isNaN(value)) {
      throw new CalculatorError('invalid-result', 'Resultado no válido');
    }
    if (!Number.isFinite(value)) {
      throw new CalculatorError('overflow', 'El resultado es demasiado grande');
    }

    return normalize(value);
  }

  function trimMantissa(text) {
    var parts = String(text).split('e');
    var mantissa = parts[0];
    if (mantissa.indexOf('.') !== -1) {
      mantissa = mantissa.replace(/0+$/, '').replace(/\.$/, '');
    }
    return mantissa + 'e' + parts[1];
  }

  /**
   * Convierte un número a texto legible: agrupa miles con espacio fino,
   * recorta ceros sobrantes y usa notación científica en extremos.
   */
  function formatNumber(value, options) {
    var opts = options || {};
    var grouping = opts.grouping !== false;
    var maxDecimals = typeof opts.maxDecimals === 'number' ? opts.maxDecimals : DISPLAY_DECIMALS;

    if (typeof value !== 'number' || Number.isNaN(value)) return 'Error';
    if (!Number.isFinite(value)) return value > 0 ? '∞' : '-∞';

    var number = Object.is(value, -0) ? 0 : value;
    if (number === 0) return '0';

    var absolute = Math.abs(number);
    if (absolute >= EXPONENTIAL_BIG || absolute < EXPONENTIAL_SMALL) {
      return trimMantissa(number.toExponential(8));
    }

    if (maxDecimals < 0) maxDecimals = 0;
    if (maxDecimals > 100) maxDecimals = 100;

    var text = number.toFixed(maxDecimals);
    if (text.indexOf('.') !== -1) {
      text = text.replace(/0+$/, '').replace(/\.$/, '');
    }

    if (!grouping) return text;

    var negative = text.charAt(0) === '-';
    if (negative) text = text.slice(1);

    var dot = text.indexOf('.');
    var integer = dot === -1 ? text : text.slice(0, dot);
    var fraction = dot === -1 ? '' : text.slice(dot);
    var grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, GROUP_SEPARATOR);

    return (negative ? '-' : '') + grouped + fraction;
  }

  /**
   * Da formato a la expresión que se va escribiendo (× ÷ − y espacios).
   * Tolera expresiones incompletas porque se usa en vivo mientras se tipea.
   */
  function pretty(expression) {
    var source = expression == null ? '' : String(expression);
    source = source.replace(/\s+/g, '');
    if (!source) return '';

    var output = '';
    var previous = 'start';
    var index = 0;

    while (index < source.length) {
      var char = source[index];

      if (isDigit(char) || char === '.') {
        var literal = '';
        while (index < source.length && (isDigit(source[index]) || source[index] === '.')) {
          literal += source[index];
          index += 1;
        }
        if (index < source.length && (source[index] === 'e' || source[index] === 'E')) {
          var exponent = /^[eE][+-]?\d+/.exec(source.slice(index));
          if (exponent) {
            literal += exponent[0];
            index += exponent[0].length;
          }
        }
        output += literal;
        previous = 'number';
        continue;
      }

      if (char === '(') {
        if (previous === 'number' || previous === 'percent' || previous === 'close') {
          output += ' × (';
        } else {
          output += '(';
        }
        previous = 'open';
        index += 1;
        continue;
      }

      if (char === ')') {
        output += ')';
        previous = 'close';
        index += 1;
        continue;
      }

      if (char === '%') {
        output += '%';
        previous = 'percent';
        index += 1;
        continue;
      }

      if (isOperatorChar(char)) {
        var unary = (char === '-' || char === '+') &&
          (previous === 'start' || previous === 'operator' || previous === 'open');

        if (unary) {
          output += char === '-' ? '−' : '+';
        } else {
          output += ' ' + (char === '*' ? '×' : char === '/' ? '÷' : char === '-' ? '−' : '+') + ' ';
        }
        previous = 'operator';
        index += 1;
        continue;
      }

      index += 1;
    }

    return output.replace(/\s+$/, '').replace(/^\s+/, '');
  }

  /* ------------------------------------------------------------------ *
   * Máquina de estados de la calculadora
   * ------------------------------------------------------------------ */

  function lastNumberInfo(expression) {
    var match = /((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)$/.exec(expression);
    if (!match) return null;

    var text = match[0];
    var start = expression.length - text.length;
    var signIndex = start - 1;
    var signed = signIndex >= 0 &&
      expression[signIndex] === '-' &&
      (signIndex === 0 || '+-*/('.indexOf(expression[signIndex - 1]) !== -1);

    return {
      text: text,
      start: signed ? signIndex : start,
      negative: signed
    };
  }

  function toggleSign(expression) {
    var info = lastNumberInfo(expression);
    if (!info) {
      var last = expression.slice(-1);
      if (!expression) return '-';
      if (isOperatorChar(last) || last === '(') return expression + '-';
      return expression;
    }

    if (info.negative) {
      return expression.slice(0, info.start) + expression.slice(info.start + 1);
    }

    var before = expression.slice(0, info.start);
    if (before.slice(-1) === '-') {
      // "5-3" → "5+3": restar el opuesto equivale a sumar.
      return before.slice(0, -1) + '+' + expression.slice(info.start);
    }
    return before + '-' + expression.slice(info.start);
  }

  function valueToExpression(value) {
    if (!Number.isFinite(value)) return '';
    var normalized = Object.is(value, -0) ? 0 : value;
    return String(normalized);
  }

  function normalizeKey(key) {
    if (typeof key !== 'string') return null;
    var aliases = {
      '±': 'negate',
      'AC': 'clear',
      'Del': 'delete',
      '×': '*',
      '÷': '/',
      '−': '-',
      '–': '-',
      '—': '-'
    };
    if (Object.prototype.hasOwnProperty.call(aliases, key)) return aliases[key];
    return key;
  }

  function Calculator(options) {
    var opts = options || {};
    this.maxLength = typeof opts.maxLength === 'number' ? opts.maxLength : MAX_EXPRESSION_LENGTH;
    this.history = [];
    this.reset();
  }

  Calculator.prototype.reset = function () {
    this.expression = '';
    this.lastExpression = '';
    this.error = null;
    this.status = 'input';
    this.value = 0;
  };

  Calculator.prototype.canGrow = function (extra) {
    return this.expression.length + extra <= this.maxLength;
  };

  Calculator.prototype.replaceLast = function (info, text) {
    this.expression = this.expression.slice(0, info.start) + text + this.expression.slice(info.start + info.text.length);
  };

  Calculator.prototype.inputDigit = function (digit) {
    var info = lastNumberInfo(this.expression);

    if (info) {
      var digits = info.text.replace(/[^0-9]/g, '').length;
      if (digits >= MAX_INPUT_DIGITS) return;
      if (info.text === '0') {
        this.replaceLast(info, (info.negative ? '-' : '') + digit);
        return;
      }
      if (!this.canGrow(1)) return;
      this.expression += digit;
      return;
    }

    var last = this.expression.slice(-1);
    var extra = (last === ')' || last === '%') ? '*' + digit : digit;
    if (!this.canGrow(extra.length)) return;
    this.expression += extra;
  };

  Calculator.prototype.inputDecimal = function () {
    var info = lastNumberInfo(this.expression);
    if (!info) {
      var last = this.expression.slice(-1);
      var extra = (last === ')' || last === '%') ? '*0.' : '0.';
      if (!this.canGrow(extra.length)) return;
      this.expression += extra;
      return;
    }
    if (info.text.indexOf('.') !== -1) return;
    if (/[eE]/.test(info.text)) return;
    if (!this.canGrow(1)) return;
    this.expression += '.';
  };

  Calculator.prototype.inputOperator = function (operator) {
    var expression = this.expression;

    if (!expression) {
      if (operator === '-' && this.canGrow(1)) this.expression = '-';
      return;
    }

    var last = expression.slice(-1);
    if (last === '(') {
      if (operator === '-' && this.canGrow(1)) this.expression += '-';
      return;
    }

    if (isOperatorChar(last)) {
      // Después de × o ÷ se admite un signo para escribir un operando negativo.
      if (operator === '-' && (last === '*' || last === '/')) {
        if (this.canGrow(1)) this.expression += '-';
        return;
      }
      this.expression = expression.slice(0, -1) + operator;
      return;
    }

    if (!this.canGrow(1)) return;
    this.expression += operator;
  };

  Calculator.prototype.inputPercent = function () {
    var last = this.expression.slice(-1);
    if (!this.expression) return;
    if (last === '%' || isOperatorChar(last) || last === '(') return;
    if (!this.canGrow(1)) return;
    this.expression += '%';
  };

  Calculator.prototype.inputParenthesis = function (paren) {
    if (paren === '(') {
      var last = this.expression.slice(-1);
      var extra = (last && (isDigit(last) || last === ')' || last === '%')) ? '*(' : '(';
      if (!this.canGrow(extra.length)) return;
      this.expression += extra;
      return;
    }

    var open = 0;
    var close = 0;
    for (var i = 0; i < this.expression.length; i += 1) {
      if (this.expression[i] === '(') open += 1;
      else if (this.expression[i] === ')') close += 1;
    }
    if (open <= close) return;

    var end = this.expression.slice(-1);
    if (!(isDigit(end) || end === ')' || end === '%')) return;
    if (!this.canGrow(1)) return;
    this.expression += ')';
  };

  Calculator.prototype.handleNegate = function () {
    if (this.status === 'result') {
      this.expression = valueToExpression(-this.value);
      this.lastExpression = '';
      this.value = 0;
      this.status = 'input';
      this.error = null;
      return;
    }
    if (this.status === 'error') {
      this.reset();
      return;
    }
    if (!this.expression) {
      this.expression = '-';
      return;
    }
    this.expression = toggleSign(this.expression);
  };

  Calculator.prototype.addHistory = function (expression, value) {
    this.history.unshift({ expression: expression, value: value, timestamp: Date.now() });
    if (this.history.length > MAX_HISTORY) {
      this.history.length = MAX_HISTORY;
    }
  };

  Calculator.prototype.handleEquals = function () {
    if (this.status === 'result' || !this.expression) return;

    try {
      var value = evaluate(this.expression);
      this.lastExpression = this.expression;
      this.value = value;
      this.status = 'result';
      this.error = null;
      this.addHistory(this.expression, value);
    } catch (error) {
      this.status = 'error';
      this.error = error instanceof CalculatorError ? error.message : 'Operación no válida';
      this.value = 0;
    }
  };

  Calculator.prototype.buildPreview = function (expression) {
    if (!expression) return '';
    if (!/[+\-*/%]/.test(expression.slice(1))) return '';
    try {
      return '= ' + formatNumber(evaluate(expression));
    } catch (error) {
      return '';
    }
  };

  Calculator.prototype.getView = function () {
    if (this.status === 'error') {
      return {
        status: 'error',
        expression: this.expression,
        top: this.error || 'Error',
        main: 'Error',
        value: null
      };
    }

    if (this.status === 'result') {
      return {
        status: 'result',
        expression: this.lastExpression,
        top: pretty(this.lastExpression) + ' =',
        main: formatNumber(this.value),
        value: this.value
      };
    }

    var expression = this.expression;
    return {
      status: 'input',
      expression: expression,
      top: this.buildPreview(expression),
      main: expression ? pretty(expression) : '0',
      value: null
    };
  };

  Calculator.prototype.press = function (key) {
    var canonical = normalizeKey(key);
    if (canonical === null) return this.getView();

    if (canonical === 'clear') {
      this.reset();
      return this.getView();
    }

    if (canonical === 'delete') {
      if (this.status !== 'input') {
        this.reset();
      } else {
        this.expression = this.expression.slice(0, -1);
      }
      return this.getView();
    }

    if (canonical === '=') {
      this.handleEquals();
      return this.getView();
    }

    if (canonical === 'negate') {
      this.handleNegate();
      return this.getView();
    }

    // El resto de las teclas requieren modo de edición.
    if (this.status === 'error') {
      this.reset();
    } else if (this.status === 'result') {
      if (isOperatorChar(canonical) || canonical === '%' || canonical === ')') {
        this.expression = valueToExpression(this.value);
        this.lastExpression = '';
        this.value = 0;
        this.status = 'input';
      } else {
        this.reset();
      }
    }

    if (canonical === '.') {
      this.inputDecimal();
    } else if (canonical === '%') {
      this.inputPercent();
    } else if (canonical === '(' || canonical === ')') {
      this.inputParenthesis(canonical);
    } else if (isOperatorChar(canonical)) {
      this.inputOperator(canonical);
    } else if (isDigit(canonical)) {
      this.inputDigit(canonical);
    }

    return this.getView();
  };

  Calculator.prototype.setValue = function (value) {
    var numeric = Number(value);
    if (!Number.isFinite(numeric)) return;
    this.expression = valueToExpression(numeric);
    this.lastExpression = '';
    this.value = 0;
    this.error = null;
    this.status = 'input';
  };

  Calculator.prototype.importHistory = function (items) {
    if (!Array.isArray(items)) return 0;
    var valid = [];
    for (var i = 0; i < items.length && valid.length < MAX_HISTORY; i += 1) {
      var item = items[i];
      if (!item || typeof item !== 'object') continue;
      if (typeof item.expression !== 'string' || !item.expression) continue;
      if (item.expression.length > 200) continue;
      if (typeof item.value !== 'number' || !Number.isFinite(item.value)) continue;
      valid.push({
        expression: item.expression,
        value: item.value,
        timestamp: typeof item.timestamp === 'number' ? item.timestamp : Date.now()
      });
    }
    this.history = valid;
    return valid.length;
  };

  return {
    Calculator: Calculator,
    CalculatorError: CalculatorError,
    evaluate: evaluate,
    formatNumber: formatNumber,
    pretty: pretty,
    normalize: normalize,
    MAX_EXPRESSION_LENGTH: MAX_EXPRESSION_LENGTH,
    MAX_HISTORY: MAX_HISTORY,
    MAX_INPUT_DIGITS: MAX_INPUT_DIGITS,
    GROUP_SEPARATOR: GROUP_SEPARATOR
  };
});
