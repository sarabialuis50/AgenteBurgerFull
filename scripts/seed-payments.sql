-- Medios de pago Colombia (desactivados por defecto hasta configurar número/QR)
INSERT OR IGNORE INTO payment_methods (id, slug, name, account_label, account_number, holder_name, instructions, qr_data_url, enabled, accent_color, sort, updated_at) VALUES
  ('pm-nequi', 'nequi', 'Nequi', 'Número Nequi', '', '', 'Transfiere a este número Nequi o escanea el código QR y envíanos el comprobante por este chat.', NULL, 0, '#DA0081', 1, 1765000000000),
  ('pm-daviplata', 'daviplata', 'Daviplata', 'Número Daviplata', '', '', 'Transfiere a este número Daviplata o escanea el código QR y envíanos el comprobante.', NULL, 0, '#ED1C27', 2, 1765000000000),
  ('pm-breb', 'breb', 'Bre-B', 'Llave Bre-B (celular, correo o código)', '', '', 'Paga al instante usando nuestra llave Bre-B o escanea el QR y compártenos el comprobante.', NULL, 0, '#00A859', 3, 1765000000000),
  ('pm-ahorro', 'cuenta-ahorro', 'Cuentas de Ahorro', 'Banco y Número de cuenta', '', '', 'Realiza transferencia a la cuenta de ahorros indicada y envíanos el soporte de pago.', NULL, 0, '#2563EB', 4, 1765000000000),
  ('pm-bold', 'bold', 'Bold', 'Link de pago / Datáfono Bold', '', '', 'Paga con tarjeta débito/crédito a través del link Bold o QR y compártenos el comprobante.', NULL, 0, '#FF2947', 5, 1765000000000),
  ('pm-paypal', 'paypal', 'PayPal', 'Usuario / Link PayPal', '', '', 'Envía tu pago vía PayPal y compártenos el comprobante por este medio.', NULL, 0, '#0070BA', 6, 1765000000000);
