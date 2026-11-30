-- 個体の登録提案で、生まれ・両親・紹介も受け付ける
-- 「この施設で生まれた」（born_here）は生まれ（birth_origin）にまとめる。
-- 提案の生まれは、個体の生まれ（飼育下・野生・不明）の「飼育下」を「この施設で」と「ほかの施設で」に分けたもの
ALTER TABLE seal_proposals ADD COLUMN birth_origin TEXT NOT NULL DEFAULT 'unknown'
  CHECK (birth_origin IN ('captive_here', 'captive', 'wild', 'unknown'));
UPDATE seal_proposals SET birth_origin = 'captive_here' WHERE born_here = 1;
ALTER TABLE seal_proposals DROP COLUMN born_here;
ALTER TABLE seal_proposals ADD COLUMN father_id INTEGER REFERENCES seals (id) ON DELETE SET NULL;
ALTER TABLE seal_proposals ADD COLUMN mother_id INTEGER REFERENCES seals (id) ON DELETE SET NULL;
ALTER TABLE seal_proposals ADD COLUMN description TEXT NOT NULL DEFAULT '';
