-- Society MLBB — Loja de itens reais: tipo (cosmético equipável × item do
-- jogo entregue pela equipe), imagem/ícone editáveis, estoque opcional e
-- pedidos de compra resgatáveis (pendente → entregue na moderação).
-- Só acrescenta; itens antigos nascem como 'cosmetic' (comportamento atual).

ALTER TABLE shop_items ADD COLUMN item_type TEXT NOT NULL DEFAULT 'cosmetic';
-- cosmetic = equipável (frame/banner/title/badge, posse única no inventário)
-- game     = item do jogo (passe, skin, diamantes, membro): compra gera um
--            pedido em shop_orders para a equipe entregar manualmente;
--            pode ser comprado mais de uma vez.
ALTER TABLE shop_items ADD COLUMN image_url TEXT;  -- https://… ou /caminho (opcional)
ALTER TABLE shop_items ADD COLUMN icon TEXT;       -- emoji/ícone curto p/ a vitrine (opcional)
ALTER TABLE shop_items ADD COLUMN stock INTEGER;   -- NULL = ilimitado; 0 = esgotado

CREATE TABLE shop_orders (
  id TEXT PRIMARY KEY,                    -- uuid
  user_id TEXT NOT NULL REFERENCES users(id),
  item_id TEXT REFERENCES shop_items(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,                -- snapshot (item pode ser editado/excluído depois)
  price_coins INTEGER NOT NULL,           -- snapshot do preço pago
  status TEXT NOT NULL DEFAULT 'pending', -- pending|delivered
  delivery_note TEXT,                     -- nota da entrega (código/observação da equipe)
  delivered_by TEXT REFERENCES users(id),
  delivered_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_shop_orders_status ON shop_orders(status, created_at DESC);
CREATE INDEX idx_shop_orders_user ON shop_orders(user_id, created_at DESC);
