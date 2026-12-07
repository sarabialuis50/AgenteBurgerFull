-- Mesas de ejemplo para Burger Full
INSERT OR IGNORE INTO restaurant_tables (id, name, zone, capacity, status, notes, sort, updated_at) VALUES
  ('mesa-1', 'Mesa 1', 'Salón', 2, 'disponible', 'Cerca de la ventana', 1, 1765000000000),
  ('mesa-2', 'Mesa 2', 'Salón', 2, 'disponible', '', 2, 1765000000000),
  ('mesa-3', 'Mesa 3', 'Salón', 4, 'disponible', '', 3, 1765000000000),
  ('mesa-4', 'Mesa 4', 'Salón', 4, 'disponible', 'Apta para silla de bebé', 4, 1765000000000),
  ('terraza-1', 'Terraza 1', 'Terraza', 6, 'disponible', 'Al aire libre', 5, 1765000000000),
  ('vip-1', 'VIP 1', 'VIP', 8, 'disponible', 'Ideal para cumpleaños o grupos', 6, 1765000000000);
