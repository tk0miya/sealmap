-- ローカル開発用のサンプルデータ。施設名・個体名はすべて架空。
INSERT INTO facilities (id, slug, name, name_kana, kind, prefecture_code, address, lat, lng, official_url, description, features, sources, last_verified_on) VALUES
  (1, 'ryuhyo-no-oka', '流氷の丘水族館', 'りゅうひょうのおかすいぞくかん', 'aquarium', 1, '北海道（架空）', 43.9, 144.2, 'https://example.com', '流氷の海を再現したプールで、4種のアザラシが暮らす。', '屋外プール、水中窓', '公式ブログ https://example.com/blog', '2026-11-20'),
  (2, 'kita-misaki', '北のみさき海洋館', 'きたのみさきかいようかん', 'aquarium', 1, '北海道（架空）', 43.2, 141.0, 'https://example.com', '岬の地形を生かした屋外プールで、ゴマフアザラシとゼニガタアザラシを飼育。', '屋外プール、水中窓', '公式サイト お知らせ https://example.com/news', '2026-10-28'),
  (3, 'shirakaba', 'しらかば動物園', 'しらかばどうぶつえん', 'zoo', 1, '北海道（架空）', 43.8, 142.4, '', '', '', '', '2026-09-15'),
  (4, 'shiokaze', 'しおかぜ水族館', 'しおかぜすいぞくかん', 'aquarium', 4, '宮城県（架空）', 38.3, 141.0, '', '', '', '', '2026-11-12'),
  (5, 'minato-sea-park', 'みなとシーパーク', 'みなとしーぱーく', 'aquarium', 14, '神奈川県（架空）', 35.4, 139.6, '', '新しいアザラシプールが公開された。', '水中トンネル', '', '2026-11-03'),
  (6, 'setoumi', '瀬戸うみ水族館', 'せとうみすいぞくかん', 'aquarium', 27, '大阪府（架空）', 34.6, 135.3, '', '', '', '', '2026-11-12'),
  (7, 'minami-misaki', '南の岬アクアリウム', 'みなみのみさきあくありうむ', 'aquarium', 46, '鹿児島県（架空）', 31.6, 130.5, '', '', '', '', '2026-04-08'),
  (8, 'kamome-hama', 'かもめ浜水族館', 'かもめはますいぞくかん', 'aquarium', 12, '千葉県（架空）', 35.0, 140.1, '', '個体の情報がまだ登録されていない施設の例。', '', '', NULL);

-- 施設が飼育している種（個体の登録とは別に持つ）。瀬戸うみのワモン、かもめ浜は個体が未登録
INSERT INTO facility_species (facility_id, species_id) VALUES
  (1, 1), (1, 4), (2, 1), (2, 2), (3, 3), (4, 6), (5, 2), (5, 5), (6, 1), (6, 3), (7, 1), (8, 1), (8, 2);

INSERT INTO seals (id, slug, name, name_kana, species_id, sex, birth_date, birth_date_estimated, birth_origin, death_date, father_id, mother_id, description) VALUES
  (1, 'gomakichi', 'ゴマ吉', 'ごまきち', 1, 'male', '2014-11-29', 0, 'captive', NULL, NULL, NULL, '大きな体と太い首。 群れのリーダー格。'),
  (2, 'fubuki', 'ふぶき', 'ふぶき', 1, 'female', '2012', 1, 'wild', NULL, NULL, NULL, ''),
  (3, 'mizore', 'みぞれ', 'みぞれ', 1, 'female', '2019-04-12', 0, 'captive', NULL, 1, 2, '鼻先に白い斑点。右の後ろひれに小さな切れ込み。 おっとりしていて、水中窓の前で寝ていることが多い。'),
  (4, 'tsurara', 'つらら', 'つらら', 1, 'female', '2021-05-01', 0, 'captive', NULL, 1, 2, ''),
  (5, 'yukimaru', 'ゆきまる', 'ゆきまる', 1, 'male', '2011-03-20', 0, 'captive', NULL, NULL, NULL, ''),
  (6, 'arare', 'あられ', 'あられ', 1, 'female', '2024-03-02', 0, 'captive', NULL, 5, 3, ''),
  (7, 'kohaku', 'こはく', 'こはく', 1, 'male', '2026-03-14', 0, 'captive', NULL, 5, 3, ''),
  (8, 'namihei', 'なみへい', 'なみへい', 2, 'male', '2015-06', 0, 'captive', NULL, NULL, NULL, '濃い色の体。'),
  (9, 'umi', 'うみ', 'うみ', 2, 'female', '1994', 1, 'wild', '2026-10-28', NULL, NULL, ''),
  (10, 'popura', 'ぽぷら', 'ぽぷら', 3, 'female', '2021-11-29', 0, 'captive', NULL, NULL, NULL, ''),
  (11, 'higejii', 'ひげじい', 'ひげじい', 4, 'male', '2008', 1, 'wild', NULL, NULL, NULL, '長い白いひげ。'),
  (12, 'marimo', 'まりも', 'まりも', 5, 'female', '2020-06-05', 0, 'captive', NULL, NULL, NULL, ''),
  (13, 'konbu', 'こんぶ', 'こんぶ', 1, 'male', '2017-02-10', 0, 'captive', NULL, NULL, NULL, ''),
  (14, 'nagisa', 'なぎさ', 'なぎさ', 2, 'female', '2017-11-29', 0, 'captive', NULL, NULL, NULL, ''),
  (15, 'shiro', 'しろ', 'しろ', 6, 'male', '2016', 1, 'captive', NULL, NULL, NULL, ''),
  (16, 'sango', 'さんご', 'さんご', 1, 'female', '2018-07-07', 0, 'captive', NULL, NULL, NULL, '');

INSERT INTO residences (seal_id, facility_id, start_date, end_date, start_reason, end_reason) VALUES
  (1, 1, '2014-11-29', NULL, 'birth', NULL),
  (2, 1, '2013-03', NULL, 'rescue', NULL),
  (3, 1, '2019-04-12', '2022-10-05', 'birth', 'transfer'),
  (3, 2, '2022-10-05', NULL, 'breeding_loan', NULL),
  (4, 1, '2021-05-01', '2024-09', 'birth', 'transfer'),
  (4, 6, '2024-09', NULL, 'transfer', NULL),
  (5, 2, NULL, NULL, 'other', NULL),
  (6, 2, '2024-03-02', NULL, 'birth', NULL),
  (7, 2, '2026-03-14', NULL, 'birth', NULL),
  (8, 2, NULL, NULL, 'other', NULL),
  (9, 2, NULL, '2026-10-28', 'rescue', 'death'),
  (10, 3, NULL, NULL, 'other', NULL),
  (11, 1, NULL, NULL, 'rescue', NULL),
  (12, 5, NULL, NULL, 'other', NULL),
  (13, 2, '2017-02-10', '2023-04', 'birth', 'transfer'),
  (13, 4, '2023-04', '2026-11-12', 'transfer', 'transfer'),
  (13, 6, '2026-11-12', NULL, 'breeding_loan', NULL),
  (14, 5, NULL, NULL, 'other', NULL),
  (15, 4, NULL, NULL, 'other', NULL),
  (16, 7, NULL, NULL, 'other', NULL);

-- 個体ごとの最新の在籍履歴に印を付ける
UPDATE residences SET is_latest = 1
 WHERE id IN (
   SELECT (SELECT r2.id FROM residences r2 WHERE r2.seal_id = s.id
            ORDER BY r2.end_date IS NULL DESC, r2.end_date DESC, r2.start_date DESC, r2.id DESC LIMIT 1)
     FROM seals s);
