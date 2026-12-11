# Preflight manual 5.2 · Swagger y Postman

> Histórico. Procedimiento de observación REST y WSS de la práctica independiente, con el hardware desconectado. Para operar la unidad física en 5.4, consulta [CONTROL](https://github.com/yori7v7/control-iot-u4#usar-el-producto).

Este procedimiento opcional propone un único **DETENER** desde Swagger con Postman como observador independiente. El resultado esperado es un HTTP 200 y una trama WSS compatible de la unidad 1. El flujo se confirmó mediante 5.2 y CONTROL. El ensayo con Swagger y Postman quedó sin confirmar.

## 1. Consultar el catálogo efectivo en Swagger

1. Confirma que el HJ2025-1D y su dispositivo de control están físicamente desconectados. Coordina una ventana de prueba sin otros emisores en CONTROL, 5.1, Swagger o Postman, y confirma que no hay una DEMO programada en ejecución.
2. Abre [Swagger de producción](https://100-30-4-62.nip.io/docs). En `POST /plataforma/sesion`, usa **Try it out** e introduce el correo y la contraseña del comprador directamente en el formulario JSON de esa sesión. Espera HTTP 200 y `rol: "usuario"`. En **Authorize → HTTPBearer**, pega solo el valor de `token` en el diálogo; Swagger agrega el prefijo Bearer. Usa los valores sensibles únicamente durante el ensayo. Evita grabar la pantalla, copiar el cURL generado, exportar solicitudes o enviar credenciales por chat.
3. Ejecuta `GET /plataforma/vehiculos` y confirma que incluye ID 1. En `GET /plataforma/vehiculos/{vehicle}`, indica `vehicle = 1` y coteja nombre, modelo y `activo: true` con el inventario conocido RC-IOT-001. La ficha expone `nombre` y `modelo`; la serie se conoce por el inventario oficial.
4. Ejecuta `GET /plataforma/vehiculos/{vehicle}/comandos` con `vehicle = 1`. Anota `codigo`, `nombre`, `id_comando` y `activo` de las filas de esa unidad. Ubica la fila activa `codigo: 0`, `nombre: "DETENER"` y su ID positivo. Conserva el orden de la respuesta para el cotejo siguiente. La omisión del código 64 es esperada en el escenario desconectado. Si faltan otros comandos, registra cuáles sin cambiar permisos.
5. Ejecuta `GET /plataforma/vehiculos/{vehicle}/despacho` con `vehicle = 1`. Verifica `estado: "inhibido"` o `"sin_dispositivo"`, `demo_original: false` y `demo_original_pendiente: false`. Compara `revision_comandos` con los IDs de la lista de catálogo, unidos por comas en el orden devuelto. Si falta DETENER, cambia la revisión o el despacho devuelve un estado distinto, deja pendiente el POST.

## 2. Conectar el observador en Postman Desktop

1. En **New → WebSocket**, abre una solicitud temporal en modo WebSocket sin Socket.IO. Escribe `wss://100-30-4-62.nip.io/plataforma/ws/vehiculos/1`. Mantén habilitada la validación TLS. Prepara en **Headers** `Origin: https://yori7v7.github.io` y `Sec-WebSocket-Protocol: iot43, <ticket-del-observador>`.
2. Desde Swagger solicita `POST /plataforma/vehiculos/{vehicle}/ticket` para `vehicle = 1`, con el bearer ya autorizado y cuerpo vacío. Espera 201 y toma únicamente el valor de `ticket` de la respuesta. Este ticket es exclusivo para la conexión de Postman. El websocket no requiere pegar el bearer ni añadir parámetros a la URL.
3. Sustituye el marcador del encabezado por el ticket temporal y pulsa **Connect** dentro de 20 segundos. Verifica conexión exitosa y protocolo negociado `iot43` en el upgrade si la versión de Postman muestra los encabezados de respuesta. Confirma el primer mensaje `tipo_evento: "estado_actual"` e `id_vehiculo: 1`. Mantén Postman a la escucha, sin enviar mensajes de aplicación. Para reconectar, solicita un ticket nuevo desde Swagger.

Este procedimiento usa una sesión de comprador en Swagger para autorizar un ticket dedicado a un observador en un cliente distinto. La independencia es del canal de observación. [Configuración de WebSocket en Postman](https://learning.postman.com/docs/use/send-requests/protocols/websocket/create-a-websocket-request/) · [Encabezados de WebSocket](https://learning.postman.com/latest-v-12/docs/use/send-requests/protocols/websocket/add-details-websocket) · [Procedimiento previo de 5.1](https://github.com/yori7v7/practica-5-1-cv-iot/blob/caab0fd36e6138c3e8b0c2ae34e2dd5253d9a8f8/docs/integracion-control.md#observador-wss-independiente)

## 3. Ejecutar y observar un único POST autorizado

1. Con Postman ya escuchando, deja abiertas las operaciones de despacho y movimiento en Swagger. Prepara `POST /plataforma/vehiculos/{vehicle}/movimientos` para `vehicle = 1`. En el cuerpo escribe `{"id_comando": ID_CATALOGADO_DE_DETENER}`, sustituyendo el marcador por el entero de la fila obtenida en el paso 1.4. El código 0 identifica la acción en el catálogo.
2. Justo antes de enviar, repite `GET /plataforma/vehiculos/1/despacho` y verifica otra vez el estado seguro, ambos indicadores de DEMO en falso y la revisión idéntica. Ejecuta el POST una vez mientras ese diagnóstico siga reciente, dentro de 8 s según la barrera de referencia. Si cambian las condiciones, detén el ensayo.
3. En Swagger, espera HTTP 200 con `resultado: "ok"`, `id_vehiculo: 1`, el ID enviado, `comando: "DETENER"`, `codigo: 0`, `fecha_actualizacion`, `conectado: false` y `origen: "API"`.
4. En Postman, identifica `tipo_evento: "movimiento"`. Compara vehículo, ID, código, nombre, origen y `conectado` con el HTTP. Coteja `timestamp` con `fecha_actualizacion`. Apunta `id_evento` del WSS. La trama puede aparecer antes de que Swagger muestre el HTTP. La instantánea inicial queda fuera de este cotejo.
5. Ante un timeout, desconexión o falta de coincidencia, registra los resultados por separado y deja la aceptación o el evento como inciertos según la evidencia. Evita reenviar automáticamente. Ante 401, 404, 409, 422 o 503, registra el código, el paso y el detalle saneado. Si hay varias tramas compatibles, deja la correlación como ambigua.
6. Cierra la conexión de Postman. En Swagger, ejecuta `DELETE /plataforma/sesion` con el bearer y comprueba HTTP 204. Limpia la autorización de Swagger y los valores temporales de Postman. Recorta las evidencias para mostrar solo campos de prueba y excluir contraseña, bearer y ticket.

## Registro de evidencia

| Comprobación | Esperado | Observado mediante Swagger/Postman |
| --- | --- | --- |
| Inicio y acceso | HTTP 200, rol usuario, unidad 1 activa | Sin evidencia de este ensayo |
| Catálogo | Filas activas de unidad 1, ID de DETENER y revisión coherente | Sin evidencia de este ensayo |
| Despacho | Estado seguro y ambos flags de DEMO en falso | Sin evidencia de este ensayo |
| Observador | Ticket 201, upgrade WSS e instantánea de unidad 1 | Sin evidencia de este ensayo |
| POST | HTTP 200 de DETENER con ID de la fila efectiva | Sin evidencia de este ensayo |
| Evento | Una trama compatible con los datos del HTTP y un `id_evento` WSS | Sin evidencia de este ensayo |
| Cierre | Socket cerrado y revocación HTTP 204 | Sin evidencia de este ensayo |

En el registro final incluye fecha y zona horaria, versión de Postman, catálogo saneado de la unidad, estado de despacho, código HTTP y campos de comparación WSS. La evidencia queda limitada a aceptación y observación lógica.
