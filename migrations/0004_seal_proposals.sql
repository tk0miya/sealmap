-- 個体の登録提案。ログインユーザーが提案し、管理者が承認すると個体と在籍履歴が作られる
CREATE TABLE seal_proposals (
  id INTEGER PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  name TEXT NOT NULL,
  name_kana TEXT NOT NULL DEFAULT '',
  species_id INTEGER NOT NULL REFERENCES species (id),
  sex TEXT NOT NULL DEFAULT 'unknown' CHECK (sex IN ('male', 'female', 'unknown')),
  birth_date TEXT,
  birth_date_estimated INTEGER NOT NULL DEFAULT 0,
  facility_id INTEGER NOT NULL REFERENCES facilities (id),
  -- いまいる施設で生まれたなら 1。0 は「よそから来た」ではなく「分からない」
  born_here INTEGER NOT NULL DEFAULT 0 CHECK (born_here IN (0, 1)),
  sources TEXT NOT NULL,
  -- 提案者から管理者へのメモ（公開しない）
  note TEXT NOT NULL DEFAULT '',
  -- 却下の理由（提案者のマイページにだけ出す）
  review_note TEXT NOT NULL DEFAULT '',
  seal_id INTEGER REFERENCES seals (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  reviewed_at TEXT
);
CREATE INDEX seal_proposals_user ON seal_proposals (user_id, created_at);
CREATE INDEX seal_proposals_status ON seal_proposals (status, created_at);
