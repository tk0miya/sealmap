-- 個体は ID で識別するようになり、seals.slug を使わなくなったので削除する。
-- UNIQUE の付いた列は ALTER TABLE DROP COLUMN で消せないため、表を作り直す。
-- 本番にはまだ個体がないので、行は写さない。個体を参照している表の行も ON DELETE で消える（開発環境ではシードを入れ直す）
DROP TABLE seals;
CREATE TABLE seals (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  name_kana TEXT NOT NULL DEFAULT '',
  species_id INTEGER NOT NULL REFERENCES species (id),
  sex TEXT NOT NULL DEFAULT 'unknown' CHECK (sex IN ('male', 'female', 'unknown')),
  birth_date TEXT,
  birth_date_estimated INTEGER NOT NULL DEFAULT 0,
  birth_origin TEXT NOT NULL DEFAULT 'unknown' CHECK (birth_origin IN ('captive', 'wild', 'unknown')),
  death_date TEXT,
  father_id INTEGER REFERENCES seals (id) ON DELETE SET NULL,
  mother_id INTEGER REFERENCES seals (id) ON DELETE SET NULL,
  description TEXT NOT NULL DEFAULT '',
  sources TEXT NOT NULL DEFAULT '',
  last_verified_on TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX seals_species ON seals (species_id);
CREATE INDEX seals_father ON seals (father_id);
CREATE INDEX seals_mother ON seals (mother_id);
