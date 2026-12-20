-- 公開する URL に使うユーザーの ID。推測できないよう、ランダムな UUID（v4）にする。
-- 番号の ID だと、順にたどって全員の訪問記録を集められてしまうため
ALTER TABLE users ADD COLUMN public_id TEXT;

-- UUID v4 の形（xxxxxxxx-xxxx-4xxx-[89ab]xxx-xxxxxxxxxxxx）に並べる
UPDATE users SET public_id =
  lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-'
  || substr('89ab', 1 + abs(random() % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))
WHERE public_id IS NULL;

CREATE UNIQUE INDEX users_public_id ON users (public_id);

-- 新しいユーザーにも発行する。アプリの登録処理に頼らず、データベースで必ず埋める
CREATE TRIGGER users_public_id_on_insert AFTER INSERT ON users WHEN NEW.public_id IS NULL
BEGIN
  UPDATE users SET public_id =
    lower(hex(randomblob(4))) || '-' || lower(hex(randomblob(2))) || '-4' || substr(lower(hex(randomblob(2))), 2) || '-'
    || substr('89ab', 1 + abs(random() % 4), 1) || substr(lower(hex(randomblob(2))), 2) || '-' || lower(hex(randomblob(6)))
  WHERE id = NEW.id;
END;
