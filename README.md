# IoT Sensor Control

Actividad 5.2 de Implementación de Soluciones IoT, Tecnológico Nacional de México, Campus Pachuca.

Alumno Diego Yorel Castelán Silva · Docente M.C. Víctor Manuel Pinedo Fernández.

La aplicación interpreta la orientación del teléfono y registra intenciones de control del Mini RC Forklift HJ2025-1D. Esta versión opera exclusivamente en modo local.

## Publicación de prueba sensorial

[Abrir IoT Sensor Control por HTTPS](https://yori7v7.github.io/practica-5-2-sensores-iot/). GitHub Pages publica la raíz de `main`. La [primera publicación, `efdcf20`](https://github.com/yori7v7/practica-5-2-sensores-iot/commit/efdcf2017e0d1d321d8dd0e3fa70d816616f4ff8), queda como referencia. La versión actual incorpora el ajuste de orientación y conserva la política `connect-src 'none'`.

La publicación permite solicitar permisos desde **Activar sensores**. El usuario confirmó la captura y el reconocimiento inicial en un Xiaomi POCO F3 con `efdcf20`. La corrección actual, las rotaciones y las sacudidas quedan pendientes de comprobación física. El simulador registra comandos solo en el navegador y la integración REST/WSS se reserva para una fase posterior.

## Iniciar en Windows

Con Node.js 22 o posterior, ejecuta en PowerShell desde el directorio del proyecto.

```powershell
npm.cmd ci
npm.cmd start
```

Abre [IoT Sensor Control en loopback](http://127.0.0.1:4173/practica-5-2-sensores-iot/). El servidor escucha en `127.0.0.1`. Las rutas de la aplicación son relativas y la ruta local reproduce el prefijo previsto de GitHub Pages. Bootstrap 5.3.9 y su licencia se sirven desde el proyecto. El simulador funciona sin servicios externos.

## Usar el control

1. Abre **Simulador de escritorio** y pulsa **Activar simulación**. Para usar los sensores del dispositivo, se requiere un contexto seguro admitido por el navegador y pantalla vertical.
2. Pulsa **Calibrar** con el teléfono vertical en una postura cómoda y estable. Con el simulador, ajusta los valores antes de calibrar o usa **Centrar valores** para recuperar el neutral ya fijado.
3. En neutral, sostén el botón de habilitación, `Espacio` o `Enter` en ese botón, o la tecla `H`. Puedes arrastrar los deslizadores con el ratón mientras mantienes `H`. Para combinar habilitación con la cruceta por teclado, mantén `H` y usa `Enter` o `Espacio` en el botón correspondiente.
4. Aleja de ti el borde superior para avanzar o acércalo para retroceder. Una inclinación hacia un lado gira en esa dirección. Combina ambas para una diagonal. Para luces o velocidad, rota el teléfono erguido a izquierda o derecha. Una sacudida breve con frenado hacia arriba activa el claxon y hacia abajo detiene.
5. Vuelve a neutral antes de repetir una función. Suelta la habilitación para desarmar o pulsa **DETENER** o `Esc`. El registro muestra las transiciones admitidas en este navegador.

El arranque de sensores puede cancelarse. La aplicación espera hasta 12 s por el permiso de orientación y 2.2 s desde que instala el listener para recibir la primera muestra válida. Puedes cambiar directamente al simulador. El permiso de aceleración se maneja por separado y DETENER sigue disponible.

## Mapeo local

| Código | Comando | Entrada |
| ---: | --- | --- |
| 0 | DETENER | Neutral tras un comando, conflicto, botón, Esc o sacudida reconocida hacia abajo |
| 1 | AVANZAR | Inclinar el borde superior hacia delante |
| 2 | RETROCEDER | Inclinar el borde superior hacia atrás |
| 4 | IZQUIERDA | Inclinación lateral izquierda |
| 5 | AVANZAR_IZQUIERDA | Delante e izquierda. Requiere 1 y 4. |
| 6 | RETROCEDER_IZQUIERDA | Atrás e izquierda. Requiere 2 y 4. |
| 8 | DERECHA | Inclinación lateral derecha |
| 9 | AVANZAR_DERECHA | Delante y derecha. Requiere 1 y 8. |
| 10 | RETROCEDER_DERECHA | Atrás y derecha. Requiere 2 y 8. |
| 16 | LUCES | Giro a la izquierda sobre la vertical mundial o botón |
| 32 | VELOCIDAD | Giro a la derecha sobre la vertical mundial o botón |
| 64 | DEMO_ORIGINAL | Botón, registro local de la intención |
| 128 | CLAXON | Sacudida reconocida hacia arriba o botón |

La cruceta también permite sostener cualquiera de las ocho direcciones. Una diagonal se registra una sola vez con su código. Si coinciden dos familias de entrada, DETENER desarma el control. Luces, velocidad y claxon son transiciones discretas con neutral entre acciones.

## Arquitectura

- `js/sensor-manager.js` administra permisos, listeners, tiempos monotónicos y caducidad. Reporta aceleración lineal o, si recibe ese dato, la lectura con gravedad identificada. Conserva los valores nulos por eje y separa la velocidad angular de la lectura de ángulos.
- `js/rotation.js` convierte los ángulos de orientación del navegador a cuaterniones, separa el giro sobre la vertical mundial de la inclinación y proyecta esta última en los ejes del neutral. `js/orientation-engine.js` promedia una postura estable, filtra las componentes relativas y aplica un umbral radial de 10° de entrada y 7° de salida. Los ocho sectores de 45° retienen la dirección hasta 6° más allá de su borde. Se conservan 15°/12° de giro y 250 ms de estabilidad.
- `js/command-controller.js` arbitra candidatos y aplica temporización mediante un adaptador local, sin DOM. Los estados visibles son Desarmado, Armado, Simulando y Error. Una pérdida de orientación válida, giro de pantalla, cambio de fuente o pérdida de foco desarma. El rearme es manual.
- `js/shake-engine.js` proyecta la aceleración en la vertical del mundo con la orientación original del teléfono, sin usar el ángulo relativo de la calibración del mando. Cuando falta la aceleración lineal, valida una referencia de gravedad en reposo antes de compensar la lectura. Con muestras incompatibles o atrasadas suspende el detector.
- `js/app.js` y `js/ui.js` enlazan la captura, la interfaz y la consola. La telemetría y el motor de sacudidas reciben los ángulos originales. El dibujo del teléfono se centra en neutral y usa amortiguación y límites propios. El simulador pasa la aceleración de los deslizadores y los perfiles de prueba al mismo detector. `js/api-client.js` y `js/ws-client.js` exponen estados de la fase local. La política `connect-src 'none'` bloquea Fetch y WebSocket en el navegador.

El detector busca un impulso inicial de al menos 5 m/s² y confirma su frenado contrario dentro de 100–300 ms. Aplica un bloqueo de 800 ms y exige reposo para iniciar otro candidato. Durante el reconocimiento se suspenden las inclinaciones y los giros. Tras el pulso local de 500 ms se requieren 250 ms en neutral para volver a admitirlos. Una sacudida descendente confirmada ejecuta DETENER inmediatamente y desarma.

## Pruebas

```powershell
npm.cmd test
npm.cmd run test:browser
```

Playwright puede usar Chrome en su ubicación habitual de Windows. Si no hay un navegador disponible, instala el Chromium de Playwright con `npx.cmd playwright install chromium`. El servidor de prueba arranca automáticamente si el puerto está libre.

Esta revisión aprobó 38 pruebas de Node y 29 de Playwright. El detalle de la primera prueba humana y las regresiones sintéticas se conserva en [Pruebas locales](docs/pruebas-locales-5.2.md).

## Alcance siguiente

Quedan pendientes la repetición de inclinaciones con el POCO F3, la validación individual de rotaciones y sacudidas y la comprobación en otros teléfonos. La autorización REST y la correlación WSS se reservan para un ensayo posterior. La ficha académica y los contratos de auditoría siguen en [Fase 1](auditoria-contratos-5.2.md) y [Guía de Swagger y Postman](docs/preflight-manual-5.2.md).
