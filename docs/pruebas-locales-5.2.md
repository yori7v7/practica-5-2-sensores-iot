# Verificación local de la Actividad 5.2

**2 de diciembre de 2026** · Windows · Node 24.22.0 · npm 11.19.1 · Playwright 1.65.2 · Chrome 158.0.8127.107.

| Suite | Esperado | Observado |
| --- | --- | --- |
| Node, motor de orientación | Neutral, ocho direcciones, umbrales, histéresis, filtro, ventana de calibración, cruce de alpha, conflictos y descarte de muestras | 7 de 7 |
| Node, controlador y simulación | Estabilidad de 250 ms, admisión local mantenida, STOP, transiciones únicas, rearme manual, auxiliares, dependencias de diagonales y pulsos explícitos | 8 de 8 |
| Node, sensores | Permisos solicitados desde la activación, rechazo, APIs ausentes, fin de listeners, timestamps, caducidad y representación de datos | 5 de 5 |
| Playwright | Escritorio, móvil, teclado, puntero, dos toques, calibración, caducidad, conflictos, pérdida de visibilidad, giro de pantalla y bloqueo de red | 10 de 10 |

Se revisaron capturas de Chrome en escritorio a 1440 px, móvil a 390 px y simulación activa. La prueba de ancho pasó a 320 y 390 px sin desbordamiento horizontal, con DETENER visible en el viewport móvil de 844 px y con un objetivo de al menos 44 × 44 px. La prueba táctil de Chrome usó dos puntos simultáneos para sostener habilitación y una diagonal. La consola registró únicamente la diagonal y DETENER.

El flujo de red comprobó que DEMO_ORIGINAL se registra solo en memoria, que los únicos recursos solicitados por la página son GET del sitio local y que tanto Fetch como WebSocket quedan bloqueados por CSP. Las sondas usaron URLs ficticias de loopback. Los indicadores conservaron API bloqueada, WSS sin conexión, RDS sin verificar y HTTP sin solicitud.

Los eventos de orientación y aceleración fueron sintéticos en las pruebas del navegador. Se verificó la recepción de una lectura con gravedad y el desarme al caducar las muestras. Los permisos reales, los signos por dispositivo, el comportamiento con las señales inerciales físicas y la compatibilidad en navegadores iOS/Android quedan pendientes. La detección de sacudida real y la integración de producción quedan para intervenciones posteriores.
