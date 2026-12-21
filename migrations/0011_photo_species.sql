-- 写真に直接付けた種。どの子か分からないが、種は分かる写真のため。
-- 同じ種の個体が写っている子として付いているときは持たない（写真の種は、写っている個体の種と合わせて求める）
CREATE TABLE photo_species (
  photo_id TEXT NOT NULL REFERENCES photos (id) ON DELETE CASCADE,
  species_id INTEGER NOT NULL REFERENCES species (id) ON DELETE CASCADE,
  PRIMARY KEY (photo_id, species_id)
);
CREATE INDEX photo_species_species ON photo_species (species_id);
