-- 図鑑データ

CREATE TABLE species (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name_ja TEXT NOT NULL,
  name_latin TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE facilities (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  name_kana TEXT NOT NULL DEFAULT '',
  kind TEXT NOT NULL DEFAULT 'aquarium' CHECK (kind IN ('aquarium', 'zoo', 'other')),
  prefecture_code INTEGER NOT NULL CHECK (prefecture_code BETWEEN 1 AND 47),
  address TEXT NOT NULL DEFAULT '',
  lat REAL,
  lng REAL,
  official_url TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'suspended', 'closed')),
  description TEXT NOT NULL DEFAULT '',
  features TEXT NOT NULL DEFAULT '',
  sources TEXT NOT NULL DEFAULT '',
  last_verified_on TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 施設が飼育している種。個体の登録とは別に持つ（個体の情報がそろっていなくても、会える種を示すため）
CREATE TABLE facility_species (
  facility_id INTEGER NOT NULL REFERENCES facilities (id) ON DELETE CASCADE,
  species_id INTEGER NOT NULL REFERENCES species (id) ON DELETE CASCADE,
  PRIMARY KEY (facility_id, species_id)
);
CREATE INDEX facility_species_species ON facility_species (species_id);

-- 日付は 'YYYY' / 'YYYY-MM' / 'YYYY-MM-DD' のいずれか（分かっている精度まで）
CREATE TABLE seals (
  id INTEGER PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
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

CREATE TABLE residences (
  id INTEGER PRIMARY KEY,
  seal_id INTEGER NOT NULL REFERENCES seals (id) ON DELETE CASCADE,
  facility_id INTEGER NOT NULL REFERENCES facilities (id),
  start_date TEXT,
  end_date TEXT,
  start_reason TEXT NOT NULL DEFAULT 'other'
    CHECK (start_reason IN ('birth', 'transfer', 'breeding_loan', 'rescue', 'other')),
  end_reason TEXT
    CHECK (end_reason IS NULL OR end_reason IN ('transfer', 'loan_end', 'death', 'release', 'other'))
);
CREATE INDEX residences_seal ON residences (seal_id);
CREATE INDEX residences_facility ON residences (facility_id);

-- ユーザー

CREATE TABLE users (
  id INTEGER PRIMARY KEY,
  google_sub TEXT NOT NULL UNIQUE,
  display_name TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  banned_at TEXT
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX sessions_user ON sessions (user_id);

CREATE TABLE seal_favorites (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  seal_id INTEGER NOT NULL REFERENCES seals (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, seal_id)
);

CREATE TABLE facility_favorites (
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  facility_id INTEGER NOT NULL REFERENCES facilities (id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (user_id, facility_id)
);

CREATE TABLE visits (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  facility_id INTEGER NOT NULL REFERENCES facilities (id),
  visited_on TEXT NOT NULL,
  memo TEXT NOT NULL DEFAULT '',
  public_comment TEXT NOT NULL DEFAULT '',
  comment_status TEXT NOT NULL DEFAULT 'published' CHECK (comment_status IN ('published', 'hidden')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX visits_user ON visits (user_id, visited_on);
CREATE INDEX visits_facility ON visits (facility_id);

-- 投稿

CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  visit_id INTEGER NOT NULL REFERENCES visits (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
  hidden_reason TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX photos_visit ON photos (visit_id);
CREATE INDEX photos_user ON photos (user_id);

CREATE TABLE photo_seals (
  photo_id TEXT NOT NULL REFERENCES photos (id) ON DELETE CASCADE,
  seal_id INTEGER NOT NULL REFERENCES seals (id) ON DELETE CASCADE,
  PRIMARY KEY (photo_id, seal_id)
);
CREATE INDEX photo_seals_seal ON photo_seals (seal_id);

CREATE TABLE seal_comments (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  seal_id INTEGER NOT NULL REFERENCES seals (id) ON DELETE CASCADE,
  visit_id INTEGER REFERENCES visits (id) ON DELETE SET NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'published' CHECK (status IN ('published', 'hidden')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX seal_comments_seal ON seal_comments (seal_id, created_at);
