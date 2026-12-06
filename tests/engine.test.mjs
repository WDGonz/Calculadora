/**
 * Pruebas unitarias del motor de cálculo.
 * Ejecutar con:  npm test   (o: node --test tests/engine.test.mjs)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const {
  Calculator,
  CalculatorError,
  evaluate,
  formatNumber,
  pretty,
  MAX_HISTORY
} = require('../engine.js');

const GROUP = '\u202F';

/* ------------------------------------------------------------------ *
 * evaluate()
 * ------------------------------------------------------------------ */

test('evalúa las cuatro operaciones básicas', () => {
  assert.equal(evaluate('2+3'), 5);
  assert.equal(evaluate('10-4'), 6);
  assert.equal(evaluate('6*7'), 42);
  assert.equal(evaluate('8/2'), 4);
});

test('respeta precedencia y asociatividad', () => {
  assert.equal(evaluate('2+3*4'), 14);
  assert.equal(evaluate('10-2-3'), 5);
  assert.equal(evaluate('8/2/2'), 2);
  assert.equal(evaluate('2*3+4*5'), 26);
  assert.equal(evaluate('100/10*2'), 20);
});

test('admite números negativos, signos y decimales', () => {
  assert.equal(evaluate('-5+3'), -2);
  assert.equal(evaluate('5*-2'), -10);
  assert.equal(evaluate('--5'), 5);
  assert.equal(evaluate('+7'), 7);
  assert.equal(evaluate('.5+.25'), 0.75);
  assert.equal(evaluate('5.'), 5);
});

test('soporta paréntesis anidados', () => {
  assert.equal(evaluate('(2+3)*4'), 20);
  assert.equal(evaluate('2*(3+4)'), 14);
  assert.equal(evaluate('((2+3)*(4-1))/5'), 3);
});

test('interpreta el porcentaje como postfijo (x/100)', () => {
  assert.equal(evaluate('50%'), 0.5);
  assert.equal(evaluate('200*10%'), 20);
  assert.equal(evaluate('50%+50%'), 1);
});

test('corrige el ruido del punto flotante', () => {
  assert.equal(evaluate('0.1+0.2'), 0.3);
  assert.equal(evaluate('0.1*3'), 0.3);
  assert.equal(evaluate('1.1+2.2'), 3.3);
  assert.equal(evaluate('0.07*100'), 7);
  assert.equal(evaluate('2/3*3'), 2);
});

test('conserva la precisión de enteros grandes', () => {
  assert.equal(evaluate('123456789012345+1'), 123456789012346);
  assert.equal(evaluate('999999999999999+1'), 1e15);
});

test('acepta notación científica generada al encadenar resultados', () => {
  assert.equal(evaluate('2e3'), 2000);
  assert.equal(evaluate('1e+21+5'), 1e21);
});

test('rechaza división por cero con un error controlado', () => {
  assert.throws(() => evaluate('5/0'), (error) => {
    assert.ok(error instanceof CalculatorError);
    assert.equal(error.code, 'division-by-zero');
    assert.match(error.message, /dividir por cero/);
    return true;
  });
  assert.throws(() => evaluate('0/0'), { code: 'division-by-zero' });
});

test('rechaza expresiones incompletas o inválidas', () => {
  assert.throws(() => evaluate(''), { code: 'empty' });
  assert.throws(() => evaluate('   '), { code: 'empty' });
  assert.throws(() => evaluate('5+'), { code: 'incomplete' });
  assert.throws(() => evaluate('*5'), { code: 'incomplete' });
  assert.throws(() => evaluate('abc'), { code: 'invalid-character' });
  assert.throws(() => evaluate('1..2'), { code: 'invalid-number' });
  assert.throws(() => evaluate('(2+3'), { code: 'unbalanced' });
  assert.throws(() => evaluate('2+3)'), { code: 'unexpected-token' });
  assert.throws(() => evaluate('2 3'), { code: 'unexpected-token' });
});

test('nunca evalúa código arbitrario', () => {
  // El motor es un parser propio: lo que no sea número/operador se rechaza.
  assert.throws(() => evaluate('globalThis.__hacked = true'), { code: 'invalid-character' });
  assert.throws(() => evaluate('alert(1)'), { code: 'invalid-character' });
  assert.equal(globalThis.__hacked, undefined);
});

/* ------------------------------------------------------------------ *
 * formatNumber() y pretty()
 * ------------------------------------------------------------------ */

test('formatea números con separador de miles fino', () => {
  assert.equal(formatNumber(0), '0');
  assert.equal(formatNumber(-0), '0');
  assert.equal(formatNumber(15), '15');
  assert.equal(formatNumber(1234.5), `1${GROUP}234.5`);
  assert.equal(formatNumber(1234567), `1${GROUP}234${GROUP}567`);
  assert.equal(formatNumber(-1234.5), `-1${GROUP}234.5`);
  assert.equal(formatNumber(0.3), '0.3');
});

test('redondea la basura decimal y recorta ceros', () => {
  assert.equal(formatNumber(0.30000000000000004), '0.3');
  assert.equal(formatNumber(0.3333333333333333), '0.3333333333');
  assert.equal(formatNumber(42.00000000000001), '42');
});

test('usa notación científica en los extremos', () => {
  assert.equal(formatNumber(1e15), '1e+15');
  assert.equal(formatNumber(1e-10), '1e-10');
  assert.equal(formatNumber(1.23456789e21), '1.23456789e+21');
});

test('permite desactivar el agrupado (para copiar)', () => {
  assert.equal(formatNumber(1234.5, { grouping: false }), '1234.5');
  assert.equal(formatNumber(1 / 3, { grouping: false, maxDecimals: 12 }), '0.333333333333');
});

test('embellece la expresión que se escribe', () => {
  assert.equal(pretty(''), '');
  assert.equal(pretty('12+3*4'), '12 + 3 × 4');
  assert.equal(pretty('-5'), '−5');
  assert.equal(pretty('5*-2'), '5 × −2');
  assert.equal(pretty('50%'), '50%');
  assert.equal(pretty('2*(3+4)'), '2 × (3 + 4)');
  assert.equal(pretty('1e+21+5'), '1e+21 + 5');
  assert.equal(pretty('12+'), '12 +');
});

/* ------------------------------------------------------------------ *
 * Máquina de estados (Calculator)
 * ------------------------------------------------------------------ */

function pressAll(calculator, keys) {
  let view;
  for (const key of keys) view = calculator.press(key);
  return view;
}

test('arma la expresión dígito por dígito', () => {
  const calculator = new Calculator();
  assert.equal(calculator.getView().main, '0');

  pressAll(calculator, ['1', '2']);
  assert.equal(calculator.expression, '12');
  assert.equal(calculator.getView().main, '12');
});

test('evita ceros a la izquierda y puntos duplicados', () => {
  const calculator = new Calculator();
  pressAll(calculator, ['0', '5']);
  assert.equal(calculator.expression, '5');

  pressAll(calculator, ['clear', '0', '.', '5', '.', '2']);
  assert.equal(calculator.expression, '0.52');

  const other = new Calculator();
  pressAll(other, ['.', '5']);
  assert.equal(other.expression, '0.5');
});

test('reemplaza operadores consecutivos y admite signos', () => {
  const calculator = new Calculator();
  pressAll(calculator, ['5', '+', '-', '3']);
  assert.equal(calculator.expression, '5-3');

  pressAll(calculator, ['clear', '5', '*', '-', '2']);
  assert.equal(calculator.expression, '5*-2');
});

test('calcula con = y muestra el resultado', () => {
  const calculator = new Calculator();
  const view = pressAll(calculator, ['1', '2', '+', '3', '=']);
  assert.equal(view.status, 'result');
  assert.equal(view.main, '15');
  assert.equal(view.top, '12 + 3 =');
  assert.equal(calculator.history.length, 1);
  assert.deepEqual(
    { expression: calculator.history[0].expression, value: calculator.history[0].value },
    { expression: '12+3', value: 15 }
  );
});

test('no duplica historial si se presiona = dos veces', () => {
  const calculator = new Calculator();
  pressAll(calculator, ['1', '+', '1', '=', '=']);
  assert.equal(calculator.history.length, 1);
});

test('muestra vista previa en vivo', () => {
  const calculator = new Calculator();
  pressAll(calculator, ['1', '2']);
  assert.equal(calculator.getView().top, '');

  pressAll(calculator, ['+', '3']);
  assert.equal(calculator.getView().top, '= 15');

  pressAll(calculator, ['clear', '5', '%']);
  assert.equal(calculator.getView().top, '= 0.05');
});

test('continúa el cálculo desde el resultado', () => {
  const calculator = new Calculator();
  pressAll(calculator, ['1', '2', '+', '3', '=']);
  const view = pressAll(calculator, ['*', '2', '=']);
  assert.equal(view.main, '30');
});

test('al escribir un dígito después de = empieza de cero', () => {
  const calculator = new Calculator();
  pressAll(calculator, ['1', '2', '+', '3', '=']);
  pressAll(calculator, ['7']);
  assert.equal(calculator.expression, '7');
  assert.equal(calculator.status, 'input');
});

test('borrar retrocede y reinicia si el resultado ya estaba mostrado', () => {
  const calculator = new Calculator();
  pressAll(calculator, ['1', '2', '3', 'delete']);
  assert.equal(calculator.expression, '12');

  pressAll(calculator, ['=']);
  pressAll(calculator, ['delete']);
  assert.equal(calculator.expression, '');
  assert.equal(calculator.status, 'input');
  assert.equal(calculator.getView().main, '0');
});

test('clear reinicia la operación pero conserva el historial', () => {
  const calculator = new Calculator();
  pressAll(calculator, ['1', '+', '2', '=']);
  pressAll(calculator, ['clear', '9']);
  assert.equal(calculator.expression, '9');
  assert.equal(calculator.history.length, 1);
});

test('porcentaje y cambio de signo', () => {
  const calculator = new Calculator();
  const percentual = pressAll(calculator, ['5', '0', '%', '=']);
  assert.equal(percentual.main, '0.5');

  const negative = new Calculator();
  pressAll(negative, ['5', 'negate', '=']);
  assert.equal(negative.getView().status, 'result');
  assert.equal(negative.value, -5);
  assert.equal(negative.getView().main, '-5');

  const withOperator = new Calculator();
  pressAll(withOperator, ['5', '+', '3', 'negate', '=']);
  assert.equal(withOperator.value, 2);

  const subtract = new Calculator();
  pressAll(subtract, ['5', '-', '3', 'negate', '=']);
  assert.equal(subtract.value, 8);
});

test('maneja errores y se recupera con la siguiente tecla', () => {
  const calculator = new Calculator();
  const view = pressAll(calculator, ['5', '/', '0', '=']);
  assert.equal(view.status, 'error');
  assert.equal(view.main, 'Error');
  assert.match(view.top, /dividir por cero/);

  const recovered = calculator.press('7');
  assert.equal(recovered.status, 'input');
  assert.equal(calculator.expression, '7');
});

test('admite paréntesis por teclado, con multiplicación implícita', () => {
  const calculator = new Calculator();
  pressAll(calculator, ['(', '2', '+', '3', ')', '*', '4', '=']);
  assert.equal(calculator.value, 20);

  const implicit = new Calculator();
  pressAll(implicit, ['5', '(', '2', ')', '=']);
  assert.equal(implicit.expression, '5*(2)');
  assert.equal(implicit.value, 10);

  const unmatched = new Calculator();
  pressAll(unmatched, ['2', '(', '3', ')', ')', ')']);
  assert.equal(unmatched.expression, '2*(3)');

  const noOpening = new Calculator();
  pressAll(noOpening, ['7', ')']);
  assert.equal(noOpening.expression, '7');
});

test('limita la cantidad de dígitos y la longitud de la expresión', () => {
  const calculator = new Calculator();
  for (let i = 0; i < 30; i += 1) calculator.press('9');
  assert.equal(calculator.expression, '999999999999999');

  const long = new Calculator();
  for (let i = 0; i < 40; i += 1) long.press('1');
  assert.ok(long.expression.length <= 42);
});

test('setValue carga un resultado como nueva entrada', () => {
  const calculator = new Calculator();
  calculator.setValue(42);
  assert.equal(calculator.expression, '42');
  assert.equal(calculator.status, 'input');
});

test('inserta multiplicación implícita al escribir un decimal después de ) o %', () => {
  const calculator = new Calculator();
  pressAll(calculator, ['5', '(', '2', ')', '.']);
  assert.equal(calculator.expression, '5*(2)*0.');

  const percent = new Calculator();
  pressAll(percent, ['5', '0', '%', '.']);
  assert.equal(percent.expression, '50%*0.');
});

test('cambia el signo de resultados en notación científica', () => {
  const calculator = new Calculator();
  calculator.setValue(1e21);
  assert.equal(calculator.expression, '1e+21');

  pressAll(calculator, ['negate']);
  assert.equal(calculator.expression, '-1e+21');

  pressAll(calculator, ['=']);
  assert.equal(calculator.value, -1e21);

  const tiny = new Calculator();
  tiny.setValue(1e-7);
  assert.equal(tiny.expression, '1e-7');
  pressAll(tiny, ['negate', '=']);
  assert.equal(tiny.value, -1e-7);
});

test('ignora el punto decimal dentro de un literal exponencial', () => {
  const calculator = new Calculator();
  calculator.setValue(1e21);
  pressAll(calculator, ['.']);
  assert.equal(calculator.expression, '1e+21');
});

test('importa historial validando cada entrada', () => {
  const calculator = new Calculator();
  const imported = calculator.importHistory([
    { expression: '2+2', value: 4, timestamp: 1 },
    { expression: '', value: 1 },
    { expression: '1+1', value: 'dos' },
    { expression: '3+3', value: 6 }
  ]);
  assert.equal(imported, 2);
  assert.deepEqual(calculator.history.map((item) => item.value), [4, 6]);

  const many = Array.from({ length: MAX_HISTORY + 10 }, (_, index) => ({
    expression: `1+${index}`,
    value: index + 1
  }));
  assert.equal(calculator.importHistory(many), MAX_HISTORY);
});

test('los alias de teclas funcionan', () => {
  const calculator = new Calculator();
  pressAll(calculator, ['7', '×', '6', '=']);
  assert.equal(calculator.value, 42);

  pressAll(calculator, ['clear', '9', '÷', '3', '=']);
  assert.equal(calculator.value, 3);

  pressAll(calculator, ['clear', '1', '0', '−', '4', '=']);
  assert.equal(calculator.value, 6);
});
