-- ニュース：インターネット上のアザラシのニュースへのリンク。news/<年>.jsonl から年ごとに作り直す（scripts/news.ts）。
-- ユーザーデータから参照させない
CREATE TABLE news (
  id INTEGER PRIMARY KEY,
  url TEXT NOT NULL UNIQUE,
  published_on TEXT NOT NULL,
  title TEXT NOT NULL,
  source TEXT NOT NULL
);
CREATE INDEX news_published_on ON news (published_on);

CREATE TABLE news_facilities (
  news_id INTEGER NOT NULL REFERENCES news (id) ON DELETE CASCADE,
  facility_id INTEGER NOT NULL REFERENCES facilities (id) ON DELETE CASCADE,
  PRIMARY KEY (news_id, facility_id)
);
CREATE INDEX news_facilities_facility ON news_facilities (facility_id);

CREATE TABLE news_seals (
  news_id INTEGER NOT NULL REFERENCES news (id) ON DELETE CASCADE,
  seal_id INTEGER NOT NULL REFERENCES seals (id) ON DELETE CASCADE,
  PRIMARY KEY (news_id, seal_id)
);
CREATE INDEX news_seals_seal ON news_seals (seal_id);

CREATE TABLE news_species (
  news_id INTEGER NOT NULL REFERENCES news (id) ON DELETE CASCADE,
  species_id INTEGER NOT NULL REFERENCES species (id) ON DELETE CASCADE,
  PRIMARY KEY (news_id, species_id)
);

-- 年ごとに、最後に反映したファイルのハッシュ。ファイルと違う年だけを入れ直すために使う
CREATE TABLE news_sync (
  year INTEGER PRIMARY KEY,
  hash TEXT NOT NULL
);
