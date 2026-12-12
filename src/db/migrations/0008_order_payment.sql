-- Medio de pago elegido por el cliente al confirmar un pedido
-- (Efectivo, Nequi, Daviplata, Bre-B, Bold, etc.).
ALTER TABLE orders ADD COLUMN payment_method TEXT;
