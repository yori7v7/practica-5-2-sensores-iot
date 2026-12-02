# Actividad 5.2 · Auditoría de contratos y preflight

**Tecnológico Nacional de México, Campus Pachuca**  
Implementación de Soluciones IoT · M.C. Víctor Manuel Pinedo Fernández  
Diego Yorel Castelán Silva · Fase 1 · 2 de diciembre de 2026 · America/Mexico_City

**GO para implementar y probar en local.** El transporte remoto puede desarrollarse con dobles de prueba. La habilitación contra AWS y el cierre de integración quedan pendientes de verificar con el comprador el catálogo efectivo, el despacho seguro y la aceptación HTTP observada en WSS. La adaptación al HJ2025-1D cubre los 13 comandos de referencia, con DEMO_ORIGINAL exclusivamente en simulación local.

## Entorno y revisiones oficiales

- Directorio de trabajo `C:\Users\alf13\Documents\practica-5-2-sensores-iot`. Estaba vacío y sin repositorio Git al inicio.
- Git `2.56.0.windows.2`, Node `v24.22.0` y npm `11.19.1` en PowerShell sobre Windows.
- `git ls-remote --symref` devolvió `HEAD → refs/heads/main` en los tres repositorios. Las puntas coincidieron con las referencias indicadas.

| Repositorio | HEAD remoto y main |
| --- | --- |
| Backend | [`4561b8aee97587b4eb77c17bb09692e6f1ca861f`][backend] |
| CONTROL | [`bacf2f505e073ca970e1cc9531d9fc6ff265dfb6`][control] |
| Actividad 5.1 | [`caab0fd36e6138c3e8b0c2ae34e2dd5253d9a8f8`][cvhead] |

Se inspeccionaron copias públicas temporales. El estable [`b55417a2cff9438ef970e629369bea69923bb8e3`][cvstable] es padre directo del cierre de 5.1. El diff entre ambos contiene únicamente `README.md`, `docs/integracion-control.md` y `docs/pruebas.md`. Los cinco módulos de transporte y control revisados en la copia estable coinciden con los objetos Git de esa revisión. Una lectura de `HEAD` de la copia de trabajo local de 5.1 confirmó la divergencia. Las conclusiones usan la revisión pública.

## Disponibilidad pública observada

Sondeos de aproximadamente 12:12 a 12:15 (UTC−06:00), con 5 s para conectar y 12 s por solicitud. Hubo errores transitorios de resolución DNS desde el entorno de auditoría. Las repeticiones obtuvieron las respuestas de la tabla, con TLS validado. Para el preflight CORS y la repetición del diagnóstico RDS con Origin se fijó la IP publicada por el nombre y se conservó el hostname HTTPS.

| Consulta pública | Resultado observado |
| --- | --- |
| [`GET /`][api] | HTTP 200. `status: "ok"`, `service: "Vehículo IoT API"`, `environment: "production"`. |
| [`GET /health/database`][health] | HTTP 200. `status: "ok"`, `database: "available"`. El código verifica un procedimiento de lectura en transacción de solo lectura. El resultado acredita ese diagnóstico en el momento del sondeo. |
| [`GET /openapi.json`][openapi] | HTTP 200. OpenAPI `3.1.0`, API `4.3.0`. Todas las rutas REST de la tabla siguiente figuran en el documento servido. |
| [`GET /docs`][swagger] | HTTP 200. HTML de Swagger UI que referencia `/openapi.json`. |
| [CONTROL publicado][controlpages] y [5.1 publicada][cvpages] | HTTP 200 en ambas portadas. |

El preflight `OPTIONS /plataforma/vehiculos/1/movimientos`, con método solicitado `POST` y encabezados `authorization,content-type`, devolvió 200 con `Access-Control-Allow-Origin: https://yori7v7.github.io`. El control con `https://iot52.invalid` devolvió 400 y careció de `Access-Control-Allow-Origin`. El GET de RDS con el origen permitido también devolvió 200 y ese encabezado. El código 4.3 usa una lista de orígenes exactos, permite `Authorization` y `Content-Type` y configura `allow_credentials=False`. Los orígenes HTTP de loopback del puerto 4173 se añaden únicamente en modo desarrollo del backend. La ruta de proyecto de GitHub Pages comparte el origen permitido. Bearer y autorización de unidad se verifican por separado; Caddy termina TLS según la configuración documentada y los encabezados observados son consistentes con el proxy. [Middleware][main] · [Caddyfile][caddy] · [Identidad y autorización][security]

La [auditoría de 5.1][cvaudit] sigue siendo aplicable al mismo backend y CONTROL. Su sondeo inicial agotó el tiempo de conexión. El cierre público de 5.1 documenta un ensayo posterior desde GitHub Pages y Postman con evidencia individual de AVANZAR, AVANZAR_DERECHA y DETENER. La Fase 1 de 5.2 aporta observaciones públicas actuales de salud, OpenAPI y CORS. El ensayo autenticado de 5.2 sigue pendiente. [Pruebas finales de 5.1][cvtests]

## REST

Base `https://100-30-4-62.nip.io`. Las rutas privadas usan `Authorization: Bearer <token>`. En solicitudes JSON se usa `Content-Type: application/json`. `{vehicle}` identifica la unidad y `id_comando` identifica una fila del catálogo. Ambos son enteros positivos hasta 2147483647. El POST de movimiento exige que `id_comando` sea un entero JSON estricto y rechaza campos adicionales.

Los éxitos y esquemas HTTP se cotejaron con OpenAPI. Los campos de respuestas sin modelo y los errores de dominio proceden del código oficial. La ejecución privada en AWS queda pendiente.

| Método y ruta | Autenticación y cuerpo | Respuesta de éxito | Errores relevantes |
| --- | --- | --- | --- |
| `GET /` | Pública, sin cuerpo | `200` con `status`, `service`, `environment` | `500` |
| `GET /health/database` | Pública, sin cuerpo | `200` con `status: "ok"`, `database: "available"` | `503` si falla la lectura, `500` |
| `GET /openapi.json` y `GET /docs` | Públicas, sin cuerpo | `200`, JSON OpenAPI y HTML Swagger UI, respectivamente | Disponibilidad del host y proxy |
| `POST /plataforma/sesion` | Pública, JSON `{email, password}` | `200` con `token`, `id`, `rol`, `nombre`, `vehiculo`, `vence`. Sesión de cuenta de 30 min. | `401` credenciales, `422` validación, `429` límite de intentos |
| `GET /plataforma/vehiculos` | Bearer, sin cuerpo | `200`, lista de `{id_vehiculo, nombre}`. Para el comprador, unidades vendidas de su titularidad. | `401`; `404` si el invitado pierde acceso |
| `GET /plataforma/vehiculos/{vehicle}` | Bearer, sin cuerpo | `200`, `id_vehiculo`, `nombre`, `modelo`, `descripcion`, `microcontrolador`, `fecha_registro`, `activo` | `401`, `404`, `422` |
| `GET /plataforma/vehiculos/{vehicle}/comandos` | Bearer, sin cuerpo | `200`, lista de `{id_comando, id_vehiculo, nombre, codigo, descripcion, activo}`. Unidad o modelo inactivo devuelve lista vacía. | `401`, `404`, `422` |
| `GET /plataforma/vehiculos/{vehicle}/despacho` | Bearer, sin cuerpo | `200`, `estado`, `demo_original`, `demo_original_pendiente` y, para `usuario`, `revision_comandos` | `401`, `404`, `422` |
| `POST /plataforma/vehiculos/{vehicle}/movimientos` | Bearer, JSON `{id_comando}` | `200`, `resultado: "ok"`, `id_vehiculo`, `id_comando`, `comando`, `codigo`, `fecha_actualizacion` (fecha o nulo), `conectado`, `origen: "API"` | `401`, `404` unidad o comando fuera de alcance, `409` unidad/modelo inactivo, conflicto de DEMO o despacho del código 64, `422` |
| `POST /plataforma/vehiculos/{vehicle}/ticket` | Bearer, sin cuerpo | `201`, `{ticket}`, opaco y de un solo uso durante 20 s | `401`, `404`, `422` |
| `DELETE /plataforma/sesion` | Bearer, sin cuerpo | `204`, revocación sin cuerpo de respuesta | `401` |

Los errores de persistencia/configuración pueden producir `503`, `409` por conflicto o `500` según su clase. Las respuestas HTTP de error usan `detail`; el `422` de plataforma reduce cada error a `loc`, `msg` y `type`. Los documentos OpenAPI de inicio, lista de vehículos, despacho y ticket publican un esquema de éxito genérico. Los campos de esa tabla provienen de los manejadores fijados en el commit oficial. [OpenAPI][openapi] · [Identidad][auth] · [Control y monitoreo][operations] · [Tickets][sockets] · [Errores][errors]

El bearer es opaco. El backend guarda su huella, comprueba vigencia, revocación y cuenta activa y limita la unidad vendida al titular con rol `usuario`. El logout revoca la sesión. Las suscripciones existentes revalidan la sesión y la versión de titularidad antes de emitir y en el ciclo de mantenimiento de 2 s cuando están ociosas. El cliente debe cerrar su socket y limpiar el estado de sesión al salir, caducar o recibir 401. Un 401 distingue sesión inválida de una falla de conectividad. Conservar credenciales y tickets fuera del almacenamiento y de la consola. [Identidad y alcance][security] · [Revocación][auth] · [Suscripciones][sockets]

## WSS y correlación

- Para la unidad 1, `wss://100-30-4-62.nip.io/plataforma/ws/vehiculos/1`. El cliente ofrece `["iot43", ticket]` en ese orden y el servidor negocia `iot43`. El servidor verifica el Origin exacto, la sesión y la unidad, y consume el ticket en una transacción. Obtener un ticket nuevo por conexión o reconexión, también para cada observador independiente. El servidor rechaza mensajes de aplicación del cliente. El código usa cierre de política 1008, que antes del upgrade puede aparecer como rechazo del handshake. El canal de dispositivo es independiente. [Ruta y validación WSS][sockets]
- `tipo_evento: "estado_actual"` es la instantánea inicial, con `id_vehiculo`, `comando`, `codigo`, `timestamp` y `estado`. Puede incluir valores nulos si falta estado persistido. Si existe, `estado` incluye `id_vehiculo`, `vehiculo`, `id_comando`, `comando`, `codigo`, `conectado`, `fecha_actualizacion`. El código 4.3 fuerza `estado.conectado = false` en esta consulta.
- `tipo_evento: "movimiento"` lleva `id_evento`, `id_vehiculo`, `id_comando`, `comando`, `codigo`, `timestamp`, `conectado` y `origen`. El publicador construye la trama a partir del movimiento confirmado. `timestamp` procede de `fecha_actualizacion` reconsultada tras la escritura; `id_evento` es generado para la publicación WSS y está ausente en REST. La ruta devuelve `conectado: false` en la aceptación y su evento hereda ese valor. El backend también emite eventos de DEMOS, fuera de la correlación de este POST. [Modelos WSS][events] · [Operación de movimiento][operations] · [Publicador][publisher]
- Correlacionar en una ventana acotada por unidad, ID, código, nombre, origen, tiempo del servidor y `conectado`. Capturar candidatos WSS desde el inicio del POST, pues la publicación precede al retorno del manejador. Deduplicar mediante `id_evento` dentro de WSS. Con coincidencia múltiple, declarar ambigüedad; con fecha nula, evento ausente o ventana vencida, registrar aceptación HTTP y dejar el evento sin verificar. Dos observadores del mismo envío pueden comparar su `id_evento`. El evento compatible y el 200 acreditan registro y observación lógica. [Correlación de 5.1][correlation]

## Catálogo de referencia y propuesta sensorial

El script `catalog43_hj2025.py` identifica la unidad 1, serie RC-IOT-001, y verifica 11 capacidades base más `64 DEMO_ORIGINAL` y `128 CLAXON` para el modelo. El tipo `Code` de 4.3 enumera las 13. El mapa oficial de la unidad documenta desplazamiento, luces, velocidad, demostración y claxon. No hay acciones independientes de giro de cabina ni de pala entre esas capacidades. El protocolo permanece intacto. Los indicadores de giro relativo y sacudida corresponden al teléfono.

Para el comprador, el servidor cruza código **y nombre** de comandos activos con capacidades del modelo, comprueba habilitación y exige ambas cardinales de cada diagonal. DETENER se conserva cuando existe la fila activa. Se requiere lectura autenticada para confirmar el conjunto, los nombres, los IDs y `revision_comandos` actuales. `DEMO_ORIGINAL` se oculta en el catálogo efectivo si falta despacho compatible o el catálogo habilitado completo. Un ID histórico, aunque figure en documentación o en una captura, carece de validez como fuente de envío.

| Código | Comando de referencia | Entrada propuesta | Admisión remota para este ensayo |
| ---: | --- | --- | --- |
| 0 | DETENER | Neutral, conflicto, sacudida hacia abajo o botón accesible por teclado | Prioritario si existe en el catálogo y la parada es segura por REST |
| 1 | AVANZAR | Beta, inclinar hacia delante | Titular y catálogo efectivo |
| 2 | RETROCEDER | Beta, inclinar hacia atrás | Titular y catálogo efectivo |
| 4 | IZQUIERDA | Gamma, inclinar a la izquierda | Titular y catálogo efectivo |
| 5 | AVANZAR_IZQUIERDA | Botón táctil de diagonal | Fila habilitada y cardinales 1 y 4 |
| 6 | RETROCEDER_IZQUIERDA | Botón táctil de diagonal | Fila habilitada y cardinales 2 y 4 |
| 8 | DERECHA | Gamma, inclinar a la derecha | Titular y catálogo efectivo |
| 9 | AVANZAR_DERECHA | Botón táctil de diagonal | Fila habilitada y cardinales 1 y 8 |
| 10 | RETROCEDER_DERECHA | Botón táctil de diagonal | Fila habilitada y cardinales 2 y 8 |
| 16 | LUCES | Giro alpha relativo a la izquierda, con botón alterno | Titular y catálogo efectivo, una transición por gesto |
| 32 | VELOCIDAD | Giro alpha relativo a la derecha, con botón alterno | Titular y catálogo efectivo, una transición por gesto |
| 64 | DEMO_ORIGINAL | Botón identificado en simulación local | Bloqueado sin dispositivo. Simulación local de la intención. |
| 128 | CLAXON | Sacudida hacia arriba, con botón alterno | Titular y catálogo efectivo, una transición por gesto |

Las diagonales son cuatro órdenes indivisibles seleccionadas explícitamente, con una sola orden activa. Dos ejes sensoriales de desplazamiento activos en conflicto resuelven a DETENER. Las acciones auxiliares requieren neutral previo y retorno a neutral antes de admitir otra. Se confirmarán los signos y la ergonomía en un teléfono real en vertical. [Script de catálogo][catalog] · [Código y permisos][models] · [Catálogo efectivo][capabilities] · [Mapa del vehículo][firmware]

## Despacho seguro y DETENER

| Estado de `GET /despacho` | Interpretación del código | Decisión de 5.2 |
| --- | --- | --- |
| `inhibido` | Despacho deshabilitado en la configuración efectiva del proceso | Aceptable con confirmación física de desconexión, diagnóstico reciente y ambos flags de DEMO en falso |
| `sin_dispositivo` | Despacho habilitado y sin enlace registrado para esa unidad en ese instante | Aceptable con las mismas condiciones |
| `disponible_sin_ack` | Hay un enlace para la unidad y falta acuse físico | Desarmar y bloquear el ensayo |
| Ausente, vencido o inválido | Falta evidencia utilizable de despacho | Desarmar y bloquear envío |

`revision_comandos` concatena los IDs efectivos en orden con comas. Compararla con los IDs de la respuesta de catálogo en el mismo orden. El patrón de 5.1 consulta cada 3 s y considera vigente hasta 8 s. Un cambio invalida admisión y obliga a refrescar antes de rearmar. La desconexión física confirmada y ambos flags en falso complementan el diagnóstico, que es una instantánea. `conectado` de eventos REST/WSS y el estado del socket de observación carecen de valor como prueba del enlace físico. [Diagnóstico][operations] · [Despacho al dispositivo][sockets] · [Barrera de 5.1][cvapi]

DETENER usa el mismo POST con el ID efectivo del código 0. Puede cancelar una DEMO programada del servidor. La DEMO original, autónoma del mando, puede continuar tras DETENER. La documentación oficial identifica a CLAXON como interrupción de esa secuencia, fuera del ensayo 5.2. Para un movimiento aceptado, la persistencia es transaccional y el publicador WSS es posterior al commit. La revocación impide órdenes posteriores a su aplicación. [Detener y persistencia][operations] · [Límites de DEMO y revocación][backenddocs]

Ante pérdida de habilitación, muestra inválida o atrasada, giro de pantalla, cambio de modo, página oculta, caída WSS o fallo, desarmar e invalidar órdenes pendientes. Dar prioridad a un solo intento de STOP serializado cuando haya REST y sigan vigentes sesión, catálogo de STOP y barrera de despacho; el canal WSS puede estar caído. Con diagnóstico vencido, solo una nueva lectura segura permite el intento. Conservar estados distintos para parada solicitada, aceptada y observada. Un timeout o aborto del navegador deja incierta la aceptación y no cancela la escritura del servidor. Evitar reintentos automáticos del POST y mantener desarmado ante incertidumbre. El cierre de página carece de garantía de parada. Watchdog y temporización física quedan fuera de alcance.

## Reutilización y siguiente fase

| Fuente estable 5.1 | Adaptación propuesta |
| --- | --- |
| [`js/api-client.js`][cvapi] | Validadores de IDs, esquema y filas, traducción de errores, peticiones HTTPS, salud y barrera de despacho. Mantener una interfaz de transporte apta para un adaptador de CONTROL. |
| [`js/ws-client.js`][cvws] | Ticket nuevo, subprotocolo, validación de tramas por unidad, deduplicación y reconexión limitada. Rearme explícito a cargo del controlador. |
| [`js/correlation.js`][correlation] | Búfer acotado para HTTP/WSS compatible, pendiente o ambiguo. Acoplar la evaluación a la generación vigente. |
| [`js/command-controller.js`][cvcontroller] | Patrón de generación, prioridad STOP, serialización y descarte de respuestas tardías. Extraer el filtro temporal y el arbitraje. La pausa recuperable por gestos de manos queda fuera de 5.2. |
| [`js/lab-session.js`][cvlab] | Sesión en memoria, unidad activa, caducidad y revisión de despacho y catálogo. Sustituir los requisitos de cámara por sensores, neutral y habilitación mantenida. |
| [CONTROL 4.3][controlclient] | Candidato a adaptador futuro mediante `getCommands()`, `getDispatch()` y `sendCommand(id)` con sesión explícita. El cliente 4.3 de identidad y el WSS de CONTROL sirven como referencia de integración. |

Los motores de cámara, MediaPipe, anatomía y calibración de mano pertenecen a visión. La reutilización prevista aquí es de contratos y patrones del proyecto del alumno con atribución. El árbol público de 5.1 contiene licencias de dependencias vendorizadas y carece de licencia general explícita para sus módulos propios. Para redistribuir archivos propios literalmente, usar la autorización de su titular. Los patrones y contratos se pueden reimplementar.

La siguiente fase propone una aplicación estática mobile-first en HTML5, CSS3, Bootstrap 5 y ES modules. `sensor-manager.js` invoca `requestPermission()` desde el botón cuando la API lo ofrece, registra timestamps monotónicos, verifica muestras frescas y exige modo vertical. Al desactivar, retira listeners. `orientation-engine.js` y `shake-engine.js` reciben muestras, neutral y configuración, y devuelven candidatos sin DOM ni red. El primero filtra, aplica histéresis, calcula beta y gamma respecto a un neutral estable y normaliza la diferencia circular de alpha entre −180° y 180°. El segundo proyecta aceleración lineal al eje vertical del mundo con orientación reciente, reconoce impulso y frenado como un solo gesto, suspende inclinación y rotación y exige volver a neutral. Si la aceleración lineal falta, primero validar la estimación de gravedad con muestras representativas. Si falla esa validación, desactivar sacudidas. Tratar la velocidad angular como magnitud independiente de orientación y aceleración. [DeviceOrientationEvent][orientation] · [DeviceMotionEvent][motion]

`command-controller.js` expone operaciones equivalentes a iniciar, actualizar y detener. Separa estabilidad de candidatos del arbitraje y gobierna los estados DESARMADO, LOCAL, ARMADO, ENVIANDO y ERROR. `api-client.js` y `ws-client.js` quedan detrás de adaptadores. `app.js` conecta UI y servicios, y `ui.js` presenta teléfono y ejes, brújula relativa, neutral, telemetría, controles y consola con estados independientes de sensores, API, WSS y RDS. Renderizar texto remoto con `textContent` y transmitir solamente el ID del catálogo. RDS empieza en **Sin verificar** y solo cambia con un diagnóstico comprobable. La simulación de escritorio debe quedar claramente identificada y operar en local. `config.js` concentra neutral de inclinación 10°, rotación 15°, estabilidad 250 ms, sacudida 5 m/s², ventana 100–300 ms, bloqueo 800 ms y pulso local simulado 500 ms, separado de cualquier temporización física.

El primer bloque de implementación y pruebas usa muestras sintéticas para neutral, umbrales, histéresis, ruido, alpha 359°/0°, pantalla, impulso/frenado, valores nulos y muestras atrasadas. Los dobles permiten probar permisos, fallos de red, pérdida WSS, prioridad STOP, respuestas tardías y duplicados. Luego se valida accesibilidad táctil y teclado, signos e interpretación en teléfono real y, cuando se cumplan las condiciones, HTTP/WSS en vivo. La integración futura en CONTROL compartiría un solo emisor para joystick, visión o sensores, con STOP y rearme manual al cambiar de fuente. [Integración 5.1 con CONTROL][cvintegration]

## Pendientes y alcance ejecutado

- Confirmar comprador, unidad 1 activa, catálogo efectivo (incluido STOP), despacho compatible con el ensayo y ausencia de DEMO. Contrastar HTTP y WSS con un POST manual autorizado según la [guía de Swagger y Postman](docs/preflight-manual-5.2.md).
- Verificar signos, permisos, latencia y disponibilidad de aceleración lineal en teléfono real durante la fase de pruebas.
- Esta auditoría solo ejecutó consultas públicas GET/OPTIONS y lecturas de revisiones. No hubo sesión autenticada, handshake WSS privado, movimiento ni STOP automáticos. No se modificaron AWS, RDS, Caddy, CORS, firewall, backend, CONTROL, 5.1, firmware ni hardware. No hubo migración, cambio de catálogo, cambio de permisos, publicación, push ni despliegue. Los únicos archivos creados en el directorio nuevo son este informe y la guía manual.

[backend]: https://github.com/yori7v7/vehiculo_iot_api_dev/commit/4561b8aee97587b4eb77c17bb09692e6f1ca861f
[control]: https://github.com/yori7v7/control-iot-u4/commit/bacf2f505e073ca970e1cc9531d9fc6ff265dfb6
[cvhead]: https://github.com/yori7v7/practica-5-1-cv-iot/commit/caab0fd36e6138c3e8b0c2ae34e2dd5253d9a8f8
[cvstable]: https://github.com/yori7v7/practica-5-1-cv-iot/commit/b55417a2cff9438ef970e629369bea69923bb8e3
[api]: https://100-30-4-62.nip.io/
[health]: https://100-30-4-62.nip.io/health/database
[openapi]: https://100-30-4-62.nip.io/openapi.json
[swagger]: https://100-30-4-62.nip.io/docs
[controlpages]: https://yori7v7.github.io/control-iot-u4/
[cvpages]: https://yori7v7.github.io/practica-5-1-cv-iot/
[main]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/app/main.py
[caddy]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/deploy/windows/Caddyfile
[security]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/app/platform43/security.py
[cvaudit]: https://github.com/yori7v7/practica-5-1-cv-iot/blob/caab0fd36e6138c3e8b0c2ae34e2dd5253d9a8f8/auditoria-contratos-5.1.md
[cvtests]: https://github.com/yori7v7/practica-5-1-cv-iot/blob/caab0fd36e6138c3e8b0c2ae34e2dd5253d9a8f8/docs/pruebas.md
[auth]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/app/platform43/auth.py
[operations]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/app/platform43/operations.py
[sockets]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/app/platform43/sockets.py
[errors]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/app/errors/handlers.py
[events]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/app/websocket/events.py
[publisher]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/app/websocket/publisher.py
[catalog]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/scripts/catalog43_hj2025.py
[models]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/app/platform43/models.py
[capabilities]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/app/platform43/capabilities.py
[firmware]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/firmware/Excavadora_IoT_AWS/README.md
[backenddocs]: https://github.com/yori7v7/vehiculo_iot_api_dev/blob/4561b8aee97587b4eb77c17bb09692e6f1ca861f/docs/4.3/README.md
[cvapi]: https://github.com/yori7v7/practica-5-1-cv-iot/blob/b55417a2cff9438ef970e629369bea69923bb8e3/js/api-client.js
[cvws]: https://github.com/yori7v7/practica-5-1-cv-iot/blob/b55417a2cff9438ef970e629369bea69923bb8e3/js/ws-client.js
[correlation]: https://github.com/yori7v7/practica-5-1-cv-iot/blob/b55417a2cff9438ef970e629369bea69923bb8e3/js/correlation.js
[cvcontroller]: https://github.com/yori7v7/practica-5-1-cv-iot/blob/b55417a2cff9438ef970e629369bea69923bb8e3/js/command-controller.js
[cvlab]: https://github.com/yori7v7/practica-5-1-cv-iot/blob/b55417a2cff9438ef970e629369bea69923bb8e3/js/lab-session.js
[controlclient]: https://github.com/yori7v7/control-iot-u4/blob/bacf2f505e073ca970e1cc9531d9fc6ff265dfb6/assets/js/services/ApiClient.js
[cvintegration]: https://github.com/yori7v7/practica-5-1-cv-iot/blob/caab0fd36e6138c3e8b0c2ae34e2dd5253d9a8f8/docs/integracion-control.md
[orientation]: https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent
[motion]: https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent
