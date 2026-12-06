# Calculadora

Calculadora web **sin dependencias** con evaluación de expresiones por precedencia, historial, tema claro/oscuro y atajos de teclado.

![Vista de escritorio en tema oscuro](tests/capturas/escritorio-oscuro.png)

## Cómo usarla

No necesita instalación ni conexión a internet:

- Abrir `index.html` con doble clic, o
- `npm start` y visitar <http://127.0.0.1:4173>.

## Funcionalidades

- Suma, resta, multiplicación, división, porcentajes y paréntesis.
- Precedencia real de operadores (`2 + 3 × 4 = 14`) y hasta 15 dígitos significativos.
- Vista previa del resultado mientras se escribe.
- Historial persistente con los últimos 50 cálculos; un clic recupera el resultado.
- Tema claro/oscuro según el sistema, con conmutador y preferencia guardada.
- Teclado físico, copiado del resultado y formato de números legible.
- Diseño responsive (verificado a 320, 390 y escritorio) y accesible: foco visible, etiquetas ARIA, diálogo con fondo inerte y respeto por `prefers-reduced-motion`.
- Resultados sin artefactos de punto flotante: `0.1 + 0.2 = 0.3`.
- Formato con separador de miles fino y notación científica en valores extremos.

## Atajos de teclado

| Tecla | Acción |
| --- | --- |
| <kbd>0</kbd>–<kbd>9</kbd> | Escribir dígitos |
| <kbd>.</kbd> o <kbd>,</kbd> | Separador decimal |
| <kbd>+</kbd> <kbd>-</kbd> <kbd>*</kbd> <kbd>/</kbd> | Operadores (también <kbd>x</kbd>) |
| <kbd>Enter</kbd> o <kbd>=</kbd> | Calcular |
| <kbd>Retroceso</kbd> | Borrar el último carácter |
| <kbd>Esc</kbd>, <kbd>Delete</kbd> o <kbd>C</kbd> | Borrar todo |
| <kbd>%</kbd> | Porcentaje |
| <kbd>(</kbd> <kbd>)</kbd> | Paréntesis |
| <kbd>N</kbd> | Cambiar el signo |
| <kbd>Ctrl</kbd> / <kbd>Cmd</kbd> + <kbd>C</kbd> | Copiar el resultado |

## Estructura

```
index.html          Estructura y contenido
styles.css          Tema claro/oscuro, layout responsive y animaciones
engine.js           Motor de cálculo puro (parser propio, sin DOM)
script.js           Interfaz: tema, historial, teclado y accesibilidad
tests/              Pruebas unitarias y de integración + capturas
tools/              Servidor de desarrollo y capturas de pantalla
```

## Motor de cálculo

`engine.js` no usa `eval`: tokeniza la expresión y la resuelve con un parser de descenso recursivo (precedencia y asociatividad correctas, paréntesis, signos unarios y porcentaje postfijo). El motor también contiene la máquina de estados de la calculadora, por lo que se puede probar sin navegador.

Los resultados se normalizan a 15 dígitos significativos para eliminar el ruido del punto flotante sin perder precisión de entrada. La división por cero y las expresiones incompletas se reportan con mensajes claros en lugar de `Infinity` o `NaN`.

## Pruebas

```bash
npm test              # 36 pruebas unitarias del motor
npm run test:browser  # 51 verificaciones en Chrome/Edge headless
node tools/capture.mjs  # capturas de escritorio en tests/capturas/
```

- `npm test` no necesita instalación: usa el runner incluido en Node 18+.
- `npm run test:browser` levanta un servidor temporal, abre Chrome (o Edge) headless y recorre la interfaz con clics y teclado reales. Se puede indicar el navegador con la variable `CALCULADORA_BROWSER`.
- El layout móvil se comprueba en las pruebas de integración a 390 px y 320 px; el modo headless de Chrome impone un ancho mínimo de ventana, por eso las capturas móviles se tomaron con un iframe de 390 px.

## Problemas corregidos respecto de la versión original

| Problema | Estado |
| --- | --- |
| `eval()` ejecutaba código arbitrario y aceptaba expresiones inválidas | Reemplazado por un parser propio con errores controlados |
| La grilla de 4 columnas no cerraba: `=` caía en una fila extra y quedaba un hueco | Teclado 4×5 sin spans, alineado |
| La pantalla desbordaba la tarjeta (`width: 100%` + `padding` sin `box-sizing`) | `box-sizing: border-box` y layout flexible |
| No se podía encadenar un resultado: los dígitos se pegaban al anterior | Máquina de estados (`input`/`result`/`error`) |
| Decimales y operadores repetidos sin validar (`1.2.3`, `5++3`) | Entrada validada carácter por carácter |
| División por cero mostraba `Infinity` | Mensaje «No se puede dividir por cero» |
| Sin precedencia visual ni formato (`0.30000000000000004`) | Motor con precedencia y formato numérico |
| Sin teclado, historial, tema ni adaptación a móviles | Todo incorporado |
| Textos e idioma en inglés en una interfaz para español | Interfaz completa en español (`lang="es"`) |
| Se declaraba la fuente Roboto sin cargarla | Pila de fuentes del sistema, sin pedidos de red |
| `Index.html` con mayúscula (falla en hosting Linux) | Archivo renombrado a `index.html` |
| `onclick` en el HTML y `<input disabled>` sin etiquetas | Delegación de eventos y botones accesibles |
| Errores de consola y elementos sin nombre accesible | Corregido y verificado en navegador |

## Compatibilidad

Chrome/Edge 112+, Firefox 115+ y Safari 16.2+. `backdrop-filter` es un detalle visual: si el navegador no lo soporta, la interfaz sigue siendo legible.

## Capturas

- [Escritorio oscuro](tests/capturas/escritorio-oscuro.png)
- [Escritorio claro](tests/capturas/escritorio-claro.png)
- [Móvil oscuro](tests/capturas/movil-oscuro.png)
- [Móvil claro](tests/capturas/movil-claro.png)
- [Pantalla chica (320 px)](tests/capturas/movil-320.png)
- [Expresión con vista previa](tests/capturas/estado-expresion-dark.png)
- [Resultado](tests/capturas/estado-resultado-dark.png)
- [Error](tests/capturas/estado-error-dark.png)
- [Historial](tests/capturas/estado-historial-dark.png)
