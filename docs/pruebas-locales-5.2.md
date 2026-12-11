# Verificación local de la Actividad 5.2

> Evidencia de la práctica independiente. Los perfiles de sacudida y sus limitaciones corresponden a iteraciones previas. La modalidad Giroscopio de CONTROL universal se validó físicamente con POCO F3. [Cierre 5.4](../README.md#integración-final-con-control-54)

Esta bitácora conserva los resultados históricos de cada revisión. El cierre de la integración se registra al final.

## Fase 2

**2 de diciembre de 2026** · Windows · Node 24.22.0 · npm 11.19.1 · Playwright 1.65.2 · Chrome 158.0.8127.107 · commit `28d2dae`.

| Suite | Esperado | Observado |
| --- | --- | --- |
| Node, motor de orientación | Neutral, ocho direcciones, umbrales, histéresis, filtro, ventana de calibración, cruce de alpha, conflictos y descarte de muestras | 7 de 7 |
| Node, controlador y simulación | Estabilidad de 250 ms, admisión local mantenida, STOP, transiciones únicas, rearme manual, auxiliares, dependencias de diagonales y pulsos explícitos | 8 de 8 |
| Node, sensores | Permisos solicitados desde la activación, rechazo, APIs ausentes, fin de listeners, timestamps, caducidad y representación de datos | 5 de 5 |
| Playwright | Escritorio, móvil, teclado, puntero, dos toques, calibración, caducidad, conflictos, pérdida de visibilidad, giro de pantalla y bloqueo de red | 10 de 10 |

Se revisaron capturas de Chrome en escritorio a 1440 px, móvil a 390 px y simulación activa. La prueba de ancho pasó a 320 y 390 px sin desbordamiento horizontal, con DETENER visible en el viewport móvil de 844 px y con un objetivo de al menos 44 × 44 px. La prueba táctil de Chrome usó dos puntos simultáneos para sostener habilitación y una diagonal. La consola registró únicamente la diagonal y DETENER.

El flujo de red comprobó que DEMO_ORIGINAL se registra solo en memoria, que los únicos recursos solicitados por la página son GET del sitio local y que tanto Fetch como WebSocket quedan bloqueados por CSP. Las sondas usaron URLs ficticias de loopback. Los indicadores conservaron API bloqueada, WSS sin conexión, RDS sin verificar y HTTP sin solicitud.

Los eventos de orientación y aceleración fueron sintéticos en las pruebas del navegador. Se verificó la recepción de una lectura con gravedad y el desarme al caducar las muestras. Los permisos reales, los signos por dispositivo, el comportamiento con las señales inerciales físicas y la compatibilidad en navegadores iOS/Android quedan pendientes. La detección de sacudida real y la integración de producción quedan para intervenciones posteriores.

## Fase 3

**3 de diciembre de 2026** · Windows · Node 24.22.0 · npm 11.19.1 · Playwright 1.65.2 · Chrome 158.0.8127.107.

### Diagnóstico de las incidencias

- **H y arrastre.** Se instrumentaron `keydown`, repetición, `keyup`, foco, `pointerdown`, captura de puntero e `input` en el estable. En viewports de 1280 × 720, 960 × 650 y 390 × 844, el deslizador recibió los eventos y el arrastre funcionó. El estado reportado por el usuario quedó sin reproducir, por lo que su causa exacta sigue abierta. El código dejaba pasar la acción por defecto de H. Ahora el atajo la cancela en la fase de captura, ignora repeticiones para habilitar y atiende la liberación aunque el foco haya cambiado. El propio deslizador conserva sus Pointer Events y su comportamiento nativo. La regresión arrastra el control con el ratón, inyecta una repetición con el deslizador enfocado y verifica AVANZAR seguido de un solo DETENER al soltar H, incluso antes de soltar el ratón.
- **Activar sensores.** Se reprodujeron un permiso de Motion pendiente que retenía Orientation en `Promise.allSettled` y una espera sin salida automática si faltaban muestras válidas. Una ráfaga de muestras nulas también repetía el tratamiento de error. El diagnóstico de Chrome mantuvo accesibles DETENER y el selector del simulador durante esos estados. No observé un overlay, una excepción sin controlar ni un bloqueo global del hilo. La corrección inicia Orientation al resolver su propio permiso, cancela el intento anterior al cambiar de fuente y separa el plazo del permiso (12 s) de la primera muestra válida (2.2 s). Las lecturas nulas no amplían el plazo. Los listeners se retiran de forma explícita y los resultados tardíos se invalidan por sesión.

### Detector

Se usa el producto punto con la vertical mundial expresada en los ejes del teléfono. En la convención W3C `Z–X′–Y″`, esa vertical es `(-cos β sin γ, sin β, cos β cos γ)`. El ángulo alpha no altera esta proyección. Para una entrada con gravedad se valida una ventana de reposo de 150 ms con al menos tres muestras, proyección cercana a 9.80665 m/s² y componente lateral baja. Solo entonces se estima el nivel de gravedad medido. El detector rechaza vectores incompletos, orientación desfasada más de 120 ms, huecos de aceleración de más de 100 ms, saturación, componente lateral alta o variación excesiva de postura durante el gesto. [W3C Device Orientation and Motion](https://www.w3.org/TR/orientation-event/)

El candidato necesita dos muestras de impulso inicial de al menos 5 m/s² y dos de signo contrario de al menos 3 m/s² para corroborar el frenado. El frenado se comprueba entre 100 y 300 ms desde el comienzo del impulso. El signo inicial elige CLAXON o DETENER. El bloqueo de 800 ms, el reposo posterior y la espera de neutral limitan rebotes y duplicados. La inclinación y el giro quedan suspendidos durante la evaluación. Los perfiles sintéticos de los botones pasan por el mismo detector que el sensor; el pulso local de confirmación dura 500 ms.

| Suite | Casos | Aprobadas | Fallidas | Omitidas |
| --- | --- | ---: | ---: | ---: |
| Node | Orientación, control, permisos y expiración, proyección en distintos marcos, gravedad, umbrales, frenado, reposo y movimientos cotidianos sintéticos | 31 | 0 | 0 |
| Playwright | Suite anterior, arrastre con H y foco, cancelación y permisos tardíos, APIs y excepciones, escritorio sin muestras, nulos, exclusión de fuentes, neutral después de sacudida y STOP | 21 | 0 | 0 |

Se conserva el diseño de la Fase 2. El texto de estado de sacudidas se ajustó para conservar DETENER dentro del viewport móvil comprobado. El bloqueo de Fetch y WebSocket se verificó con sondas de loopback. Los perfiles sintéticos validan la lógica en Chrome, incluida una postura de 90° con aceleración sobre Y. Los umbrales, los permisos y la cadencia en teléfonos Android e iOS siguen pendientes de validación física. La aplicación deshabilita el reconocimiento de sacudidas cuando la calidad de las señales es insuficiente.

## Selección de fuente en escritorio horizontal

En el commit `eaa7d95`, Chrome 158 de escritorio a 1280 × 720 informó `landscape-primary` y expuso `DeviceOrientationEvent`. El intento de activar sensores mostró el aviso de pantalla vertical. Desde una simulación calibrada, el intento apagó el simulador antes de que el gestor rechazara la orientación. Después del rechazo, el ratón ya no movió el deslizador, la tecla H no pudo armar y DETENER siguió operativo. El navegador no reportó excepciones de JavaScript.

La comprobación de contexto, disponibilidad de la API y pantalla vertical se realiza antes de abandonar la fuente actual. Un rechazo previo informa el motivo y abre el panel del simulador. Si ya estaba activo, conserva sus valores y calibración. Si se inicia un cambio válido pero falla el permiso o la primera muestra, se recupera el simulador anterior desarmado, con calibración manual. Cuando se reciben muestras físicas válidas, el cambio queda confirmado. Girar mientras se opera con sensores físicos aún desarma y emite DETENER ante un movimiento activo.

Las cinco regresiones cubren la pantalla horizontal nativa de Chrome con clics, dos arrastres con H y DETENER, el retorno tras un permiso denegado o falta de muestras, y el paso al simulador después de un giro o una lectura física inválida. Las dos últimas usan eventos sintéticos de dispositivo. No hubo pruebas con sensores físicos ni cambios en el motor de sacudidas o su configuración.

Resultado final en Windows con Chrome 158.0.8127.107 y Playwright 1.65.2. Node aprobó **31 de 31**. Playwright aprobó **26 de 26** en la ejecución completa con `npm.cmd run test:browser -- --workers=1`. En una ejecución anterior con dos procesos, la prueba existente de sacudida simulada agotó el tiempo esperando CLAXON. El registro mostró inicio de reconocimiento y vuelta a reposo. Ese caso pasó en la ejecución final.

## Ajuste tras la primera prueba en un POCO F3

**Observación del usuario sobre `efdcf20`.** La captura y el reconocimiento inicial funcionaron con calibración vertical. Alejar el borde superior producía RETROCEDER y acercarlo producía AVANZAR. Izquierda y derecha tenían el sentido esperado. Las diagonales eran difíciles y el dibujo amplificaba movimientos pequeños. El usuario aún no había evaluado individualmente giro ni sacudida. No se registró una serie de muestras del POCO F3.

El motor anterior restaba tres ángulos de Euler por separado y exigía superar 10° en cada eje para una diagonal simétrica. Eso equivale a unos 14.1° de inclinación total en esa trayectoria. La convención W3C Z–X′–Y″ pierde un grado de libertad de la representación cerca de beta ±90°. Alpha y gamma pueden redistribuir el mismo giro mundial y sus diferencias independientes pueden aparentar un conflicto. [Device Orientation and Motion](https://www.w3.org/TR/orientation-event/#device-orientation)

El motor promedia cuaterniones de una ventana estable y calcula la rotación relativa a ese neutral. Separa el giro sobre el eje vertical mundial de la inclinación horizontal. Proyecta esta última en los ejes horizontales del teléfono calibrado. El giro negativo alrededor de la derecha del neutral corresponde a alejar el borde superior. La inclinación lateral sigue el sentido de ese borde. Un rumbo a izquierda activa LUCES y uno a derecha, VELOCIDAD. Si giro e inclinación superan sus respectivos umbrales a la vez, el controlador aplica DETENER. Una postura extrema con separación indeterminada se trata como conflicto.

| Parámetro | Valor de esta revisión |
| --- | --- |
| Inclinación total de entrada y salida | 10° y 7°, aplicados al radio del vector |
| Sectores e histéresis | Ocho de 45° con retención de 6° más allá del borde |
| Giro de entrada y salida | 15° y 12° |
| Estabilidad y tolerancia de calibración | 250 ms y 3° de distancia angular entre posturas |
| Teléfono gráfico | Sin offsets. Amortiguación de 95 ms, ganancia de 0.5 y límites de 22° de inclinación y 20° de giro |

Las regresiones generan muestras sintéticas para representar los sentidos frontal y lateral, equivalencias al cruzar ±90°, el cruce 359°/0°, ruido, límites e histéresis, y las cuatro diagonales con 8° en cada componente. En Chrome se verifican las lecturas originales junto con el gesto, la ausencia de duplicados auxiliares y DETENER por conflicto, además de la posición gráfica recta y la ayuda en móvil. Se conserva la prueba de sacudida con gravedad sobre Y a 90° y la prueba CSP. El motor de sacudidas, los umbrales, el catálogo y la telemetría física original permanecen intactos.

| Suite | Aprobadas | Fallidas | Omitidas |
| --- | ---: | ---: | ---: |
| Node | 38 | 0 | 0 |
| Playwright en Chrome, con un proceso | 29 | 0 | 0 |

Se ejecutaron las 57 pruebas previas y 10 regresiones nuevas. El resultado de esta revisión corresponde a pruebas automatizadas con datos sintéticos. Queda pendiente repetir las inclinaciones, los giros y las sacudidas en el teléfono.

## Validación de las ocho direcciones y mapeo final

El usuario confirmó en un Xiaomi POCO F3 que las ocho direcciones de la versión pública `6b3a99d` funcionan correctamente. Esa referencia conserva el mismo algoritmo de cuaterniones, filtros, sensibilidad, histéresis y representación gráfica que la revisión actual.

Para adaptar la práctica al vehículo, se asignó el claxon al impulso vertical descendente seguido de frenado. El ascenso aislado carece de acción. El detector consume el frenado y mantiene la protección de 800 ms contra duplicados, junto a la proyección vertical, compensación de gravedad y umbrales existentes. El claxon se activa mediante un pulso local de 500 ms. Neutral conserva DETENER con registro por transición y DEMO_ORIGINAL queda en su botón local. LUCES y VELOCIDAD siguen asignados al giro mundial a izquierda y derecha, con neutral entre acciones.

La prueba de pantalla completa comprueba que un clic explícito solicita fullscreen y que un bloqueo confirmado usa `portrait-primary`. También cubre falta de soporte, permiso rechazado, fallo de bloqueo y desarme al salir. Durante la pausa horizontal se conservan permisos, listeners y neutral. La reanudación rechaza muestras anteriores al regreso y exige lecturas recientes y neutral estable antes del rearme manual. Si cambia la orientación vertical de referencia o el marco absoluto del sensor, se solicita recalibración. El modo escritorio conserva la disponibilidad del simulador. [Screen Orientation](https://www.w3.org/TR/screen-orientation/) · [Fullscreen](https://fullscreen.spec.whatwg.org/)

El resultado humano anterior solo cubre las direcciones en `6b3a99d`. Los casos nuevos usan APIs y muestras sintéticas. El claxon descendente, los giros y la compatibilidad del bloqueo y de la recuperación quedan pendientes de comprobar en el POCO F3.

| Suite | Aprobadas | Fallidas | Omitidas |
| --- | ---: | ---: | ---: |
| Node | 40 | 0 | 0 |
| Playwright en Chrome con un proceso | 35 | 0 | 0 |

Se ejecutaron las 67 pruebas anteriores y 8 nuevas. En la regresión con aceleración y gravedad, se observó un único CLAXON y luego un único DETENER al concluir el pulso. La sacudida ascendente del simulador no añadió órdenes al registro. En el ciclo horizontal y vertical se observó una sola solicitud de permiso y el movimiento solo se reanudó después de regresar a neutral y accionar nuevamente la habilitación.

## Giro tipo volante y arbitraje de sacudidas

En `c0be15d`, el usuario confirmó en su Xiaomi POCO F3 las ocho direcciones, la calibración y el bloqueo vertical. Reportó IZQUIERDA y DERECHA al girar físicamente el teléfono hasta colocarlo de lado, y VELOCIDAD después de una sacudida descendente. No se capturó una serie de lecturas físicas de esa sesión.

El motor asignaba las funciones auxiliares al rumbo sobre la vertical mundial. Un giro frente al usuario seguía entrando en la inclinación lateral, mientras que una variación incidental de rumbo durante una sacudida podía proponer VELOCIDAD. El indicador de gesto reflejaba esa propuesta aunque `discreteLatched` impidiera volver a registrarla. La histéresis del rumbo también podía impedir que el arbitraje reconociera el neutral geométrico. Además, pasar la última orientación recibida al detector descartaba muestras válidas de aceleración si su marca de tiempo era anterior a la de esa orientación. La regresión reproduce este desfase con eventos sintéticos y empareja la aceleración con la orientación anterior más próxima dentro de la ventana existente de 120 ms.

El giro auxiliar se obtiene de la componente de torsión en torno a la normal de la pantalla en el cuaternión relativo `inversa(Q neutral) × Q actual`. El rumbo continúa como telemetría. Se admite el giro de volante desde una calibración aproximadamente vertical y con la pantalla todavía razonablemente alineada frente al usuario. Los sectores, filtros, umbrales y estabilidad de las ocho direcciones se conservan.

| Parámetro de volante | Valor | Propósito |
| --- | ---: | --- |
| Inicio de zona de transición | 50° | Suspende el desplazamiento y limpia la orden pendiente antes de un giro amplio. Una inclinación breve previa sigue sujeta a los 250 ms de estabilidad. |
| Entrada auxiliar | 70° | Admite un giro cómodo antes de alcanzar 90°. Antihorario activa LUCES y horario activa VELOCIDAD. |
| Salida auxiliar | Por debajo de 55° | Absorbe pequeñas oscilaciones al sostener el giro. Una vez iniciada la vuelta, exige neutral antes de admitir cualquier dirección. |
| Desviación máxima de la normal respecto a la pantalla calibrada | 30° | Limita giros mal alineados y posturas mixtas. |
| Referencia aproximadamente vertical | Componente vertical de la normal ≤ 0.7 | Reserva el gesto para una calibración con la pantalla razonablemente erguida. |

Si ya hay un desplazamiento activo, el controlador registra DETENER antes del auxiliar, incluso si la primera muestra del giro llega directamente por encima de 70°. Una sacudida candidata suspende los giros. La descendente suspende además el desplazamiento y, al confirmarse, produce un solo CLAXON y DETENER después del pulso local de 500 ms. La ascendente y el frenado carecen de acción auxiliar. El retorno estable a neutral libera el bloqueo de control de la sacudida. El detector conserva su protección de 800 ms contra duplicados, además de sus umbrales, compensación y proyección vertical originales.

Las pruebas sintéticas de navegador verifican las secuencias `DERECHA → DETENER → VELOCIDAD → DETENER → LUCES → DETENER` y `CLAXON → DETENER → AVANZAR → DETENER → RETROCEDER → DETENER`. Cubren un giro sostenido, el retorno sin órdenes laterales y una sacudida con pequeñas variaciones de postura, rumbo incidental y eventos de orientación y aceleración desordenados por marca de tiempo. Las pruebas unitarias cubren la separación de ejes, los umbrales y el bloqueo hasta neutral. El diagnóstico local de la ayuda muestra giro, componentes de posición, rumbo, aceleración vertical, candidato y motivo de espera o rechazo. Queda pendiente comprobar ambos giros, la sacudida y el regreso a desplazamiento con sensores físicos del POCO F3.

| Suite | Aprobadas | Fallidas | Omitidas |
| --- | ---: | ---: | ---: |
| Node 24.22.0 | 44 | 0 | 0 |
| Playwright en Chrome 158.0.8127.107 con un proceso | 37 | 0 | 0 |

La suite reúne las 75 pruebas anteriores y 6 regresiones nuevas. Se ejecutó con `npm.cmd test` y `npm.cmd run test:browser -- --workers=1`.

## Cuarta validación y claxon ascendente

En la revisión pública `8956d71`, el usuario confirmó en su Xiaomi POCO F3 las ocho direcciones, DETENER, LUCES, VELOCIDAD y el bloqueo vertical. Reportó que no conseguía activar el claxon descendente. La sesión no produjo una traza de aceleración que permita identificar el motivo del rechazo en ese teléfono.

El detector conserva la proyección sobre la vertical mundial y la compensación de gravedad a partir de una postura en reposo. Con el teléfono erguido, `beta ≈ 90°` y el eje Y apuntando hacia el borde superior, el ascenso produce una componente vertical positiva y su frenado una negativa. Los tests verifican ambas señales con aceleración lineal y con gravedad, también en posturas inclinadas y con distintas cadencias. [W3C Device Orientation and Motion](https://www.w3.org/TR/orientation-event/#device-motion)

La regla anterior descartaba todo el gesto si el frenado aparecía antes de 100 ms. La revisión admite que un frenado natural empiece antes y exige dos muestras consecutivas del frenado dentro de 100–300 ms. Dos muestras tempranas por sí solas, un golpe aislado, el retorno del impulso durante el frenado y las lecturas fuera de cadencia se descartan. Solo el impulso ascendente confirmado emite `128`. Los dos sentidos reservan el control durante el reconocimiento y exigen neutral estable antes de recuperar desplazamiento. El perfil del simulador arranca con su primera muestra para que el momento del clic no recorte el impulso sintético.

| Parámetro | Valor conservado |
| --- | --- |
| Impulso inicial y frenado contrario | ≥ 5 m/s² y ≥ 3 m/s² en magnitud, con dos muestras de cada fase |
| Ventana de confirmación y bloqueo | 100–300 ms desde el primer impulso y 800 ms desde la confirmación |
| Pulso CLAXON | 500 ms en modo local, seguido de DETENER |
| Cadencia y alineación de sensores | Intervalo máximo de aceleración de 100 ms y desfase máximo con orientación de 120 ms |
| Calidad de la señal | Diferencia máxima de postura de 12° y aceleración lateral de hasta 3.5 m/s² |
| Reposo del detector y neutral del control | 150 ms de reposo para el detector y 250 ms de neutral estable para recuperar el control |

El diagnóstico local muestra aceleración vertical, intervalo de muestras, candidato y último rechazo. Las regresiones sintéticas cubren cadencias de 16, 33, 50 y 75 ms, frenado temprano que continúa dentro de la ventana, picos aislados y pérdida de cadencia. En navegador se verifica que una sacudida descendente interrumpe un desplazamiento activo sin activar el claxon y que solo vuelve a admitir dirección tras recuperar neutral. El reconocimiento ascendente y el retorno a neutral siguen pendientes de confirmación física en el POCO F3.

| Suite | Aprobadas | Fallidas | Omitidas |
| --- | ---: | ---: | ---: |
| Node 24.22.0 | 47 | 0 | 0 |
| Playwright en Chrome 158.0.8127.107 con un proceso | 38 | 0 | 0 |

Se ejecutaron las 81 pruebas anteriores y 4 regresiones nuevas con `npm.cmd test` y `npm.cmd run test:browser -- --workers=1`.

## Quinta validación y sensibilidad del claxon

El usuario informó que `6e91f97` seguía sin reconocer CLAXON en su Xiaomi POCO F3. En una segunda aplicación web observó una respuesta del acelerómetro aparentemente pequeña durante movimientos bruscos. Esa observación no incluye mediciones numéricas y no demuestra un problema en el sensor, el navegador o el detector. El resto de las funciones fue aprobado.

El gesto principal vuelve a ser una sacudida descendente con el teléfono erguido. En la proyección ya existente, el impulso inicial es negativo en la vertical mundial y el frenado es positivo. Se conserva el descarte de aceleraciones separadas por más de 100 ms, la orientación asociada a una distancia temporal máxima de 120 ms y la referencia de gravedad obtenida en reposo. [W3C Device Orientation and Motion](https://www.w3.org/TR/orientation-event/#device-motion)

| Perfil | Impulso / frenado (m/s²) | Postura / lateral máxima | Reposo previo y comprobación final |
| --- | ---: | --- | --- |
| Estándar, académico | 5 / 3 | 12° / 3.5 m/s² | 150 ms hasta 1.5 m/s². Dos muestras a umbral por fase. |
| Alta | 2.5 / 1.5 | 20° / 5 m/s² | 150 ms hasta 1.5 m/s². Regreso a ≤ 1 m/s² tras corroborar el frenado. |
| Muy alta | 1.5 / 0.8 | 10° / 2.5 m/s² | 250 ms hasta 0.55 m/s². Regreso a ≤ 0.55 m/s² tras corroborar el frenado. |

Los perfiles adaptativos conservan al menos un pico al umbral en cada fase. La otra muestra puede llegar al 75 % si existe una separación de al menos 16 ms. Este criterio admite el borde de un pico muestreado irregularmente y descarta pulsos demasiado breves. El impulso se corrobora antes de cerrar sus primeros 100 ms. Las muestras de frenado y la comprobación final de reposo deben estar dentro de 100–300 ms. El reposo final requiere que ambas componentes, vertical y lateral, estén dentro del límite del perfil en una muestra posterior al frenado. Esto distingue la terminación de un gesto de varias secuencias periódicas probadas. Para Muy alta, el reposo de 0.55 m/s² queda por debajo de los 0.60 m/s² de la muestra de apoyo del frenado, con límites más estrictos de postura y lateralidad. Los valores adaptativos son ajustes iniciales basados en señales sintéticas.

Cambiar de perfil borra el candidato y la referencia de reposo, conserva el bloqueo pendiente del detector y desarma. El controlador registra un único DETENER si había una orden activa. Se conserva el bloqueo de 800 ms y el pulso de CLAXON de 500 ms. El diagnóstico mantiene el último intento con sus extremos verticales, máximo lateral, rango de intervalos y motivo de confirmación o descarte hasta otro intento terminado o un reinicio de entrada. Los movimientos demasiado pequeños para abrir un intento se ven en la lectura en tiempo real. El mínimo de captura del diagnóstico es 0.75 m/s², o 0.55 en Muy alta. Es independiente del umbral de emisión.

Las nuevas regresiones cubren señales débiles con aceleración lineal y con gravedad, ruido, movimiento periódico, inclinación, discrepancia lateral, gravedad inválida, muestras de apoyo, cambio de perfil durante una orden, descarte de candidato y diagnóstico persistente. Playwright verifica las ocho direcciones en Muy alta y la secuencia de una señal débil en Estándar y Muy alta. La aceptación y los falsos positivos durante el uso real siguen pendientes de comprobar en el POCO F3.

| Suite final | Aprobadas | Fallidas | Omitidas |
| --- | ---: | ---: | ---: |
| Node 24.22.0 | 53 | 0 | 0 |
| Playwright en Chrome 158.0.8127.107 con un proceso | 40 | 0 | 0 |

Se pasaron las 85 pruebas anteriores y 8 regresiones nuevas con `npm.cmd test` y `npm.cmd run test:browser -- --workers=1`. Una ejecución intermedia perdió muestras de frenado al coincidir el perfil sintético con los ticks de 50 ms. Se ajustaron solo los tiempos del estímulo del simulador. La prueba de conflicto ahora verifica el DETENER registrado porque el gesto mostrado cambia en la lectura siguiente.

## Sexta validación y claxon asistido

En `5e8eeaf`, el usuario comunicó estos extremos del Xiaomi POCO F3 con el perfil Alta. También observó RETROCEDER y diagonales involuntarias durante las sacudidas. Los datos describen rangos de intentos, sin el orden de las muestras, su duración por fase ni la sincronización de ambos sensores.

| Intento | Vertical mín. / máx. (m/s²) | Lateral máx. (m/s²) | Intervalos (ms) | Resultado comunicado |
| --- | ---: | ---: | ---: | --- |
| 1 | −0.18 / 0.80 | 0.69 | 13.8–22.7 | No alcanzó el umbral de impulso. |
| 2 | −4.27 / 24.56 | 0.47 | 15.3–18.3 | Motivo sin registrar. |
| 3 | −1.22 / 20.78 | 6.39 | 15.7–17.4 | Cambió la inclinación o hubo demasiada aceleración lateral. |

El intento 1 queda por debajo de ±2.5 m/s². En el segundo, los extremos rebasan las magnitudes de Alta, pero se desconoce cuál llegó primero, cuántas muestras sostuvieron cada pico, si la frenada estuvo dentro de la ventana y si hubo reposo al final. En el tercero, la magnitud del extremo negativo queda por debajo del umbral de inicio descendente y el máximo lateral supera los 5 m/s² del perfil. El aviso anterior reunía cambios de postura y lateralidad, y ese resumen no determina el orden ni el criterio exacto que primero interrumpió el intento. Con intervalos de 13.8–22.7 ms, una pareja contigua puede quedar por debajo de 16 ms. Esta condición pudo reducir la corroboración de picos cortos. Los extremos no demuestran que se aplicara en un intento concreto.

Asistido separa la intención de tocar el claxon de la interpretación de inclinaciones. Mantiene la misma proyección tridimensional y la validación de gravedad. Cada aceleración usa la orientación original más reciente que la precede, hasta 120 ms de desfase. Se descartan los huecos de aceleración mayores de 100 ms. La traza conserva tanto el desfase de orientación como la latencia de llegada para distinguir un problema de sincronización de una fase incompleta. El navegador decide cuándo un cambio de orientación merece un evento. La disponibilidad de muestras recientes al sostener la preparación sigue pendiente de comprobar en el POCO F3. [W3C Device Orientation and Motion](https://www.w3.org/TR/orientation-event/#deviceorientation)

| Parámetro de Asistido | Valor aplicado |
| --- | --- |
| Preparación | 20–35° de rumbo relativo a la derecha durante 250 ms, con inclinación y giro tipo volante ≤ 10° respecto al neutral y borde superior a ≤ 25° de la vertical |
| Tiempo para iniciar una sacudida | 2 s desde «Claxon preparado», tras comprobar reposo |
| Impulso / frenado | 2.5 / 1.5 m/s² en la vertical proyectada, con cualquiera de los dos signos de inicio |
| Evidencia por fase | Un pico al umbral y área trapezoidal de 0.015 / 0.009 m/s sobre el 50 % del umbral en impulso / frenado, respectivamente. Se reinicia el tramo de evidencia al caer bajo ese piso o ante un hueco mayor de 65 ms. |
| Restricciones durante la sacudida | 8 m/s² de aceleración lateral y 28° de cambio en la vertical expresada en los ejes del teléfono |
| Frenado, bloqueo y pulso | Frenado confirmado a 100–300 ms del inicio, bloqueo de 800 ms y pulso de 500 ms |
| Retorno | 250 ms de neutral estable tras el pulso o cancelación, incluido rumbo ±10° |

El área se calcula entre muestras que sostienen la misma fase. Un pico aislado carece de área corroborada aunque su amplitud sea alta. Se evita un mínimo fijo entre muestras. El modo asistido necesita reposo previo de 150 ms y no exige una muestra quieta dentro de la ventana de frenado. La preparación explícita distingue la intención y el retorno a neutral posterior protege el control. Un desplazamiento activo se detiene al entrar en la preparación. El rumbo por sí solo nunca activa el claxon.

La traza local retiene hasta 512 muestras y 3.5 s por intento, con un contador de muestras omitidas. Incluye tiempos relativos, X/Y/Z del dato recibido y su origen lineal o con gravedad, aceleraciones proyectada y lateral, orientación relativa emparejada, candidato, fase y diagnóstico. El único envío al portapapeles ocurre al pulsar **Copiar última traza**. La página no transmite esas lecturas.

| Suite final | Aprobadas | Fallidas | Omitidas |
| --- | ---: | ---: | ---: |
| Node 24.22.0 | 59 | 0 | 0 |
| Playwright en Chrome 158.0.8127.107 con un proceso | 42 | 0 | 0 |

Se ejecutaron las 93 pruebas anteriores y 8 nuevas. Las señales sintéticas cubren ambos signos, muestras irregulares de 13–23 ms, picos asimétricos, postura y aceleración diagonal, ruido, picos aislados, preparación y retorno seguro. En Playwright se comprobaron el botón táctil, la supresión de movimientos durante el modo asistido, la copia y su alternativa manual. El estímulo sintético del simulador extiende solo su frenado asistido para tolerar la variación de sus ticks de escritorio. Quedan por comprobar la preparación y el gesto asistido con sensores físicos del POCO F3.

## Séptima validación y sincronización sensorial

En `cc8a6d0`, el usuario confirmó físicamente la preparación de Asistido en un Xiaomi POCO F3. El fragmento de `device-events` contiene aceleración lineal X/Y/Z, intervalos aproximados de 13.4–19.1 ms, una edad de orientación normalmente de 0.7–1.5 ms y una muestra de 17.1 ms. El rumbo estuvo entre 20.07° y 22.95°. La preparación se confirmó a 250.3 ms y el fragmento visible llega a unos 533.5 ms. El resultado comunicado fue «No hay orientación reciente que preceda a esta aceleración». Falta la muestra terminal. Esos datos no establecen si faltó una lectura, si llegó tarde o si el historial cambió de referencia.

Antes, `acceptMotion` solo buscaba la última orientación anterior o igual que ya se hubiera entregado. Un resultado `unavailable` cancelaba Asistido preparado en esa misma llamada. Se conservó la normalización monotónica de `Event.timeStamp`, incluida la conversión de marcas de época cuando corresponda. Los flujos de orientación y aceleración tienen su propio orden de entrega. La cola distingue la hora de la muestra de la hora de recepción. [DOM `Event.timeStamp`](https://dom.spec.whatwg.org/#dom-event-timestamp) · [W3C Device Orientation and Motion](https://www.w3.org/TR/orientation-event/#deviceorientation)

| Límite | Valor aplicado |
| --- | --- |
| Espera para emparejar | Hasta 36 ms desde recepción, sin sobrepasar la antigüedad máxima |
| Uso directo de orientación | Exacta o previa de hasta 24 ms, salvo que ya exista un intervalo válido para interpolar |
| Interpolación | Entre muestras reales del mismo marco, con una separación de hasta 60 ms. Se calcula el arco corto entre cuaterniones solo para proyectar la sacudida. |
| Antigüedad y continuidad | Máximo de 120 ms de antigüedad de Motion y de orientación previa respecto a Motion. Si vence la espera, se admite la previa dentro de ese límite. Se mantiene el máximo de 100 ms entre aceleraciones válidas. |
| Capacidad | 16 aceleraciones pendientes, 48 orientaciones y un historial de 276 ms |

El detector recibe Motion en orden cronológico. Una orientación válida entregada fuera de orden puede completar una espera sin alimentar el motor direccional. Se descartan la orientación solo posterior, la obsoleta, las muestras fuera de plazo y las aceleraciones ya adelantadas por otra muestra procesada. La cola se cancela al desarmar, cambiar de perfil o fuente, recalibrar, cambiar de referencia o recibir datos inválidos. El historial de orientación se limpia en cambios de fuente, calibración, referencia, pausa de pantalla y fallos de orientación. La falta persistente de emparejamiento cancela el gesto. Se conservaron las protecciones de sensor, el gesto asistido, los cuatro perfiles y los límites de reconocimiento.

El diagnóstico muestra estado y tamaño del búfer, tiempos de ambos sensores, edad previa, espera, descartes y motivo de fallo. En una interpolación, la proyección usa la orientación calculada al instante de la aceleración. La orientación relativa se reporta desde el extremo anterior. Los tiempos reales de ambos extremos aparecen por separado. **Copiar resumen del intento** incluye los últimos seis registros como máximo, aun si la traza extendida llegó a su límite. Las marcas exportadas son relativas al comienzo del intento y los datos permanecen en el navegador.

| Suite final | Aprobadas | Fallidas | Omitidas |
| --- | ---: | ---: | ---: |
| Node 24.22.0 | 66 | 0 | 0 |
| Playwright en Chrome 158.0.8127.107 con un proceso | 45 | 0 | 0 |

Se ejecutaron las 101 pruebas anteriores y 10 regresiones nuevas. Las señales sintéticas comprobaron recuperación de entregas fuera de orden con cadencia de 13–19 ms, rechazo al vencer la espera, cancelación de la cola, aislamiento del motor direccional, retorno a neutral y copia del resumen terminal. El nuevo sincronizador sigue pendiente de comprobar con una sacudida física del POCO F3.

## Octava validación y diagnóstico de preparación

En `52da9f4`, el usuario reportó que el rumbo visible llegó al rango 20–35° sin mostrar la preparación y que el resumen copiado decía Estándar al seleccionar Asistido. El código confirma que el resumen leía el historial, que el primer intento solo se abría al preparar y que la preparación evaluaba el rumbo instantáneo mientras la brújula mostraba el filtrado. No hay evidencia de que el selector aplicara un perfil incorrecto ni del criterio que bloqueó el intento físico.

El indicador aparece junto a la habilitación solo con Asistido. Expone perfil real, estado de habilitación, rumbo filtrado y usado, rumbo instantáneo, inclinación combinada, volante, vertical física, acelerómetro, sincronización, tiempo de preparación y condiciones pendientes. La preparación usa el rumbo filtrado de la brújula. Mide el volante restante después de retirar el giro mundial en este único control. Así, un giro de brújula con el teléfono inclinado dentro de un neutral permitido no cuenta como un volante durante la preparación. El motor de orientación y los demás controles conservan sus cálculos.

Un neutral sintético a 30° de la vertical se calibra correctamente, aunque el antiguo límite absoluto de 25° impedía preparar manteniendo esa misma postura. Asistido conserva 25° si el neutral está dentro de ese límite. Para un neutral entre 25° y 35° usa el ángulo calibrado más 2°, con máximo absoluto de 35°. Si el neutral supera 35°, el indicador pide calibrar más erguido. El límite de inclinación combinada y volante de 10°, el rango de rumbo de 20–35° y la estabilidad de 250 ms se conservan.

El resumen distingue `current`, `activeAttempt` y `lastAttempt`. El intento asistido comienza con la habilitación efectiva y puede cerrarse sin una sola muestra. El estado actual se puede copiar aun sin intento. El registro histórico conserva el perfil con el que se creó y la última traza guardada sigue disponible por separado.

La sacudida tridimensional en cualquier dirección es viable como ensayo posterior al estado preparado. Requeriría estimar un eje del impulso, proyectar sobre ese eje y verificar que el frenado apunte en sentido opuesto con la evidencia temporal existente. La magnitud tridimensional por sí sola pierde el signo. Sería necesario ensayar falsos positivos durante giros y recuperación a neutral. Esta revisión conserva la proyección vertical, los perfiles y el sincronizador. El giro físico de 180° queda fuera de esta revisión por su posible solapamiento con el volante.

| Suite final | Aprobadas | Fallidas | Omitidas |
| --- | ---: | ---: | ---: |
| Node 24.22.0 | 68 | 0 | 0 |
| Playwright en Chrome 158.0.8127.107 con un proceso | 47 | 0 | 0 |

Se ejecutaron las 111 pruebas anteriores y cuatro regresiones nuevas. Se comprobó el historial de Estándar con Asistido activo, el registro desde habilitación aunque no haya preparación, el bloqueo a 40°, la preparación sintética a 30° y la coincidencia del indicador con el estado interno en pantalla de 320 px. La causa concreta del bloqueo reportado y el desempeño de esta versión quedan pendientes de comprobar con sensores físicos en el POCO F3.

## Novena validación y claxon por inversión

En `3e6e489`, el usuario volvió a reportar que el gesto de preparación por rumbo fallaba en el POCO F3. Asistido pasa a medir una inversión alrededor del eje de pantalla respecto al neutral calibrado, incluso cuando la orientación direccional es indeterminada a 180°. La preparación no necesita rumbo ni vertical mundial. La interfaz sigue usando el bloqueo vertical existente.

| Parámetro | Valor |
| --- | --- |
| Inversión | A no más de 30° de distancia angular de la pose invertida alrededor del eje de pantalla, por ambos sentidos, con estabilidad de 250 ms |
| Pausa para luces y velocidad en Asistido | 75–105° y desplazamiento angular de hasta 5° respecto al inicio de la pausa durante los 250 ms de admisión existentes |
| Confirmación 3D | Magnitud inicial ≥2.5 m/s². Frenado ≥1.5 m/s² en sentido contrario al eje inicial. Evidencia acumulada de 0.015 y 0.009 m/s, respectivamente, con soporte al 50 % y separación máxima de 65 ms entre muestras que aportan evidencia |
| Tiempos | Frenado asistido de 50 a 300 ms, inicio en los 2 s de preparación, bloqueo de 800 ms y pulso de 500 ms |
| Recuperación | Neutral estable 250 ms. Al abandonar la inversión antes de iniciar la sacudida, el modo se cancela por debajo de 135°. |

El detector toma el eje de la primera aceleración lineal que alcanza el umbral. Un frenado oblicuo puede confirmar si su componente contraria alcanza el umbral y reúne evidencia temporal. La inversión permite acortar solo en Asistido el tiempo mínimo del frenado. Se conserva el máximo de 45 m/s², la validación de gravedad con sustracción vectorial cuando corresponde y el emparejamiento de sensores. Los perfiles Estándar, Alta y Muy alta no cambian.

En el recorrido hacia la inversión, los cambios de ángulo reinician la espera a 90°. Pasar de 105° reserva el control para la inversión y el retorno. Una pausa que cumpla la estabilidad a 90° puede emitir LUCES o VELOCIDAD, incluso si después se continúa hacia 180°. Un giro muy lento dentro de la tolerancia puede parecer una pausa. En pantalla se mantiene la indicación de preparación y el resumen local distingue el estado actual del historial.

| Suite final | Aprobadas | Fallidas | Omitidas |
| --- | ---: | ---: | ---: |
| Node 24.22.0 | 70 | 0 | 0 |
| Playwright en Chrome 158.0.8127.107 con un proceso | 48 | 0 | 0 |

Se ejecutaron las 115 pruebas previas, con las expectativas de Asistido adaptadas, y tres regresiones nuevas. Se comprobaron en condiciones sintéticas la inversión en ambos sentidos, el frenado lateral y diagonal, la ausencia de acción al invertir sin sacudir, el tránsito por 90°, la pausa deliberada, el único pulso, el retorno a neutral y el botón táctil. La comprobación física del gesto nuevo queda pendiente en el POCO F3.

## Décima validación y claxon por orientación directa

En `85946a4` el usuario confirmó que el POCO F3 mostraba una inversión cercana a 170–180° mientras persistía «Giro de volante en transición». En el código anterior esa transición era el estado de reserva del volante. También podía persistir al cruzar el signo en ±180°. El claxon dependía de que un detector aparte confirmara la preparación y una sacudida. Ver el ángulo correcto no garantizaba que esas condiciones se cumplieran. La lectura comunicada no identifica cuál falló en el teléfono.

**Orientación directa** es ahora la modalidad inicial. Usa el ángulo de volante respecto a la calibración y evalúa la inversión antes de resolver el giro auxiliar. La confirmación funciona con orientación vigente aunque el navegador espacie las muestras al sostener la postura. Los datos inválidos, la caducidad de 500 ms, el cambio de referencia, la liberación y DETENER mantienen el desarme o la parada correspondiente.

| Parámetro | Valor |
| --- | --- |
| Inversión con habilitación desde neutral | 150–180° de magnitud en cualquiera de los dos sentidos durante 250 ms |
| Pulso local | CLAXON (128) durante 500 ms y luego DETENER (0) |
| Retorno | 250 ms de neutral válido después del pulso |
| Luces y velocidad con Orientación directa | Pausa de 250 ms entre 75° y 105°, con hasta 5° de variación desde el comienzo de la pausa |

Un paso continuo por 90° fuera de ese criterio de pausa no dispara luces ni velocidad. Una detención deliberada cerca de 90° puede activar la función correspondiente. El regreso desde la inversión suspende giros y desplazamientos hasta neutral. El gesto directo prescinde de Motion, gravedad y sincronización. Estándar, Alta, Muy alta y el botón táctil conservan sus reglas. La acelerometría académica sigue disponible en Estándar y su validación física queda pendiente.

Se ejecutaron las 118 pruebas anteriores, adaptadas al nuevo mapeo, y dos regresiones nuevas. Pasaron 70 de 70 pruebas de Node y 50 de 50 de Playwright en Chrome. Las pruebas sintéticas cubren el permiso de Motion denegado, ambos sentidos de giro, la lectura quieta con muestras espaciadas, la caducidad, el tránsito y la pausa a 90°, el pulso único, el retorno a neutral, la liberación antes de confirmar y Escape durante el pulso. También cubren las ocho direcciones, el bloqueo vertical y las sacudidas opcionales.

Para repetir la prueba física, abre la publicación HTTPS en el POCO F3, fija la pantalla en vertical, activa los sensores y calibra. Mantén habilitación desde neutral y gira sin pausa hasta dejar la cámara frontal abajo. Sostén la postura, comprueba **CLAXON → DETENER** una sola vez en la consola y vuelve a neutral. Repite en el sentido contrario. Si el gesto no se confirma, copia el resumen local junto con el ángulo y el tiempo de inversión que muestra el indicador.

## Undécima validación y reasignación del giro derecho

El giro de volante que el usuario validó para VELOCIDAD en el POCO F3 ahora emite CLAXON. La matemática y tolerancias del volante corresponden a la revisión `8956d71`, con transición desde 50°, entrada a 70°, salida por debajo de 55°, desviación máxima de 30° y estabilidad de 250 ms. El giro izquierdo sigue emitiendo LUCES. VELOCIDAD y DEMO_ORIGINAL se solicitan con sus botones locales. El gesto independiente de inversión a 180° se retiró.

Con habilitación desde neutral, el giro horario registra CLAXON (128) una vez y DETENER (0) al cabo del pulso nominal de 500 ms. Mantener el giro no repite el claxon. Se exige neutral para repetir. DETENER, la pérdida de orientación y soltar la habilitación pueden interrumpir el pulso.

Pasaron 66 de 66 pruebas de Node y 45 de 45 de Playwright en Chrome. Las regresiones del gesto retirado se sustituyeron por casos de ambos giros con Motion denegado, pulso único, retorno a neutral, prioridad de Escape y acceso táctil a VELOCIDAD, DEMO_ORIGINAL y CLAXON. Las pruebas de acelerometría siguen siendo sintéticas. Los perfiles Estándar, Alta y Muy alta todavía carecen de validación física satisfactoria. Se conserva `04c9ccc` como referencia de la versión anterior.

## Cierre funcional

El usuario confirmó desde un Xiaomi POCO F3 el funcionamiento de la publicación HTTPS `c8844e8`, incluida la autenticación del comprador, la conexión con AWS, el diagnóstico RDS, el envío por REST y la recepción por WSS. Las órdenes también aparecieron en el monitoreo de CONTROL desde la computadora. El hardware permaneció desconectado. La evidencia corresponde a aceptación y observación lógica.

Los perfiles experimentales de sacudidas no consiguieron reconocimiento físico satisfactorio. El usuario reportó dificultades para accionar los botones táctiles mientras sostenía la habilitación. DEMO_ORIGINAL permanece exclusivamente local. La observación independiente mediante Postman quedó sin confirmar.

[Resultados automatizados de integración](integracion-5.2.md)
