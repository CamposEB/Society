-- Um voto por usuário por build. Registros anteriores continuam positivos.
ALTER TABLE builds ADD COLUMN dislikes_count INTEGER NOT NULL DEFAULT 0;
ALTER TABLE build_likes ADD COLUMN vote_value INTEGER NOT NULL DEFAULT 1
  CHECK (vote_value IN (-1, 0, 1));

