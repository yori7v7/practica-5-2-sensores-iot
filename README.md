# IoT Sensor Control

Actividad 5.2 de Implementación de Soluciones IoT, Tecnológico Nacional de México, Campus Pachuca.

Alumno Diego Yorel Castelán Silva · Docente M.C. Víctor Manuel Pinedo Fernández.

La aplicación interpreta la orientación del teléfono y registra intenciones de control del Mini RC Forklift HJ2025-1D. Esta versión opera exclusivamente en modo local.

## Iniciar en Windows

Con Node.js 22 o posterior, ejecuta en PowerShell desde el directorio del proyecto.

```powershell
npm.cmd ci
npm.cmd start
```

Abre [IoT Sensor Control en loopback](http://127.0.0.1:4173/practica-5-2-sensores-iot/). El servidor escucha en `127.0.0.1`. Las rutas de la aplicación son relativas y la ruta local reproduce el prefijo previsto de GitHub Pages. Bootstrap 5.3.9 y su licencia se sirven desde el proyecto. El simulador funciona sin servicios externos.

## Usar el control

1. Abre **Simulador de escritorio** y pulsa **Activar simulación**. Para usar los sensores del dispositivo, se requiere un contexto seguro admitido por el navegador y pantalla vertical.
2. Pulsa **Calibrar** con una postura estable. Con el simulador, ajusta los valores antes de calibrar o usa **Centrar valores** para recuperar el neutral ya fijado.
3. En neutral, sostén el botón de habilitación, `Espacio` o `Enter` en ese botón, o la tecla `H`. Ajusta los deslizadores o usa la cruceta. Para combinar habilitación con un control mediante teclado, mantén `H` y usa `Enter` o `Espacio` en el botón correspondiente.
4. Vuelve a neutral antes de repetir una función. Suelta la habilitación para desarmar o pulsa **DETENER** o `Esc`. El registro muestra las transiciones admitidas en este navegador.

## Mapeo local

| Código | Comando | Entrada |
| ---: | --- | --- |
| 0 | DETENER | Neutral tras un comando, conflicto, botón, Esc o sacudida simulada hacia abajo |
| 1 | AVANZAR | Beta hacia delante |
| 2 | RETROCEDER | Beta hacia atrás |
| 4 | IZQUIERDA | Gamma a la izquierda |
| 5 | AVANZAR_IZQUIERDA | Beta hacia delante y gamma a la izquierda. Requiere 1 y 4. |
| 6 | RETROCEDER_IZQUIERDA | Beta hacia atrás y gamma a la izquierda. Requiere 2 y 4. |
| 8 | DERECHA | Gamma a la derecha |
| 9 | AVANZAR_DERECHA | Beta hacia delante y gamma a la derecha. Requiere 1 y 8. |
| 10 | RETROCEDER_DERECHA | Beta hacia atrás y gamma a la derecha. Requiere 2 y 8. |
| 16 | LUCES | Alpha relativo a la izquierda o botón |
| 32 | VELOCIDAD | Alpha relativo a la derecha o botón |
| 64 | DEMO_ORIGINAL | Botón, registro local de la intención |
| 128 | CLAXON | Sacudida simulada hacia arriba o botón |

La cruceta también permite sostener cualquiera de las ocho direcciones. Una diagonal se registra una sola vez con su código. Si coinciden dos familias de entrada, DETENER desarma el control. Luces, velocidad y claxon son transiciones discretas con neutral entre acciones. Los signos físicos son provisionales hasta la prueba en teléfono real.

## Arquitectura

- `js/sensor-manager.js` administra permisos, listeners, tiempos monotónicos y caducidad. Reporta aceleración lineal o, si recibe ese dato, la lectura con gravedad identificada. Conserva los valores nulos por eje y separa la velocidad angular de la lectura de ángulos.
- `js/orientation-engine.js` calcula el neutral estable, las diferencias relativas, el filtrado y la histéresis. Clasifica ocho direcciones y el giro. `js/config.js` centraliza códigos, dependencias y umbrales. Las entradas usan 10° de inclinación, 15° de giro y 250 ms de estabilidad, con salidas de histéresis en 7° y 12°.
- `js/command-controller.js` arbitra candidatos y aplica temporización mediante un adaptador local, sin DOM. Los estados visibles son Desarmado, Armado, Simulando y Error. Una pérdida de orientación válida, giro de pantalla, cambio de fuente o pérdida de foco desarma. El rearme es manual.
- `js/app.js` y `js/ui.js` enlazan la captura, la interfaz y la consola. `js/shake-engine.js` solo genera pulsos explícitos del simulador. `js/api-client.js` y `js/ws-client.js` exponen estados de la fase local. La política `connect-src 'none'` bloquea Fetch y WebSocket en el navegador.

## Pruebas

```powershell
npm.cmd test
npm.cmd run test:browser
```

Playwright puede usar Chrome en su ubicación habitual de Windows. Si no hay un navegador disponible, instala el Chromium de Playwright con `npx.cmd playwright install chromium`. El servidor de prueba arranca automáticamente si el puerto está libre.

La verificación de esta fase obtuvo **20/20 pruebas Node y 10/10 pruebas Playwright**. El detalle de casos y sus límites está en [Pruebas locales](docs/pruebas-locales-5.2.md).

## Alcance siguiente

Quedan pendientes la validación física de signos y frescura en un teléfono, la proyección de aceleración al eje vertical, la compensación de gravedad validada y la detección de impulso y frenado. La autorización REST, la correlación WSS y la publicación se reservan para un ensayo posterior. La ficha académica y los contratos de auditoría siguen en [Fase 1](auditoria-contratos-5.2.md) y [Guía de Swagger y Postman](docs/preflight-manual-5.2.md).
