# Bot de IA para Restaurantes en Cloudflare Workers

Asistente omnicanal para restaurantes sobre **Cloudflare Workers** (Hono, D1, Durable Objects SQLite-backed, Vectorize, Workers AI y AI SDK con OpenAI Chat Completions), sin Twilio ni ManyChat.

## Capacidades principales

- **Canales soportados**:
  - WhatsApp Cloud API (`GET/POST /webhooks/whatsapp` + proxy firmado de media `/webhooks/whatsapp/media/:id`).
  - Facebook Messenger e Instagram DMs (`GET/POST /webhooks/meta`).
  - Telegram (`POST /webhooks/telegram`).
  - Chat web embebible (`/widget.js`, `/web/send`, `/web/poll` con rate limit).
- **Menú / Inventario (D1 + SheetJS)**:
  - CRUD completo, búsqueda en vivo, filtro por categoría e interruptor **Disponible / Agotado** en un clic.
  - Importación/exportación de Excel (`.xlsx`/`.xls`/`.csv`) con vista previa de 10 filas, validaciones por fila y modo *reemplazar todo* o *agregar/actualizar por nombre*.
  - El bot consulta `consultarMenu` (caché 60s, invalidación inmediata al editar) y **nunca** ofrece productos con `available = 0`.
- **Flujos de restaurante**:
  - `consultarHorario`: estado abierto/cerrado según zona horaria y sedes.
  - `crearReserva`: valida fecha futura, horario de atención y cupo por franja.
  - `crearPedido`: valida disponibilidad en D1 y calcula totales exclusivamente con precios reales de D1.
  - `handoffHumano`: crea ticket, pausa el bot y notifica al dueño.
  - `buscarConocimiento`: búsqueda semántica en Cloudflare Vectorize (`@cf/baai/bge-base-en-v1.5`, 768 dims) con fallback en D1.
- **Seguridad y guardrails**:
  - Verificación `X-Hub-Signature-256` (Meta) y `X-Telegram-Bot-Api-Secret-Token` (Telegram), fail-closed (403).
  - Deduplicación por `message_id` (TTL 10 min).
  - Opt-out (`"No, gracias"`, `"ya no"`): marca `no_followup = 1` sin pausar la conversación.
  - Anti-spam (3 idénticos en últimos 5 → cooldown 1 h) y tope diario (50 turnos → descanso 12 h).
  - Página pública de privacidad (`/privacidad`) sin login.
  - **Clientes**: el agente solo puede crear o actualizar al cliente de su propia conversación (por teléfono normalizado + `conversation_id`); nunca busca ni sobrescribe por nombre. El estado nuevo/antiguo lo controla el panel, no el modelo.
  - **Borrado en cascada**: eliminar un cliente desde el panel borra sus mensajes/leads/reservas y anonimiza nombre, teléfono, dirección y notas en pedidos y conversaciones, conservando importes y productos por obligación contable.
  - **Retención**: conversaciones y mensajes se eliminan a los 12 meses; los pedidos se conservan, pero su PII se anonimiza a los 2 años. Las lecciones del bot siempre requieren aprobación humana, incluso en modo copiloto.
- **Panel `/admin`** (HTTP Basic Auth usuario `admin` + `DASHBOARD_PASSWORD`):
  - Resumen, Conversaciones (responder como humano, pausar/devolver al bot, etiquetas), Menú, Reservas, Pedidos, **Clientes** (base de clientes con indicadores, alta manual, importación/exportación Excel y registro automático al comprar), Conocimiento, Ajustes, Métricas y Costos.

---

## Planes y bloqueo de funciones

El producto se vende en tres planes. El plan es el **techo** de funciones y lo controla el proveedor
(variable/secreto `PLAN`), no el panel del restaurante:

| Plan | Incluye |
|---|---|
| `basico` | Chats, menú, pedidos a domicilio o para recoger, clientes, conocimiento, medios de pago y métricas |
| `pro` | Todo lo anterior + **Mesas** (carta QR por mesa) y **Reservas** |
| `plus` | Todo lo anterior + **Cocina Local** y **Cocina Oculta (KDS)** |

- Una sección bloqueada se ve en el menú con su badge PRO/PLUS y candado, pero al entrar muestra una
  vista bloqueada borrosa **sin datos reales**. Aplica a todos los usuarios, incluido el Super Admin.
- Las acciones (`POST`) de una sección bloqueada responden `403`, y las rutas públicas asociadas
  (`/mesa/:id`, `/cocina/*`) quedan cerradas.
- El agente solo recibe las tools y el prompt de lo que el plan incluye: sin Plan PRO no ofrece
  reservas ni pedidos en mesa, y responde que por el momento no se toman reservas.
- Los **permisos por usuario** siguen existiendo, pero solo reparten el acceso dentro de lo que el
  plan ya incluye; no pueden desbloquear una sección de un plan superior.

Para cambiar de plan: `npx wrangler secret put PLAN` con el valor `basico`, `pro` o `plus`
(o la variable `PLAN` en `wrangler.toml`). No requiere cambios de código.

---

## Instalación local y pruebas

```bash
npm install
npm run typecheck
npm test
```

---

## Despliegue paso a paso en Cloudflare

### 1. Crear base de datos D1 y actualizar `wrangler.toml`

```bash
npx wrangler login
npx wrangler d1 create restaurante-db
```

Copia el `database_id` generado en `wrangler.toml` dentro de `[[d1_databases]]`.

### 2. Aplicar esquema y menú de ejemplo

```bash
npx wrangler d1 execute restaurante-db --remote --file=src/db/schema.sql
# Opcional: cargar productos de ejemplo
npx wrangler d1 execute restaurante-db --remote --file=scripts/seed-menu.sql
```

### 3. Crear índice de Vectorize (768 dimensiones)

```bash
npx wrangler vectorize create restaurante-kb --dimensions=768 --metric=cosine
```

### 4. Cargar secretos

Nunca guardes claves en el código ni en `wrangler.toml`. Usa `wrangler secret put`:

```bash
npx wrangler secret put OPENAI_API_KEY
npx wrangler secret put DASHBOARD_PASSWORD
npx wrangler secret put APP_SECRET
npx wrangler secret put WHATSAPP_VERIFY_TOKEN
npx wrangler secret put WHATSAPP_ACCESS_TOKEN
npx wrangler secret put WHATSAPP_PHONE_NUMBER_ID
```

Opcionales según los canales/notificaciones que actives:

```bash
npx wrangler secret put META_VERIFY_TOKEN
npx wrangler secret put PAGE_ACCESS_TOKEN
npx wrangler secret put PAGE_ID
npx wrangler secret put INSTAGRAM_ACCESS_TOKEN
npx wrangler secret put TELEGRAM_BOT_TOKEN
npx wrangler secret put TELEGRAM_WEBHOOK_SECRET
npx wrangler secret put OWNER_TELEGRAM_CHAT_ID
npx wrangler secret put OWNER_WA_NUMBER
npx wrangler secret put OWNER_EMAIL
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put ANTHROPIC_API_KEY
npx wrangler secret put GOOGLE_API_KEY
```

### 5. Desplegar el Worker

```bash
npm run deploy
```

---

## Configuración de Webhooks y App Review

1. **WhatsApp Cloud API (Meta Developers)**:
   - URL de callback: `https://<TU-WORKER>.workers.dev/webhooks/whatsapp`
   - Token de verificación: el mismo valor que cargaste en `WHATSAPP_VERIFY_TOKEN`.
   - Suscribe el campo `messages`.
   - `APP_SECRET` debe ser el *App Secret* de tu app de Meta para validar `X-Hub-Signature-256` y firmar URLs de audio/imagen.
2. **Messenger e Instagram**:
   - URL de callback: `https://<TU-WORKER>.workers.dev/webhooks/meta`
   - Token de verificación: `META_VERIFY_TOKEN`.
   - Suscribe `messages` en Messenger e Instagram.
   - Para atender usuarios externos en producción, completa el **App Review** de Meta incluyendo la URL pública de privacidad: `https://<TU-WORKER>.workers.dev/privacidad`.
3. **Telegram**:
   ```bash
   curl -X POST "https://api.telegram.org/bot<TELEGRAM_BOT_TOKEN>/setWebhook" \
     -H "Content-Type: application/json" \
     -d '{"url":"https://<TU-WORKER>.workers.dev/webhooks/telegram","secret_token":"<TELEGRAM_WEBHOOK_SECRET>"}'
   ```
4. **Widget Web**:
   Agrega antes de `</body>` en tu sitio web:
   ```html
   <script src="https://<TU-WORKER>.workers.dev/widget.js" defer></script>
   ```

---

## Formato de plantilla Excel (Menú)

Columnas esperadas:

| `categoria` | `producto` | `descripcion` | `precio` | `disponible` | `notas` |
|---|---|---|---|---|---|
| Hamburguesas | Burger Clásica | Carne 150g, cheddar y salsa de la casa | 24000 | TRUE | Contiene gluten |

Puedes descargar una plantilla lista directamente desde **Panel `/admin/menu` → Descargar plantilla**.

---

## Operación y backups

- **Logs en tiempo real**: `npx wrangler tail`
- **Cron diario (`0 3 * * *` UTC)**: purga mensajes > 12 meses, envía seguimientos/encuestas si están activados y envía reporte al dueño.
- **Backup de D1**:
  ```bash
  npx wrangler d1 export restaurante-db --remote --output=backup-restaurante.sql
  ```
