# IoT Sensor Control

Actividad 5.2 de Implementación de Soluciones IoT, Tecnológico Nacional de México, Campus Pachuca.

Alumno Diego Yorel Castelán Silva · Docente M.C. Víctor Manuel Pinedo Fernández.

La aplicación interpreta la orientación del teléfono y registra intenciones de control del Mini RC Forklift HJ2025-1D. Esta versión opera exclusivamente en modo local.

## Publicación de prueba sensorial

GitHub Pages publica la raíz de `main`. El modo predeterminado activa el claxon al invertir el teléfono. La aplicación conserva la política `connect-src 'none'`. [Abrir IoT Sensor Control por HTTPS](https://yori7v7.github.io/practica-5-2-sensores-iot/) · [Revisión de respaldo `85946a4`](https://github.com/yori7v7/practica-5-2-sensores-iot/commit/85946a430c77bd0ef7c703128a8918a58d3ef9b1)

La publicación permite solicitar permisos desde **Activar sensores**. El gesto directo de claxon queda pendiente de comprobación física. El simulador registra comandos en el navegador.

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
4. Aleja de ti el borde superior para avanzar o acércalo para retroceder. Una inclinación hacia un lado gira en esa dirección. Combina ambas para una diagonal. Con la pantalla frente a ti, mantén un giro de volante cerca de 90° para luces en sentido antihorario o velocidad en sentido horario. Para el claxon, sigue girando de forma continua hasta dejar la cámara frontal abajo y mantén la postura.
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
| 128 | CLAXON | Inversión en Orientación directa, sacudida descendente en Estándar, Alta y Muy alta, o botón táctil |

La cruceta también permite sostener cualquiera de las ocho direcciones. Una diagonal se registra una sola vez con su código. Si coinciden dos familias de entrada, DETENER desarma el control. Luces, velocidad y claxon son transiciones discretas con neutral entre acciones.

## Modalidad del claxon

El selector está en **Cómo usar el control**. **Orientación directa** es la opción inicial. **Estándar** conserva los parámetros académicos de acelerometría. **Alta** y **Muy alta** ajustan el detector de sacudidas. Cambiar de modalidad descarta el gesto pendiente y desarma el control. Si hay una orden activa, registra DETENER. Vuelve a neutral y habilita de nuevo.

| Perfil | Impulso / frenado (m/s²) | Desviación máxima | Lateral máxima (m/s²) | Reposo previo | Retorno quieto después del frenado |
| --- | ---: | ---: | ---: | ---: | --- |
| Estándar | 5 / 3 | 12° | 3.5 | 150 ms, hasta 1.5 m/s² | Al confirmar el frenado |
| Alta | 2.5 / 1.5 | 20° | 5 | 150 ms, hasta 1.5 m/s² | Una muestra de hasta 1 m/s² |
| Muy alta | 1.5 / 0.8 | 10° | 2.5 | 250 ms, hasta 0.55 m/s² | Una muestra de hasta 0.55 m/s² |

Para probar un perfil de sacudida, espera **Detector listo**. Con el teléfono erguido, impúlsalo de arriba hacia abajo y deja que frene al terminar el descenso. Estándar exige dos muestras al umbral en cada fase. Alta y Muy alta exigen un pico al umbral y otra muestra que alcance el 75 %, con al menos 16 ms entre las muestras de corroboración. El frenado se confirma dentro de 100–300 ms. Los perfiles adaptativos exigen una muestra posterior de reposo dentro de esa misma ventana. Se conservan el bloqueo de 800 ms y el pulso de 500 ms.

### Claxon por orientación directa

1. Pulsa **Fijar vertical**, activa los sensores y calibra. Sostén la habilitación en neutral con **Orientación directa** seleccionada.
2. Con la pantalla frente a ti, gira el teléfono como un volante hasta dejar **la cámara frontal abajo**, en cualquier sentido. Mantén una inversión entre **150° y 180° durante 250 ms**. Basta con sostener la postura. Una pausa deliberada cerca de 90° puede activar luces o velocidad.
3. **Gesto detectado** muestra **CLAXON** durante el pulso local de **500 ms**. En la consola aparece **CLAXON → DETENER** una sola vez. Recupera las demás funciones tras volver a neutral y sostenerlo **250 ms**.
4. En el simulador, usa el deslizador **Lateral y volante** hasta ±180°. El botón táctil de claxon sigue disponible.

Junto a la habilitación puedes revisar el ángulo, el tiempo acumulado y las condiciones pendientes. En **Cómo usar el control → Diagnóstico de gestos → Copiar resumen del intento**, el JSON separa el estado actual (`current`), el intento en curso (`activeAttempt`) y el historial del último intento cerrado (`lastAttempt`). El resumen del gesto directo guarda su lectura angular y su resultado. Los perfiles de sacudida conservan extremos, cadencia, motivo, hasta seis muestras en el resumen y el registro extendido en **Copiar última traza guardada**. Si el navegador restringe el portapapeles, la aplicación selecciona el texto para copiarlo manualmente.

## Arquitectura

- `js/sensor-manager.js` administra permisos, listeners, tiempos monotónicos y caducidad. Reporta aceleración lineal o, si recibe ese dato, la lectura con gravedad identificada. Conserva los valores nulos por eje y separa la velocidad angular de la lectura de ángulos.
- `js/rotation.js` convierte los ángulos del navegador a cuaterniones. Conserva la separación entre rumbo e inclinación para los ocho sectores y mide el giro auxiliar alrededor de la normal a la pantalla calibrada. `js/orientation-engine.js` mantiene el umbral radial de 10° de entrada y 7° de salida. Los sectores de 45° retienen la dirección hasta 6° más allá de su borde. El giro de volante reserva una transición desde 50°, entra a los 70° y se mantiene hasta bajar de 55°. Se conservan los 250 ms de estabilidad. El rumbo mundial sigue visible como telemetría.
- `js/orientation-horn.js` usa la medición angular de la pantalla calibrada para reconocer y retener la inversión antes del arbitraje de volante. La muestra de orientación debe seguir vigente. El acelerómetro y la cola de sincronización pertenecen a las modalidades de sacudida.
- `js/command-controller.js` arbitra candidatos y aplica temporización mediante un adaptador local, sin DOM. Los estados visibles son Desarmado, Armado, Simulando y Error. Una pérdida de orientación válida, giro de pantalla, cambio de fuente o pérdida de foco desarma. El rearme es manual.
- `js/shake-engine.js` proyecta la aceleración en la vertical del mundo con la orientación original del teléfono, sin usar el ángulo relativo de la calibración del mando. Cuando falta la aceleración lineal, valida una referencia de gravedad en reposo antes de compensar la lectura. Con muestras incompatibles o atrasadas suspende el detector.
- `js/shake-sync.js` sincroniza solo las muestras del detector de sacudidas. Procesa por marca de tiempo, usa orientación exacta o previa fresca y puede esperar hasta 36 ms si falta el emparejamiento. Interpola entre dos orientaciones que encierran la muestra si están separadas como máximo 60 ms. Los límites de 120 ms de antigüedad y 100 ms de hueco de aceleración se conservan.
- `js/app.js` y `js/ui.js` enlazan la captura, la interfaz y la consola. El dibujo del teléfono se centra en neutral y usa amortiguación y límites propios. Los botones del simulador pasan estímulos sintéticos al mismo detector. **Diagnóstico de gestos** conserva extremos, intervalos y el resultado del último intento. Los datos se consultan localmente. La política `connect-src 'none'` bloquea Fetch y WebSocket.

Los perfiles de sacudida suspenden inclinaciones y giros durante el reconocimiento. El descenso confirmado activa CLAXON y el frenado se consume en el mismo gesto. Al terminar se exige neutral estable antes de admitir otro movimiento.

## Pruebas

```powershell
npm.cmd test
npm.cmd run test:browser
```

Playwright puede usar Chrome en su ubicación habitual de Windows. Si no hay un navegador disponible, instala el Chromium de Playwright con `npx.cmd playwright install chromium`. El servidor de prueba arranca automáticamente si el puerto está libre.

Esta revisión aprobó 70 de 70 pruebas de Node y 50 de 50 de Playwright en Chrome. Las validaciones humanas comunicadas y las regresiones sintéticas se conservan en [Pruebas locales](docs/pruebas-locales-5.2.md).

## Alcance siguiente

Queda pendiente comprobar en el POCO F3 el claxon directo por ambos lados, el paso por 90° y el retorno a neutral. La validación física de los perfiles de sacudida sigue pendiente. La ficha académica y los contratos de auditoría se conservan en [Fase 1](auditoria-contratos-5.2.md) y [Guía de Swagger y Postman](docs/preflight-manual-5.2.md).
