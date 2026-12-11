# Fase 4 · REST y WSS en laboratorio

> Histórico. Este registro corresponde al ensayo de 5.2 con despacho seguro. El producto final usa el visor compartido y realiza el control físico sensorial desde CONTROL universal. [Alcance y revisiones](../README.md#integración-final-con-control-54)

El mapeo sensorial se aprobó en `331a6f0`. La integración se publicó por HTTPS en `c8844e8` mediante GitHub Pages desde `main`.

## Referencias y arquitectura

Se verificaron las puntas oficiales del backend (`4561b8a`), CONTROL (`bacf2f5`) y 5.1 (`caab0fd`). Se cotejaron las rutas, el alcance del comprador, la revisión del catálogo, la revocación y el formato de eventos con el código oficial y la auditoría 5.2. Los módulos de 5.1 se leyeron por el objeto Git estable `b55417a`. [Auditoría 5.2](../auditoria-contratos-5.2.md) · [Backend oficial](https://github.com/yori7v7/vehiculo_iot_api_dev/tree/4561b8aee97587b4eb77c17bb09692e6f1ca861f/app/platform43) · [Referencia 5.1](https://github.com/yori7v7/practica-5-1-cv-iot/tree/b55417a2cff9438ef970e629369bea69923bb8e3/js)

- `api-client.js`, `ws-client.js` y `correlation.js` reutilizan la validación REST, los tickets con reconexión y el cotejo HTTP/WSS de 5.1. REST usa solo HTTPS. WSS solo recibe, ofrece `iot43` y un ticket nuevo por conexión y valida el subprotocolo negociado.
- `lab-session.js` adapta la sesión de 5.1 al comprador, la unidad 1, catálogo, despacho y servicios de 5.2. La prueba exige una instantánea WSS con señal desconectada y confirmación expresa de hardware desconectado. El bearer vive en memoria y el ticket se usa de inmediato. El panel limpia correo y contraseña al enviar el formulario.
- `remote-control.js` adapta la serialización y las generaciones del controlador 5.1. El armado de cámara de `arming-window.js` sirve de referencia para requerir una acción deliberada y evidencia vigente. La habilitación mantenida, el neutral y la estabilidad del controlador sensorial existente cumplen esa función en 5.2.
- `connection-panel.js` distingue modo, solicitud, aceptación y evento. El catálogo efectivo coteja unidad, código, nombre, ID y cardinales de cada diagonal. Solo se envía `{ "id_comando": ID_EFECTIVO }`. El código 64 queda en local.

Antes de cada POST se consulta el despacho. Se admiten `inhibido` y `sin_dispositivo` con ambos indicadores DEMO en falso, catálogo cotejado y DETENER válido. La ventana de vigencia es de 8 s. En modo remoto se renueva a partir de 4 s. Ante una transición ocupada, se descarta la orden y se desarma. DETENER invalida resultados tardíos, espera la solicitud en curso y usa REST si todavía cumple la barrera, incluso tras perder WSS. Un fallo o un timeout pueden dejar el resultado incierto. La web carece de confirmación de actuación y el cierre de página no garantiza que una petición llegue.

La correlación considera ID, vehículo, código, nombre, origen, fecha del servidor y estado de conexión. Admite WSS antes del HTTP y distingue coincidencia compatible, ambigua y sin verificar. Una coincidencia describe el registro lógico. Los campos se muestran como texto.

## Revisión local

```powershell
git switch fase-4-integracion
npm.cmd ci
npm.cmd start
```

Abre el laboratorio en otra pestaña. Comprueba servicios, inicia sesión como `comprador@example.test` con texto ficticio, confirma la condición del laboratorio, activa y calibra el simulador, selecciona modo remoto y mantén `H` desde neutral. Prueba los deslizadores y los controles táctiles. La aceptación y el evento aparecen en el panel. El simulador únicamente puede usar el adaptador remoto ficticio de loopback. [Abrir el laboratorio](http://127.0.0.1:4173/practica-5-2-sensores-iot/?laboratorio=1)

```powershell
npm.cmd test
npm.cmd run test:browser
```

Pasaron 75 de 75 pruebas de Node y 47 de 47 de Playwright en Chrome. Se conservaron las 111 pruebas de `331a6f0` y se añadieron nueve de Node y dos de navegador. Los dobles comprobaron autorización, catálogo y despacho, salud, timeout, JSON inválido, 401, caducidad, tickets de reconexión, STOP serializado, respuesta tardía, correlación ambigua y recuperación manual. Desde el panel se comprobaron las ocho direcciones, auxiliares, DEMO local, pérdida de orientación y ausencia de tráfico externo. Toda la evidencia de transporte se obtuvo con servicios simulados.

## Procedimiento para repetir la verificación

1. En una ventana autorizada por el usuario, con el backend ya disponible y el hardware desconectado, realiza el [preflight de Swagger y Postman](preflight-manual-5.2.md). Coteja la titularidad de la unidad 1, el catálogo efectivo y el ID activo de DETENER. Exige despacho seguro, flags DEMO en falso y revisión idéntica.
2. Abre Postman como observador con un ticket independiente. Verifica la instantánea de la unidad 1. Ejecuta un solo POST de DETENER desde Swagger y registra el HTTP y la trama WSS compatible. Revoca la sesión de Swagger al finalizar. No repitas un POST cuyo resultado sea incierto.
3. En la publicación HTTPS también puedes realizar el preflight desde 5.2 y CONTROL. Abre CONTROL como comprador observador y 5.2 con su propia sesión. Confirma la API, el catálogo, el despacho y ambos canales WSS. Si iniciar la segunda sesión invalida la primera, detén esa demostración.
4. En 5.2, confirma hardware desconectado, activa sensores, calibra y selecciona modo remoto desde neutral. Pulsa DETENER una vez y coteja el HTTP y el evento observado en ambos canales WSS antes de probar otra transición. Comprueba DETENER al soltar la habilitación. No uses CONTROL como segundo emisor.

## Validación humana y cierre

El usuario confirmó desde un Xiaomi POCO F3 el funcionamiento de la publicación HTTPS `c8844e8`, incluida la autenticación del comprador, la conexión con AWS, el diagnóstico RDS, el envío por REST y la recepción por WSS. Las órdenes también aparecieron en el monitoreo de CONTROL desde la computadora. El hardware permaneció desconectado. La evidencia corresponde a aceptación y observación lógica.

Los perfiles experimentales de sacudidas no consiguieron reconocimiento físico satisfactorio. El usuario reportó dificultades para accionar los botones táctiles mientras sostenía la habilitación. DEMO_ORIGINAL permanece exclusivamente local. La observación independiente mediante Postman quedó sin confirmar.

El mapa definitivo usa inclinación para las ocho direcciones, neutral para DETENER y giros de volante izquierdo y derecho para LUCES y CLAXON. VELOCIDAD se acciona por botón y CLAXON tiene respaldo táctil.

Tras la suite de integración se aprobaron 75 pruebas de Node y 13 de Playwright en `a453d76`. Para publicar `c8844e8` se aprobaron nueve pruebas focalizadas de transporte y una de Playwright de DETENER manual como primer POST. Son ejecuciones separadas con cobertura compartida.
