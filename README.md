# IoT Sensor Control

Actividad 5.2 de Implementación de Soluciones IoT, Tecnológico Nacional de México, Campus Pachuca.

Alumno Diego Yorel Castelán Silva · Docente M.C. Víctor Manuel Pinedo Fernández.

La aplicación interpreta la orientación del teléfono y registra intenciones de control del Mini RC Forklift HJ2025-1D. Esta versión opera exclusivamente en modo local.

## Publicación de prueba sensorial

[Abrir IoT Sensor Control por HTTPS](https://yori7v7.github.io/practica-5-2-sensores-iot/). GitHub Pages publica la raíz de `main`. El usuario aprobó las ocho direcciones, DETENER, LUCES, VELOCIDAD y el bloqueo vertical en un Xiaomi POCO F3. La aplicación conserva la política `connect-src 'none'`. [Revisión estable `8956d71`](https://github.com/yori7v7/practica-5-2-sensores-iot/commit/8956d71ccde1a6d2b99aaed79eb364a8914f7511)

La publicación permite solicitar permisos desde **Activar sensores**. El nuevo gesto ascendente de CLAXON y su regreso a neutral quedan pendientes de comprobación física. El simulador registra comandos solo en el navegador y la integración REST/WSS se reserva para una fase posterior.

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
4. Aleja de ti el borde superior para avanzar o acércalo para retroceder. Una inclinación hacia un lado gira en esa dirección. Combina ambas para una diagonal. Para los giros auxiliares, mantén la pantalla frente a ti y gira el teléfono como un volante hasta casi colocarlo de lado (aproximadamente 90°). El giro antihorario activa luces y el horario activa velocidad. Para el claxon, espera **Detector listo** y, con el teléfono erguido, impúlsalo brevemente de abajo hacia arriba y deja que frene al terminar el ascenso.
5. Vuelve a neutral antes de repetir una función. **Gesto detectado** muestra `DETENER` en neutral. **Último comando registrado** conserva la última transición admitida en el navegador. Suelta la habilitación para desarmar o pulsa **DETENER** o `Esc`.

El arranque de sensores puede cancelarse. La aplicación espera hasta 12 s por el permiso de orientación y 2.2 s desde que instala el listener para recibir la primera muestra válida. Puedes cambiar directamente al simulador. El permiso de aceleración se maneja por separado y DETENER sigue disponible.

**Fijar vertical** pide pantalla completa e intenta bloquear `portrait-primary` cuando el navegador lo permite. Si el navegador no confirma el bloqueo, desactiva la rotación automática del teléfono. Si la pantalla pasa a horizontal, el control físico se desarma y pausa. Al volver, espera lecturas recientes y 250 ms en el neutral calibrado antes de aceptar una nueva habilitación manual. Conserva la calibración cuando la misma referencia sigue siendo válida y solicita otra si cambia el marco de orientación. El simulador sigue disponible en horizontal.

## Mapeo local

| Código | Comando | Entrada |
| ---: | --- | --- |
| 0 | DETENER | Neutral tras un comando, botón rojo, Esc, liberación de la habilitación o interrupciones de seguridad |
| 1 | AVANZAR | Inclinar el borde superior hacia delante |
| 2 | RETROCEDER | Inclinar el borde superior hacia atrás |
| 4 | IZQUIERDA | Inclinación lateral izquierda |
| 5 | AVANZAR_IZQUIERDA | Delante e izquierda. Requiere 1 y 4. |
| 6 | RETROCEDER_IZQUIERDA | Atrás e izquierda. Requiere 2 y 4. |
| 8 | DERECHA | Inclinación lateral derecha |
| 9 | AVANZAR_DERECHA | Delante y derecha. Requiere 1 y 8. |
| 10 | RETROCEDER_DERECHA | Atrás y derecha. Requiere 2 y 8. |
| 16 | LUCES | Giro tipo volante antihorario o botón |
| 32 | VELOCIDAD | Giro tipo volante horario o botón |
| 64 | DEMO_ORIGINAL | Exclusivamente el botón local |
| 128 | CLAXON | Sacudida ascendente con frenado o botón |

La cruceta también permite sostener cualquiera de las ocho direcciones. Una diagonal se registra una sola vez con su código. Si coinciden dos familias de entrada, DETENER desarma el control. Luces, velocidad y claxon son transiciones discretas con neutral entre acciones.

## Arquitectura

- `js/sensor-manager.js` administra permisos, listeners, tiempos monotónicos y caducidad. Reporta aceleración lineal o, si recibe ese dato, la lectura con gravedad identificada. Conserva los valores nulos por eje y separa la velocidad angular de la lectura de ángulos.
- `js/rotation.js` convierte los ángulos del navegador a cuaterniones. Conserva la separación entre rumbo e inclinación para los ocho sectores y mide el giro auxiliar alrededor de la normal a la pantalla calibrada. `js/orientation-engine.js` mantiene el umbral radial de 10° de entrada y 7° de salida. Los sectores de 45° retienen la dirección hasta 6° más allá de su borde. El giro de volante reserva una transición desde 50°, entra a los 70° y se mantiene hasta bajar de 55°. Se conservan los 250 ms de estabilidad. El rumbo mundial sigue visible como telemetría.
- `js/command-controller.js` arbitra candidatos y aplica temporización mediante un adaptador local, sin DOM. Los estados visibles son Desarmado, Armado, Simulando y Error. Una pérdida de orientación válida, giro de pantalla, cambio de fuente o pérdida de foco desarma. El rearme es manual.
- `js/shake-engine.js` proyecta la aceleración en la vertical del mundo con la orientación original del teléfono, sin usar el ángulo relativo de la calibración del mando. Cuando falta la aceleración lineal, valida una referencia de gravedad en reposo antes de compensar la lectura. Con muestras incompatibles o atrasadas suspende el detector.
- `js/app.js` y `js/ui.js` enlazan la captura, la interfaz y la consola. Para proyectar la aceleración, cada muestra se empareja con la orientación original más reciente cuya marca de tiempo le precede o coincide. El dibujo del teléfono se centra en neutral y usa amortiguación y límites propios. **Simular claxon ↑** y **Probar sacudida ↓ sin acción** envían perfiles sintéticos al mismo detector. **Diagnóstico de gestos**, dentro de la ayuda, muestra orientación relativa, aceleración vertical, intervalo entre muestras, candidato y último rechazo. Los datos se consultan localmente. La política `connect-src 'none'` bloquea Fetch y WebSocket.

El detector exige dos muestras del impulso inicial de al menos 5 m/s² y dos muestras consecutivas del frenado contrario de al menos 3 m/s² dentro de 100–300 ms. El frenado puede empezar antes de 100 ms y contar únicamente a partir de ese límite. Ambos sentidos suspenden las inclinaciones y giros durante el reconocimiento y se sujetan al bloqueo de 800 ms. Solo el impulso ascendente confirmado activa CLAXON, con un pulso local de 500 ms. Al terminar se exige neutral estable antes de admitir otro movimiento.

## Pruebas

```powershell
npm.cmd test
npm.cmd run test:browser
```

Playwright puede usar Chrome en su ubicación habitual de Windows. Si no hay un navegador disponible, instala el Chromium de Playwright con `npx.cmd playwright install chromium`. El servidor de prueba arranca automáticamente si el puerto está libre.

Esta revisión aprobó 47 pruebas de Node y 38 de Playwright en Chrome. Las validaciones humanas comunicadas y las regresiones sintéticas se conservan en [Pruebas locales](docs/pruebas-locales-5.2.md).

## Alcance siguiente

Queda pendiente comprobar el claxon ascendente y la secuencia sacudida, neutral y desplazamiento en el POCO F3. La autorización REST y la correlación WSS se reservan para un ensayo posterior. La ficha académica y los contratos de auditoría siguen en [Fase 1](auditoria-contratos-5.2.md) y [Guía de Swagger y Postman](docs/preflight-manual-5.2.md).
