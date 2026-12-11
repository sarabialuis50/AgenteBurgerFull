import type { RestaurantConfig } from "../config";

export function escapeHtml(str: string | number | null | undefined): string {
  const s = String(str ?? "");
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function renderPrivacyPage(cfg: RestaurantConfig): string {
  const name = escapeHtml(cfg.restaurantName);
  const email = escapeHtml(cfg.privacyEmail);
  const phone = escapeHtml(cfg.phone);
  const address = escapeHtml(cfg.address);

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Política de Privacidad · ${name}</title>
  <style>
    body { font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; max-width: 760px; margin: 40px auto; padding: 0 20px; line-height: 1.65; color: #1f2328; background: #fff; }
    h1 { font-size: 26px; margin-bottom: 4px; }
    h2 { font-size: 18px; margin-top: 28px; }
    p, li { font-size: 15px; }
    .muted { color: #6b7280; font-size: 13px; }
    a { color: #0f62fe; }
    .box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 14px 18px; margin: 18px 0; }
  </style>
</head>
<body>
  <h1>Política de privacidad</h1>
  <p class="muted">${name} · Última actualización: diciembre de 2026</p>

  <div class="box">
    <strong>Responsable del tratamiento:</strong> ${name}<br>
    <strong>Dirección:</strong> ${address}<br>
    <strong>Teléfono:</strong> ${phone}<br>
    <strong>Correo de contacto y eliminación de datos:</strong> <a href="mailto:${email}">${email}</a>
  </div>

  <h2>1. Datos que recopilamos</h2>
  <p>Cuando nos escribes a través de WhatsApp, Facebook Messenger, Instagram, Telegram o nuestro chat web, tratamos únicamente los datos necesarios para atender tu solicitud:</p>
  <ul>
    <li>Nombre de perfil público e identificador del canal de mensajería.</li>
    <li>Número de teléfono o dirección de entrega cuando realizas una reserva o pedido.</li>
    <li>Contenido de los mensajes que envías (texto, notas de voz o imágenes).</li>
  </ul>

  <h2>2. Finalidad del tratamiento</h2>
  <p>Usamos tus datos exclusivamente para responder consultas sobre el menú y horarios, gestionar reservas de mesa, procesar pedidos para recoger o domicilio, y brindarte atención personalizada mediante un agente humano cuando lo solicites.</p>

  <h2>3. Inteligencia artificial</h2>
  <p>Nuestro asistente automatizado utiliza proveedores de modelos de lenguaje para interpretar tu mensaje y consultar en tiempo real la disponibilidad del menú, horarios y reservas. No utilizamos tus conversaciones para entrenar modelos propios ni vendemos tu información a terceros.</p>

  <h2>4. Conservación de datos</h2>
  <p>Conservamos el historial de conversaciones y mensajes por un máximo de 12 meses, tras los cuales se eliminan automáticamente mediante purga programada. Los pedidos se conservan por obligaciones contables y fiscales, pero a los 2 años se anonimizan el nombre, teléfono, dirección y notas; los productos, importes y fechas se mantienen sin datos personales.</p>

  <h2>5. Opt-out y eliminación de datos</h2>
  <p>Puedes detener los mensajes automáticos en cualquier momento escribiendo <strong>"No, gracias"</strong> o <strong>"Ya no"</strong>. Para solicitar el acceso, rectificación o eliminación completa de tus datos, escribe a <a href="mailto:${email}">${email}</a> indicando tu número o usuario del canal. Al eliminar un cliente se borran sus mensajes, leads y reservas, y se anonimizan sus datos en pedidos y conversaciones, conservando únicamente los importes y productos exigidos por la ley.</p>
</body>
</html>`;
}
