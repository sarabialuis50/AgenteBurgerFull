-- Menú de ejemplo en COP (IVA incluido)
INSERT OR IGNORE INTO menu_items (id, category, name, description, price, available, notes, sort, updated_at) VALUES
  ('burger-clasica', 'Hamburguesas', 'Burger Clásica', '150g carne de res artesanal, queso cheddar, lechuga, tomate y salsa de la casa en pan brioche', 24000, 1, 'Contiene gluten y lácteos', 1, 1765000000000),
  ('burger-doble', 'Hamburguesas', 'Burger Doble Queso', 'Doble carne smash 300g, doble cheddar, tocineta crocante y cebolla caramelizada', 32000, 1, 'Más vendida', 2, 1765000000000),
  ('burger-pollo', 'Hamburguesas', 'Crispy Chicken Burger', 'Pechuga apanada crujiente, ensalada coleslaw y miel mostaza', 26000, 1, '', 3, 1765000000000),
  ('burger-veggie', 'Hamburguesas', 'Burger Portobello Veggie', 'Hongo portobello a la parrilla, queso mozzarella, rúgula y alioli de ajo', 25000, 1, 'Vegetariana', 4, 1765000000000),
  ('papas-rusticas', 'Acompañamientos', 'Papas Rústicas', 'Porción personal de papas con cáscara y sal de romero', 9000, 1, 'Vegano', 10, 1765000000000),
  ('aros-cebolla', 'Acompañamientos', 'Aros de Cebolla', '8 aros crujientes con salsa BBQ', 11000, 1, '', 11, 1765000000000),
  ('limonada-coco', 'Bebidas', 'Limonada de Coco', 'Natural preparada al instante 400ml', 10000, 1, '', 20, 1765000000000),
  ('gaseosa-400', 'Bebidas', 'Gaseosa 400ml', 'Coca-Cola, Sprite o Quatro', 6000, 1, '', 21, 1765000000000),
  ('malteada-oreo', 'Bebidas', 'Malteada de Oreo', 'Helado de vainilla artesanal y galleta Oreo', 14000, 1, 'Contiene lácteos', 22, 1765000000000),
  ('brownie-helado', 'Postres', 'Brownie con Helado', 'Brownie tibio de chocolate semiamargo con bola de helado de vainilla', 15000, 1, 'Contiene nueces', 30, 1765000000000);
