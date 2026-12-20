-- 訪問済みの施設を JSON で公開するための URL の鍵。空なら公開しない
ALTER TABLE users ADD COLUMN visits_share_token TEXT;
CREATE UNIQUE INDEX users_visits_share_token ON users (visits_share_token) WHERE visits_share_token IS NOT NULL;
