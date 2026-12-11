# IoT Sensor Control

Actividad 5.2 de Implementación de Soluciones IoT, Tecnológico Nacional de México, Campus Pachuca.

Alumno Diego Yorel Castelán Silva · Docente M.C. Víctor Manuel Pinedo Fernández.

La aplicación interpreta la orientación del teléfono y registra intenciones de control del Mini RC Forklift HJ2025-1D. El modo local es el predeterminado. El modo remoto independiente registra órdenes bajo sesión de comprador, catálogo, despacho seguro y WSS.

## Integración final con CONTROL 5.4

GitHub Pages aloja la revisión funcional [`bc89233`](https://github.com/yori7v7/practica-5-2-sensores-iot/commit/bc89233), que integra el visor Three.js compartido. En 5.2 puedes calibrar el teléfono, usar el simulador y consultar el registro lógico autorizado. DEMO_ORIGINAL se ejecuta aquí en simulación. [Abrir IoT Sensor Control por HTTPS](https://yori7v7.github.io/practica-5-2-sensores-iot/)

Para la unidad física RC-IOT-001, el comprador usa **CONTROL → Giroscopio** con el operador presente y habilitación manual. Las ocho direcciones, los giros auxiliares y los botones táctiles operan con el turno común. El giro antihorario activa LUCES y el horario CLAXON. El usuario validó la modalidad física en POCO F3 y confirmó la versión final de CONTROL `d3af3a1` con backend `aac24df`. MONITOREO observa el mismo gemelo. [CONTROL universal](https://yori7v7.github.io/control-iot-u4/) · [Uso y trece comandos](https://github.com/yori7v7/control-iot-u4#catálogo-físico)

En CONTROL, DEMO_ORIGINAL aplica un único pulso Q6 de 300 ms. Los tres ciclos de 15 s del gemelo representan una pose estimada. La parada mecánica de DEMO_ORIGINAL ante pérdida del enlace sigue sin confirmarse. Los perfiles de sacudida son antecedentes experimentales de la práctica independiente.

## Iniciar en Windows

Con Node.js 22 o posterior, ejecuta en PowerShell desde el directorio del proyecto.

```powershell
npm.cmd ci
npm.cmd start
```

Abre [IoT Sensor Control en loopback](http://127.0.0.1:4173/practica-5-2-sensores-iot/). El servidor escucha en `127.0.0.1`. Las rutas de la aplicación son relativas y la ruta local reproduce el prefijo previsto de GitHub Pages. Bootstrap 5.3.9 y su licencia se sirven desde el proyecto. El simulador funciona sin servicios externos.

Para revisar el panel, abre el laboratorio REST/WSS local. Usa `comprador@example.test` y cualquier texto ficticio como contraseña. Los indicadores identifican los dobles de laboratorio. Puedes calibrar el simulador y habilitar el transporte ficticio desde el panel. [Abrir el laboratorio](http://127.0.0.1:4173/practica-5-2-sensores-iot/?laboratorio=1) · [Pruebas y preflight](docs/integracion-5.2.md)

## Usar el control

1. Abre **Simulador de escritorio** y pulsa **Activar simulación**. Para usar los sensores del dispositivo, se requiere un contexto seguro admitido por el navegador y pantalla vertical.
2. Pulsa **Calibrar** con el teléfono vertical en una postura cómoda y estable. Con el simulador, ajusta los valores antes de calibrar o usa **Centrar valores** para recuperar el neutral ya fijado.
3. En neutral, sostén el botón de habilitación, `Espacio` o `Enter` en ese botón, o la tecla `H`. Puedes arrastrar los deslizadores con el ratón mientras mantienes `H`. Para combinar habilitación con la cruceta por teclado, mantén `H` y usa `Enter` o `Espacio` en el botón correspondiente.
4. Aleja de ti el borde superior para avanzar o acércalo para retroceder. Una inclinación hacia un lado gira en esa dirección. Combina ambas para una diagonal. Con la pantalla frente a ti, mantén un giro de volante cerca de 90° durante 250 ms. El giro antihorario activa LUCES y el horario activa CLAXON.
5. Vuelve a neutral antes de repetir una función. **Gesto detectado** muestra `DETENER` en neutral. **Último comando registrado** conserva la última transición admitida en el navegador. Suelta la habilitación para desarmar o pulsa **DETENER** o `Esc`.

El arranque de sensores puede cancelarse. La aplicación espera hasta 12 s por el permiso de orientación y 2.2 s desde que instala el listener para recibir la primera muestra válida. Puedes cambiar directamente al simulador. El permiso de aceleración se maneja por separado y DETENER sigue disponible.

**Fijar vertical** pide pantalla completa e intenta bloquear `portrait-primary` cuando el navegador lo permite. Si el navegador no confirma el bloqueo, desactiva la rotación automática del teléfono. Si la pantalla pasa a horizontal, la habilitación sensorial se suspende. Al volver, espera lecturas recientes y 250 ms en el neutral calibrado antes de aceptar una nueva habilitación manual. Conserva la calibración cuando la misma referencia sigue siendo válida y solicita otra si cambia el marco de orientación. El simulador sigue disponible en horizontal.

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
| 32 | VELOCIDAD | Exclusivamente el botón local |
| 64 | DEMO_ORIGINAL | Exclusivamente el botón local |
| 128 | CLAXON | Giro tipo volante horario, sacudida descendente en un perfil experimental o botón táctil |

La cruceta también permite sostener cualquiera de las ocho direcciones. Una diagonal se registra una sola vez con su código. Si coinciden dos familias de entrada, DETENER desarma el control. Luces, velocidad y claxon son transiciones discretas con neutral entre acciones.

## Modalidad del claxon

El selector está en **Cómo usar el control**. **Orientación directa** es la opción inicial. **Estándar** conserva los parámetros académicos de acelerometría. **Alta** y **Muy alta** ajustan el detector de sacudidas. Los tres perfiles de acelerometría siguen siendo experimentales y las pruebas físicas todavía no han dado un reconocimiento satisfactorio. Cambiar de modalidad descarta el gesto pendiente y desarma el control. Si hay una orden activa, registra DETENER. Vuelve a neutral y habilita de nuevo.

| Perfil | Impulso / frenado (m/s²) | Desviación máxima | Lateral máxima (m/s²) | Reposo previo | Retorno quieto después del frenado |
| --- | ---: | ---: | ---: | ---: | --- |
| Estándar | 5 / 3 | 12° | 3.5 | 150 ms, hasta 1.5 m/s² | Al confirmar el frenado |
| Alta | 2.5 / 1.5 | 20° | 5 | 150 ms, hasta 1.5 m/s² | Una muestra de hasta 1 m/s² |
| Muy alta | 1.5 / 0.8 | 10° | 2.5 | 250 ms, hasta 0.55 m/s² | Una muestra de hasta 0.55 m/s² |

Para probar un perfil de sacudida, espera **Detector listo**. Con el teléfono erguido, impúlsalo de arriba hacia abajo y deja que frene al terminar el descenso. Estándar exige dos muestras al umbral en cada fase. Alta y Muy alta exigen un pico al umbral y otra muestra que alcance el 75 %, con al menos 16 ms entre las muestras de corroboración. El frenado se confirma dentro de 100–300 ms. Los perfiles adaptativos exigen una muestra posterior de reposo dentro de esa misma ventana. Se conservan el bloqueo de 800 ms y el pulso de 500 ms.

### Claxon por giro

1. Pulsa **Fijar vertical**, activa los sensores y calibra. Mantén la habilitación desde neutral.
2. Con la pantalla frente a ti, gira a la derecha como un volante hasta aproximadamente **90°**. El reconocimiento usa la tolerancia original y requiere **250 ms** de estabilidad. Basta con el sensor de orientación.
3. La consola registra una sola secuencia **CLAXON → DETENER** con un pulso de **500 ms**, aunque mantengas el giro. Vuelve a neutral antes de repetir. El botón táctil de claxon también está disponible.

En **Cómo usar el control → Diagnóstico de gestos → Copiar resumen del intento**, el JSON distingue el perfil y el ángulo actuales del último intento de sacudida. Los perfiles experimentales conservan extremos, cadencia, motivo y hasta seis muestras en el resumen. **Copiar última traza guardada** exporta el registro extendido de sacudidas. Si el navegador restringe el portapapeles, la aplicación selecciona el texto para copiarlo manualmente.

## Arquitectura

- `js/sensor-manager.js` administra permisos, listeners, tiempos monotónicos y caducidad. Reporta aceleración lineal o, si recibe ese dato, la lectura con gravedad identificada. Conserva los valores nulos por eje y separa la velocidad angular de la lectura de ángulos.
- `js/rotation.js` convierte los ángulos del navegador a cuaterniones. Conserva la separación entre rumbo e inclinación para los ocho sectores y mide el giro auxiliar alrededor de la normal a la pantalla calibrada. `js/orientation-engine.js` mantiene el umbral radial de 10° de entrada y 7° de salida. Los sectores de 45° retienen la dirección hasta 6° más allá de su borde. El giro de volante reserva una transición desde 50°, entra a los 70° y se mantiene hasta bajar de 55°. Se conservan los 250 ms de estabilidad. El rumbo mundial sigue visible como telemetría.
- `js/command-controller.js` arbitra candidatos y aplica temporización mediante un adaptador local, sin DOM. Los estados visibles son Desarmado, Armado, Simulando y Error. Una pérdida de orientación válida, giro de pantalla, cambio de fuente o pérdida de foco desarma. El rearme es manual.
- `js/shake-engine.js` proyecta la aceleración en la vertical del mundo con la orientación original del teléfono, sin usar el ángulo relativo de la calibración del mando. Cuando falta la aceleración lineal, valida una referencia de gravedad en reposo antes de compensar la lectura. Con muestras incompatibles o atrasadas suspende el detector.
- `js/shake-sync.js` sincroniza solo las muestras del detector de sacudidas. Procesa por marca de tiempo, usa orientación exacta o previa fresca y puede esperar hasta 36 ms si falta el emparejamiento. Interpola entre dos orientaciones que encierran la muestra si están separadas como máximo 60 ms. Los límites de 120 ms de antigüedad y 100 ms de hueco de aceleración se conservan.
- `js/app.js` y `js/ui.js` enlazan la captura, la interfaz y la consola. El dibujo del teléfono se centra en neutral y usa amortiguación y límites propios. Los botones del simulador pasan estímulos sintéticos al mismo detector. **Diagnóstico de gestos** conserva extremos, intervalos y el resultado del último intento. Los datos se consultan localmente.
- `js/lab-session.js`, `js/remote-control.js` y `js/connection-panel.js` conectan las transiciones del controlador con REST y observación WSS. La CSP de integración permite únicamente HTTPS y WSS al host previsto de AWS. El laboratorio usa dobles en memoria.

Los perfiles de sacudida suspenden inclinaciones y giros durante el reconocimiento. El descenso confirmado activa CLAXON y el frenado se consume en el mismo gesto. Al terminar se exige neutral estable antes de admitir otro movimiento.

## Pruebas

```powershell
npm.cmd test
npm.cmd run test:browser
```

Playwright puede usar Chrome en su ubicación habitual de Windows. Si no hay un navegador disponible, instala el Chromium de Playwright con `npx.cmd playwright install chromium`. El servidor de prueba arranca automáticamente si el puerto está libre.

La rama de integración aprobó 75 de 75 pruebas de Node y 47 de 47 de Playwright en Chrome. Se conservaron las 111 pruebas de la revisión sensorial. [Pruebas sensoriales](docs/pruebas-locales-5.2.md) · [Pruebas de transporte](docs/integracion-5.2.md)

## Evidencia histórica de la práctica 5.2

El usuario confirmó desde un Xiaomi POCO F3 el funcionamiento de la publicación HTTPS `c8844e8`, incluida la autenticación del comprador, la conexión con AWS, el diagnóstico RDS, el envío por REST y la recepción por WSS. Las órdenes también aparecieron en el monitoreo de CONTROL desde la computadora. El hardware permaneció desconectado. La evidencia corresponde a aceptación y observación lógica.

Los perfiles experimentales de sacudidas no consiguieron reconocimiento físico satisfactorio. El usuario reportó dificultades para accionar los botones táctiles mientras sostenía la habilitación. DEMO_ORIGINAL permanece exclusivamente local. La observación independiente mediante Postman quedó sin confirmar.

[Registro de integración](docs/integracion-5.2.md) · [Procedimiento opcional con Postman](docs/preflight-manual-5.2.md)
