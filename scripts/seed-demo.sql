-- Datos demo para pruebas: 5 conversaciones (una por canal) + 4 pedidos reales (Oculta y Local)
-- Idempotente: usa INSERT OR IGNORE para no duplicar si se ejecuta más de una vez.

INSERT OR IGNORE INTO conversations (id, channel, channel_user_id, display_name, started_at, last_message_at, paused_until, open_ticket_id, no_followup, metadata)
VALUES
  ('demo-conv-wa', 'whatsapp', '573104458899', 'Camila Rodríguez', (strftime('%s','now') - 3600) * 1000, (strftime('%s','now') - 300) * 1000, NULL, NULL, 0, NULL),
  ('demo-conv-fb', 'messenger', 'fb_andres_8841', 'Andrés Martínez', (strftime('%s','now') - 7200) * 1000, (strftime('%s','now') - 900) * 1000, NULL, NULL, 0, NULL),
  ('demo-conv-ig', 'instagram', 'ig_valen_torres', 'Valentina Torres', (strftime('%s','now') - 5400) * 1000, (strftime('%s','now') - 1200) * 1000, NULL, NULL, 0, NULL),
  ('demo-conv-tg', 'telegram', 'tg_sebas_9021', 'Sebastián Gómez', (strftime('%s','now') - 10800) * 1000, (strftime('%s','now') - 2400) * 1000, NULL, NULL, 0, NULL),
  ('demo-conv-web', 'web', 'web_visitor_01', 'Laura Méndez (Web)', (strftime('%s','now') - 1800) * 1000, (strftime('%s','now') - 180) * 1000, NULL, NULL, 0, NULL);

INSERT OR IGNORE INTO messages (id, conversation_id, role, content, tool_calls, model_used, input_tokens, output_tokens, created_at)
VALUES
  ('demo-msg-wa-1', 'demo-conv-wa', 'user', 'Hola! Quisiera pedir 2 Burger Doble Queso, 1 Papas Rústicas y 2 Limonadas de Coco a domicilio a Cra 15 #82-40.', NULL, NULL, 0, 0, (strftime('%s','now') - 420) * 1000),
  ('demo-msg-wa-2', 'demo-conv-wa', 'assistant', '¡Hola Camila! Con gusto 😊 Ya registré tu pedido a domicilio para Cra 15 #82-40 por $93.000. ¿Con qué medio de pago deseas cancelar (Efectivo, Nequi, Daviplata o Bold)?', NULL, 'gpt-4o-mini', 410, 85, (strftime('%s','now') - 360) * 1000),
  ('demo-msg-wa-3', 'demo-conv-wa', 'user', 'Pago por Nequi por favor.', NULL, NULL, 0, 0, (strftime('%s','now') - 300) * 1000),

  ('demo-msg-fb-1', 'demo-conv-fb', 'user', 'Hola, ¿a qué hora cierran hoy y tienen mesas disponibles para las 7 pm?', NULL, NULL, 0, 0, (strftime('%s','now') - 1020) * 1000),
  ('demo-msg-fb-2', 'demo-conv-fb', 'assistant', '¡Hola Andrés! Hoy atendemos hasta las 10:00 p. m. y tenemos mesas disponibles en Salón. Si deseas reservar, indícame cuántas personas son y tu teléfono.', NULL, 'gpt-4o-mini', 380, 72, (strftime('%s','now') - 900) * 1000),

  ('demo-msg-ig-1', 'demo-conv-ig', 'user', 'Hola! Puedo pedir una Burger Clásica y un Brownie con Helado para pasar a recoger en 20 min?', NULL, NULL, 0, 0, (strftime('%s','now') - 1350) * 1000),
  ('demo-msg-ig-2', 'demo-conv-ig', 'assistant', '¡Claro que sí Valentina! Tu pedido para recoger en el local quedó confirmado por $39.000. Te avisamos apenas esté listo en barra.', NULL, 'gpt-4o-mini', 395, 68, (strftime('%s','now') - 1200) * 1000),

  ('demo-msg-tg-1', 'demo-conv-tg', 'user', 'Buenas tardes, ¿tienen opción vegetariana?', NULL, NULL, 0, 0, (strftime('%s','now') - 2700) * 1000),
  ('demo-msg-tg-2', 'demo-conv-tg', 'assistant', '¡Hola Sebastián! Sí, tenemos la Burger Portobello Veggie ($25.000) con portobello a la parrilla, queso brie y rúgula. ¿Te gustaría pedirla?', NULL, 'gpt-4o-mini', 340, 64, (strftime('%s','now') - 2550) * 1000),
  ('demo-msg-tg-3', 'demo-conv-tg', 'user', 'Sí, envíame una con Papas Rústicas y Gaseosa 400ml a Cl 93 #11-27.', NULL, NULL, 0, 0, (strftime('%s','now') - 2400) * 1000),

  ('demo-msg-web-1', 'demo-conv-web', 'user', 'Hola, ¿qué hamburguesas recomiendan si vengo hoy con amigos?', NULL, NULL, 0, 0, (strftime('%s','now') - 240) * 1000),
  ('demo-msg-web-2', 'demo-conv-web', 'assistant', '¡Bienvenida Laura! Nuestras favoritas son la Burger Doble Queso ($32.000) y la Crispy Chicken Burger ($26.000), acompañadas de Aros de Cebolla ($11.000) o Limonada de Coco ($10.000).', NULL, 'gpt-4o-mini', 350, 70, (strftime('%s','now') - 180) * 1000);

INSERT OR IGNORE INTO orders (id, conversation_id, customer_name, customer_phone, items_json, total, delivery_type, kitchen_station, table_id, table_name, source, address, notes, status, created_at)
VALUES
  (
    'demo-ord-001',
    'demo-conv-wa',
    'Camila Rodríguez',
    '3104458899',
    '[{"menuItemId":"burger-doble","name":"Burger Doble Queso","quantity":2,"unitPrice":32000,"subtotal":64000},{"menuItemId":"papas-rusticas","name":"Papas Rústicas","quantity":1,"unitPrice":9000,"subtotal":9000},{"menuItemId":"limonada-coco","name":"Limonada de Coco","quantity":2,"unitPrice":10000,"subtotal":20000}]',
    93000,
    'domicilio',
    'cocina_oculta',
    NULL,
    NULL,
    'bot',
    'Cra 15 #82-40, Apto 402',
    'Paga con Nequi · Sin pepinillos',
    'nuevo',
    (strftime('%s','now') - 300) * 1000
  ),
  (
    'demo-ord-002',
    NULL,
    'Andrés Martínez',
    '3157782211',
    '[{"menuItemId":"burger-pollo","name":"Crispy Chicken Burger","quantity":1,"unitPrice":26000,"subtotal":26000},{"menuItemId":"aros-cebolla","name":"Aros de Cebolla","quantity":1,"unitPrice":11000,"subtotal":11000},{"menuItemId":"malteada-oreo","name":"Malteada de Oreo","quantity":1,"unitPrice":14000,"subtotal":14000}]',
    51000,
    'mesa',
    'cocina_local',
    NULL,
    'Mesa # 1',
    'qr_mesa',
    NULL,
    'Salsa BBQ aparte',
    'preparando',
    (strftime('%s','now') - 720) * 1000
  ),
  (
    'demo-ord-003',
    'demo-conv-ig',
    'Valentina Torres',
    '3209914455',
    '[{"menuItemId":"burger-clasica","name":"Burger Clásica","quantity":1,"unitPrice":24000,"subtotal":24000},{"menuItemId":"brownie-helado","name":"Brownie con Helado","quantity":1,"unitPrice":15000,"subtotal":15000}]',
    39000,
    'recoger',
    'cocina_local',
    NULL,
    NULL,
    'bot',
    NULL,
    'Recoge en 20 minutos',
    'listo',
    (strftime('%s','now') - 1200) * 1000
  ),
  (
    'demo-ord-004',
    'demo-conv-tg',
    'Sebastián Gómez',
    '3016653322',
    '[{"menuItemId":"burger-veggie","name":"Burger Portobello Veggie","quantity":1,"unitPrice":25000,"subtotal":25000},{"menuItemId":"papas-rusticas","name":"Papas Rústicas","quantity":1,"unitPrice":9000,"subtotal":9000},{"menuItemId":"gaseosa-400","name":"Gaseosa 400ml","quantity":1,"unitPrice":6000,"subtotal":6000}]',
    40000,
    'domicilio',
    'cocina_oculta',
    NULL,
    NULL,
    'bot',
    'Cl 93 #11-27, Oficina 301',
    'Entregar en recepción',
    'entregado',
    (strftime('%s','now') - 2400) * 1000
  );
