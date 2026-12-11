# Security Summary

Se realizó una revisión integral de seguridad de **Regalo Secreto**, centrada especialmente en la subida y visualización de enlaces e imágenes en cartas de deseos, la protección de las claves PIN de recuperación, los controles de acceso del servidor y las dependencias del proyecto. Todas las funciones existentes permanecen intactas.

## Reviewed Files

| Archivo | Alcance revisado |
| --- | --- |
| `src/shared/logic.ts` | Validación de enlaces e imágenes, sanitización de texto, extracción de códigos de sala y fechas de cierre. |
| `src/components/WishLetterModal.tsx` | Captura de enlaces externos e imágenes de referencia, subida local y vista previa. |
| `src/components/RevealCardOverlay.tsx` | Presentación de enlaces e imágenes compartidas tras el sorteo. |
| `src/components/LandingPanel.tsx` | Creación de salas, ingreso de participantes y recuperación mediante PIN o enlace personal. |
| `src/components/AdminControlsPanel.tsx` | Exclusiones, retiro de participantes, generación de enlaces privados y eliminación de salas. |
| `src/components/DecorateTreePanel.tsx` y `OrnamentDetailPopover.tsx` | Personalización de adornos 3D y visualización de notas. |
| `src/utils/keepsakeMockup.ts` | Generación en Canvas 2D de la postal navideña final sin filtrar asignaciones secretas. |
| `server.ts` | Cabeceras HTTP, configuración de proxy, límites de tasa, rutas API y servidor WebSocket. |
| `src/server/store.ts` y `src/server/rateLimit.ts` | Autenticación con tokens, cifrado de PIN, aislamiento de datos privados y persistencia en Supabase/local. |
| `supabase_schema.sql` y `.env.example` | Reglas de seguridad por fila (RLS), permisos de roles y manejo de variables secretas. |
| `bun.lock` (`bun audit`) | Revisión de vulnerabilidades conocidas en los 309 paquetes instalados (0 vulnerabilidades detectadas). |

## Issues Resolved

| Riesgo detectado | Mejora implementada | Archivos actualizados |
| --- | --- | --- |
| Enlaces con credenciales incrustadas (`usuario@dominio`) o hacia redes locales/privadas (`localhost`, IPs privadas o de metadatos), puertos inusuales o caracteres ocultos de dirección de texto podían guardarse y mostrarse en la revelación. | Se reforzó `validateHttpUrl` para aceptar solo `http://` o `https://` hacia dominios públicos válidos en puertos estándar (80/443), bloqueando usuario/contraseña en la URL, IPs locales/privadas/reservadas, longitudes excesivas y caracteres de control/direccionalidad. | `src/shared/logic.ts` |
| La tarjeta de revelación y la vista previa renderizaban `wish.link` y `wish.imageUrl` sin validación en el momento de pintar en pantalla ni indicaban claramente el dominio real de destino. | Se añadieron `getSafeExternalLinkInfo` y `getSafeImageSrc` para verificar nuevamente enlaces e imágenes antes de renderizar, además de mostrar claramente el dominio real del sitio externo, política `no-referrer` y alertas cuando un enlace usa `http://` sin cifrado o caracteres internacionales (`xn--`). | `src/shared/logic.ts`, `src/components/RevealCardOverlay.tsx`, `src/components/WishLetterModal.tsx` |
| El PIN de recuperación usaba un resumen SHA-256 rápido y el endpoint de recuperación carecía de límite de intentos fallidos contra adivinación automatizada. | Se actualizó `hashRoomPin` a `scrypt` con sal aleatoria única por usuario (`verifyRoomPin` mantiene compatibilidad automática con salas existentes y las actualiza al recuperar) y se agregó limitación por ventana deslizante (`SlidingWindowRateLimiter`, respuesta HTTP `429`) en recuperación, creación, ingreso y consulta de salas, junto con `trust proxy` para leer la IP real detrás del proxy. | `src/server/store.ts`, `src/server/rateLimit.ts`, `server.ts` |
| Faltaban cabeceras adicionales de navegador, acotación de tamaño de trama en WebSocket, validación estricta de formato de fecha en sala y permisos restrictivos en archivos de respaldo local. | Se añadieron cabeceras `Content-Security-Policy`, `Permissions-Policy` y `Cross-Origin-Opener-Policy` compatibles con vista previa embebida y Three.js; límite de 4 KB por mensaje WebSocket con validación de código de sala; validación estricta `YYYY-MM-DD` para la fecha del evento; sanitización de texto en nombres y presupuestos; y permisos `0600` en archivos `.data/*.json`. | `server.ts`, `src/server/store.ts` |

## Safeguards Verified

| Protección existente verificada | Estado |
| --- | --- |
| Secretos de base de datos (`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_URL`) | Confirmado: viven únicamente en variables de entorno del servidor, nunca se envían al navegador y están excluidos de git. |
| Seguridad de base de datos en Supabase (`supabase_schema.sql`) | Confirmado: RLS activo en las 5 tablas y privilegios revocados para roles de navegador (`anon`, `authenticated`, `public`). |
| Privacidad de cartas, exclusiones y parejas del sorteo | Confirmado: las respuestas públicas y los eventos WebSocket excluyen deseos, notas, exclusiones, asignaciones y hashes de sesión o PIN. |
| Prevención de inyección de código en interfaz y postal | Confirmado: React escapa todo texto de usuario, las imágenes SVG en base64 están bloqueadas y la postal final usa Canvas 2D truncando texto sin incluir parejas. |
| Control de acceso por participante y administrador | Confirmado: las acciones sensibles exigen token Bearer válido verificado en tiempo constante y rol de administrador cuando corresponde. |
| Dependencias de terceros (`bun audit`) | Confirmado: 309 paquetes verificados sin vulnerabilidades conocidas. |

## PoC Verification

1. **Bloqueo de enlaces engañosos, locales o con secuencias ejecutables (`validateHttpUrl` + `PUT /api/rooms/:code/letter`)**
   - Intentar guardar una carta de deseos con enlaces como `javascript:alert(1)`, `https://tienda.ejemplo@atacante.com/regalo`, `http://127.0.0.1/panel`, `http://169.254.169.254/latest/meta-data/` o `https://tienda.ejemplo.com:8443/item`.
   - Resultado verificado: tanto la validación inmediata en `WishLetterModal` como el servidor en `PUT /api/rooms/:code/letter` rechazan la petición con error `400` descriptivo en español y no persisten el enlace.
2. **Visualización segura y verificación en tiempo de renderizado (`RevealCardOverlay`)**
   - Guardar un enlace legítimo (`https://tienda.ejemplo.com/productos/bufanda-lana?color=carmesi&talla=M#detalles`), ejecutar el sorteo y abrir la tarjeta de revelación.
   - Resultado verificado: el enlace se abre con `rel="noopener noreferrer"` y `referrerPolicy="no-referrer"`, y debajo del botón muestra explícitamente `Sitio externo: tienda.ejemplo.com` para que la persona confirme el dominio real antes de hacer clic. Cualquier URL o imagen inválida queda oculta automáticamente.
3. **Protección de PIN con `scrypt` y compatibilidad retroactiva (`store.ts` / `store.test.ts`)**
   - Crear una sala con PIN, verificar que el hash almacenado inicia con `scrypt:<sal>:<clave>` y que el mismo PIN produce hashes distintos en cada participante.
   - Cargar un hash SHA-256 heredado en una sala existente y ejecutar `recoverSession`: la recuperación funciona sin interrupciones y el hash en almacenamiento se actualiza automáticamente a `scrypt`.
4. **Limitación de intentos fallidos contra fuerza bruta (`POST /api/rooms/:code/recover`)**
   - Enviar 9 solicitudes consecutivas de recuperación con PIN incorrecto contra una misma sala desde la misma IP.
   - Resultado verificado: los primeros 8 intentos devuelven HTTP `401` (`El PIN de recuperación no es correcto.`) y el noveno intento es bloqueado con HTTP `429`, cabecera `Retry-After` y mensaje claro en español; una recuperación legítima exitosa restablece el contador de fallos de esa sala.
5. **Pruebas automatizadas y compilación**
   - Ejecución de `npx --yes tsx --test src/shared/logic.test.ts src/server/store.test.ts`: **18/18 pruebas aprobadas**.
   - Ejecución de `bun audit`: **0 vulnerabilidades en 309 paquetes**.
