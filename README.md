# IoT Sensor Control

Actividad 5.2 de Implementación de Soluciones IoT, Tecnológico Nacional de México, Campus Pachuca.

Alumno Diego Yorel Castelán Silva · Docente M.C. Víctor Manuel Pinedo Fernández.

La aplicación interpreta la orientación del teléfono y registra intenciones de control del Mini RC Forklift HJ2025-1D. Esta versión opera exclusivamente en modo local.

## Publicación de prueba sensorial

[Abrir IoT Sensor Control por HTTPS](https://yori7v7.github.io/practica-5-2-sensores-iot/). GitHub Pages publica la raíz de `main`. La aplicación corresponde a la [referencia estable `b560cea`](https://github.com/yori7v7/practica-5-2-sensores-iot/commit/b560ceaf4254e52f00f44d2ce2cbf615030cdc8d) y conserva la política `connect-src 'none'`.

La publicación permite solicitar permisos desde **Activar sensores** y probar la lectura, la calibración y los gestos en un teléfono real. La validación humana en Android e iOS está pendiente. El simulador registra comandos solo en el navegador y la integración REST/WSS se reserva para una fase posterior.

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
3. En neutral, sostén el botón de habilitación, `Espacio` o `Enter` en ese botón, o la tecla `H`. Puedes arrastrar los deslizadores con el ratón mientras mantienes `H`. Para combinar habilitación con la cruceta por teclado, mantén `H` y usa `Enter` o `Espacio` en el botón correspondiente.
4. Vuelve a neutral antes de repetir una función. Suelta la habilitación para desarmar o pulsa **DETENER** o `Esc`. El registro muestra las transiciones admitidas en este navegador.

El arranque de sensores puede cancelarse. La aplicación espera hasta 12 s por el permiso de orientación y 2.2 s desde que instala el listener para recibir la primera muestra válida. Puedes cambiar directamente al simulador. El permiso de aceleración se maneja por separado y DETENER sigue disponible.

## Mapeo local

| Código | Comando | Entrada |
| ---: | --- | --- |
| 0 | DETENER | Neutral tras un comando, conflicto, botón, Esc o sacudida reconocida hacia abajo |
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
| 128 | CLAXON | Sacudida reconocida hacia arriba o botón |

La cruceta también permite sostener cualquiera de las ocho direcciones. Una diagonal se registra una sola vez con su código. Si coinciden dos familias de entrada, DETENER desarma el control. Luces, velocidad y claxon son transiciones discretas con neutral entre acciones. Los signos físicos son provisionales hasta la prueba en teléfono real.

## Arquitectura

- `js/sensor-manager.js` administra permisos, listeners, tiempos monotónicos y caducidad. Reporta aceleración lineal o, si recibe ese dato, la lectura con gravedad identificada. Conserva los valores nulos por eje y separa la velocidad angular de la lectura de ángulos.
- `js/orientation-engine.js` calcula el neutral estable, las diferencias relativas, el filtrado y la histéresis. Clasifica ocho direcciones y el giro. `js/config.js` centraliza códigos, dependencias y umbrales. Las entradas usan 10° de inclinación, 15° de giro y 250 ms de estabilidad, con salidas de histéresis en 7° y 12°.
- `js/command-controller.js` arbitra candidatos y aplica temporización mediante un adaptador local, sin DOM. Los estados visibles son Desarmado, Armado, Simulando y Error. Una pérdida de orientación válida, giro de pantalla, cambio de fuente o pérdida de foco desarma. El rearme es manual.
- `js/shake-engine.js` proyecta la aceleración en la vertical del mundo con la orientación original del teléfono, sin usar el ángulo relativo de la calibración del mando. Cuando falta la aceleración lineal, valida una referencia de gravedad en reposo antes de compensar la lectura. Con muestras incompatibles o atrasadas suspende el detector.
- `js/app.js` y `js/ui.js` enlazan la captura, la interfaz y la consola. El simulador pasa tanto los deslizadores de aceleración como los perfiles de prueba al mismo detector. `js/api-client.js` y `js/ws-client.js` exponen estados de la fase local. La política `connect-src 'none'` bloquea Fetch y WebSocket en el navegador.

El detector busca un impulso inicial de al menos 5 m/s² y confirma su frenado contrario dentro de 100–300 ms. Aplica un bloqueo de 800 ms y exige reposo para iniciar otro candidato. Durante el reconocimiento se suspenden las inclinaciones y los giros. Tras el pulso local de 500 ms se requieren 250 ms en neutral para volver a admitirlos. Una sacudida descendente confirmada ejecuta DETENER inmediatamente y desarma.

## Pruebas

```powershell
npm.cmd test
npm.cmd run test:browser
```

Playwright puede usar Chrome en su ubicación habitual de Windows. Si no hay un navegador disponible, instala el Chromium de Playwright con `npx.cmd playwright install chromium`. El servidor de prueba arranca automáticamente si el puerto está libre.

La verificación de la Fase 3 obtuvo **31/31 pruebas Node y 21/21 pruebas Playwright**. Consulta los resultados y sus límites en [Pruebas locales](docs/pruebas-locales-5.2.md).

## Alcance siguiente

Quedan pendientes la prueba física de signos, cadencia, permisos y falsos positivos con Android e iOS, y la reproducción del fallo de H en la laptop del usuario si reaparece. La autorización REST y la correlación WSS se reservan para un ensayo posterior. La ficha académica y los contratos de auditoría siguen en [Fase 1](auditoria-contratos-5.2.md) y [Guía de Swagger y Postman](docs/preflight-manual-5.2.md).
