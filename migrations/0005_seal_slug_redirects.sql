-- 個体の URL を slug から ID（/seals/<id>）に切り替えた。
-- シェアされた以前の URL（/seals/<slug>）から移れるよう、slug と個体の対応を残す
CREATE TABLE seal_slug_redirects (
  slug TEXT PRIMARY KEY,
  seal_id INTEGER NOT NULL REFERENCES seals (id) ON DELETE CASCADE
);
INSERT INTO seal_slug_redirects (slug, seal_id) SELECT slug, id FROM seals;
