-- 実在の施設データ（2026-11-29〜30 調査）。根拠は各施設の公式サイトを本体とし、JAZA 飼育動物検索などで補った。
-- 出典と最終確認日は sources / last_verified_on に記録している。緯度経度は国土地理院の住所検索 API で住所から求めた。
-- 何度実行しても重複しないよう、既にある施設（slug が同じもの）は上書きしない。
INSERT OR IGNORE INTO facilities (slug, name, name_kana, kind, prefecture_code, address, lat, lng, official_url, status, description, features, sources, last_verified_on) VALUES
  ('otaru-aquarium', 'おたる水族館', 'おたるすいぞくかん', 'aquarium', 1, '北海道小樽市祝津3-303', 43.23795, 141.0083, 'https://otaru-aq.jp/', 'open', '', '', '公式 生きもの紹介 https://otaru-aq.jp/fishes/
ワモンアザラシ https://otaru-aq.jp/fishes/ringedseal
アゴヒゲアザラシ https://otaru-aq.jp/fishes/mmp-bearded
JAZA 飼育動物検索（ゴマフ・ゼニガタ東部太平洋亜種・ワモン・アゴヒゲ）', '2026-11-29'),
  ('nixe', '登別マリンパークニクス', 'のぼりべつまりんぱーくにくす', 'aquarium', 1, '北海道登別市登別東町1-22', 42.45456, 141.18254, 'https://nixe-aqua.com/', 'open', 'アザラシリングプールで展示している。', '', '公式 アトラクション https://nixe-aqua.com/attraction/
JAZA 飼育動物検索（ゼニガタ）', '2026-11-29'),
  ('muroran-aquarium', '室蘭民報みんなの水族館（市立室蘭水族館）', 'むろらんみんぽうみんなのすいぞくかん（しりつむろらんすいぞくかん）', 'aquarium', 1, '北海道室蘭市祝津町3-3-12', 42.33966, 140.94341, 'https://www.iburi.net/murosui/', 'open', '', '', '公式ブログ https://iburi.net/aquarium/?p=3081 （2026-06、アザラシプール）
種は古い公式ブログによる：ゼニガタ https://iburi.net/aquarium/?p=1713 （2018）、ゴマフ https://iburi.net/aquarium/?p=789 （2013）。現行の公式ページに種名がないため、来季の営業開始時に確認し直す', '2026-11-29'),
  ('sunpiazza-aquarium', '新さっぽろサンピアザ水族館', 'しんさっぽろさんぴあざすいぞくかん', 'aquarium', 1, '北海道札幌市厚別区厚別中央二条5-7-5', 43.03693, 141.47156, 'https://www.sunpiazza-aquarium.com/', 'open', '2階のアザラシ水槽で展示している。', '', '公式 生きもの紹介 https://www.sunpiazza-aquarium.com/fish/
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('noshappu-aquarium', '稚内市ノシャップ寒流水族館', 'わっかないしのしゃっぷかんりゅうすいぞくかん', 'aquarium', 1, '北海道稚内市ノシャップ2-2-17', 45.44886, 141.64473, 'https://www.city.wakkanai.hokkaido.jp/suizokukan/', 'open', '', '', '公式 お知らせ https://www.city.wakkanai.hokkaido.jp/suizokukan/oshirase_event/seibi2.html （2026年生まれの仔の紹介あり）', '2026-11-29'),
  ('kushiro-zoo', '釧路市動物園', 'くしろしどうぶつえん', 'zoo', 1, '北海道釧路市阿寒町下仁々志別11', 43.08034, 144.22855, 'https://www.city.kushiro.lg.jp/zoo/', 'open', '', '', '公式 動物紹介 https://www.city.kushiro.lg.jp/zoo/shoukai/1001527/1001528/1001544.html （個体紹介あり、2026-03-18 更新）
JAZA 飼育動物検索（ゼニガタ）', '2026-11-29'),
  ('obihiro-zoo', 'おびひろ動物園', 'おびひろどうぶつえん', 'zoo', 1, '北海道帯広市緑ケ丘2', 42.90155, 143.18257, 'https://www.city.obihiro.hokkaido.jp/zoo/', 'open', '', '', '公式 動物紹介 https://www.city.obihiro.hokkaido.jp/zoo/shokai/honyurui/1005305.html
動物園日記 https://www.city.obihiro.hokkaido.jp/zoo/nikki/1006708/1019079.html （2025-08、展示は3頭）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('okhotsk-tokkari-center', 'オホーツクとっかりセンター', 'おほーつくとっかりせんたー', 'other', 1, '北海道紋別市海洋公園1', 44.33834, 143.37061, 'https://www.o-tower.co.jp/tokkaricenter.html', 'open', 'アザラシの保護と野生復帰を行う施設。アザラシランドとアザラシシーパラダイスからなる。', '', '公式 アザラシランド https://www.o-tower.co.jp/sealsland.html
公式 アザラシシーパラダイス https://www.o-tower.co.jp/seaparadise.html', '2026-11-29'),
  ('asahiyama-zoo', '旭川市旭山動物園', 'あさひかわしあさひやまどうぶつえん', 'zoo', 1, '北海道旭川市東旭川町倉沼', 43.75967, 142.48675, 'https://www.city.asahikawa.hokkaido.jp/asahiyamazoo/', 'open', 'あざらし館で展示している。', '', '公式 お知らせ https://www.city.asahikawa.hokkaido.jp/asahiyamazoo/news-blog/osirase/d083639.html （2026-03、出産）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('maruyama-zoo', '札幌市円山動物園', 'さっぽろしまるやまどうぶつえん', 'zoo', 1, '北海道札幌市中央区宮ケ丘3-1', 43.05804, 141.30954, 'https://www.city.sapporo.jp/zoo/', 'open', 'ホッキョクグマ館で展示している。', '', '公式 動物紹介 https://www.city.sapporo.jp/zoo/104-l.html
公式 https://www.city.sapporo.jp/zoo/03doubutsu/03polarbearhouse/20251227polarbearpairing.html （2026-03 更新、ゴマフ展示中）
JAZA 飼育動物検索にはゼニガタもあるが、ゼニガタ「ジージー」が2025-11-04に死亡しており、ほかの個体は未確認 https://www.city.sapporo.jp/zoo/03doubutsu/03polarbearhouse/20251104gg.html', '2026-11-30'),
  ('asamushi-aquarium', '青森県営浅虫水族館', 'あおもりけんえいあさむしすいぞくかん', 'aquarium', 2, '青森県青森市浅虫字馬場山1-25', 40.89757, 140.86273, 'https://asamushi-aqua.com/', 'open', '海獣館で展示している。', '', '公式 海獣館 https://asamushi-aqua.com/area-map/330
公式 プレスリリース https://asamushi-aqua.com/news/news-release/999', '2026-11-29'),
  ('gao', '男鹿水族館GAO', 'おがすいぞくかんがお', 'aquarium', 5, '秋田県男鹿市戸賀塩浜字壺ケ沢93', 39.93821, 139.71173, 'https://www.gao-aqua.jp/', 'open', '', '', '公式 お知らせ https://www.gao-aqua.jp/news/49515.html （2026-02）
公式ブログ https://www.gao-aqua.jp/blog-category/seal
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('kamo-aquarium', '鶴岡市立加茂水族館', 'つるおかしりつかもすいぞくかん', 'aquarium', 6, '山形県鶴岡市今泉字大久保657-1', 38.76177, 139.72478, 'https://kamo-kurage.jp/', 'open', '愛称は「東北エプソンアクアリウム かもすい」。ひれあし広場でカリフォルニアアシカと一緒に展示している。', '', '公式 フロアマップ https://kamo-kurage.jp/floormap/floor04/
公式 お知らせ https://kamo-kurage.jp/oshirase/post-kurage20131/ （2025-12）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('uminomori', '仙台うみの杜水族館', 'せんだいうみのもりすいぞくかん', 'aquarium', 4, '宮城県仙台市宮城野区中野4-6', 38.26807, 140.97878, 'https://www.uminomori.jp/umino/', 'open', '', '', '公式 イベント https://www.uminomori.jp/umino/2026SEALOOK/index.html （「当館にて飼育展示している『ゴマフアザラシ』『バイカルアザラシ』」）', '2026-11-29'),
  ('aquamarine-fukushima', 'アクアマリンふくしま', 'あくあまりんふくしま', 'aquarium', 7, '福島県いわき市小名浜字辰巳町50', 36.94537, 140.90213, 'https://www.aquamarine.or.jp/', 'open', '本館3階「北の海の海獣・海鳥」で展示している。', '', '公式 生きもの紹介 https://www.aquamarine.or.jp/animals/larga-seal/ （個体紹介あり）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('aquaworld-oarai', 'アクアワールド茨城県大洗水族館', 'あくあわーるどいばらきけんおおあらいすいぞくかん', 'aquarium', 8, '茨城県東茨城郡大洗町磯浜町8252-3', 36.3241, 140.58803, 'https://www.aquaworld-oarai.com/', 'open', '', '', '公式 フロア案内 https://www.aquaworld-oarai.com/floor/zone/
公式 お知らせ https://www.aquaworld-oarai.com/2026/11/05/christmas2026/ （2026-11、展示生物にゴマフアザラシ）', '2026-11-29'),
  ('nasu-oukoku', '那須どうぶつ王国', 'なすどうぶつおうこく', 'zoo', 9, '栃木県那須郡那須町大島1042-1', 37.1311, 140.03737, 'https://nasu-oukoku.com/', 'open', 'ペンギンビレッジで展示している。', '', '公式 https://nasu-oukoku.com/?p=3856
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('tobu-zoo', '東武動物公園', 'とうぶどうぶつこうえん', 'zoo', 11, '埼玉県南埼玉郡宮代町須賀110', 36.01959, 139.71992, 'https://www.tobuzoo.com/', 'open', '', '', '公式 動物図鑑 https://www.tobuzoo.com/zoo/list/2487.html
公式 プレスリリース https://www.tobuzoo.com/fs/4/9/2/9/0/_/press_20240430.pdf （2024-04）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('kamogawa-seaworld', '鴨川シーワールド', 'かもがわしーわーるど', 'aquarium', 12, '千葉県鴨川市東町1464-18', 35.11722, 140.12245, 'https://www.kamogawa-seaworld.jp/', 'open', '「アシカ・アザラシの海」にゴマフアザラシとゼニガタアザラシ、「ポーラーアドベンチャー」にワモンアザラシがいる。', '', '公式 アシカ・アザラシの海 https://www.kamogawa-seaworld.jp/facilities/area/sealion_seal/
公式 ポーラーアドベンチャー https://www.kamogawa-seaworld.jp/facilities/area/polar_adventure/
JAZA 飼育動物検索にはアゴヒゲアザラシ（太平洋亜種）とカスピカイアザラシもあるが、公式では未確認', '2026-11-30'),
  ('ueno-zoo', '東京都恩賜上野動物園', 'とうきょうとおんしうえのどうぶつえん', 'zoo', 13, '東京都台東区上野公園9-83', 35.71588, 139.7729, 'https://www.tokyo-zoo.net/ueno/', 'open', '東園「ホッキョクグマとアザラシの海」で展示している。', '', '公式 動物図鑑 https://www.tokyo-zoo.net/ueno/encyclopedia/harbor-seal/index.html
公式 展示 https://www.tokyo-zoo.net/ueno/exhibits/polar-bear-and-seal-oceans/index.html
JAZA 飼育動物検索（ゼニガタ東部太平洋亜種）', '2026-11-29'),
  ('shinagawa-aquarium', 'しながわ水族館', 'しながわすいぞくかん', 'aquarium', 13, '東京都品川区勝島3-2-1', 35.588, 139.73695, 'https://www.aquarium.gr.jp/', 'open', 'アザラシ館にアザラシのトンネル水槽がある。', '', '公式 フロアマップ https://www.aquarium.gr.jp/floor_map
公式 アザラシショー https://www.aquarium.gr.jp/news/events/sealshow
JAZA 飼育動物検索（ゴマフ）
リニューアル計画があり、今後休館する可能性がある', '2026-11-29'),
  ('sunshine-aquarium', 'サンシャイン水族館', 'さんしゃいんすいぞくかん', 'aquarium', 13, '東京都豊島区東池袋3-1-3', 35.72784, 139.71999, 'https://sunshinecity.jp/aquarium/', 'open', '', '', '公式 生きもの紹介 https://sunshinecity.jp/aquarium/animals/azarashi.html
JAZA 飼育動物検索（バイカル）', '2026-11-29'),
  ('aqua-park-shinagawa', 'マクセル アクアパーク品川', 'まくせる あくあぱーくしながわ', 'aquarium', 13, '東京都港区高輪4-10-30', 35.62857, 139.73698, 'https://www.aqua-park.jp/', 'open', '', '', '公式 生きもの紹介 https://www.aqua-park.jp/aqua/animals/gomafuazarashi.html
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('hakkeijima-sea-paradise', '横浜・八景島シーパラダイス', 'よこはま・はっけいじましーぱらだいす', 'aquarium', 14, '神奈川県横浜市金沢区八景島', 35.33652, 139.64414, 'https://www.seaparadise.co.jp/', 'open', 'ふれあいラグーンにゼニガタアザラシ、アクアミュージアムにハイイロアザラシがいる。', '', '公式 お知らせ https://www.seaparadise.co.jp/news/2026_harborseal_event/index.html （2026-11、2026年生まれのゼニガタ2頭）
JAZA 飼育動物検索（ゼニガタ・ハイイロ）', '2026-11-29'),
  ('enoshima-aquarium', '新江ノ島水族館', 'しんえのしますいぞくかん', 'aquarium', 14, '神奈川県藤沢市片瀬海岸2-19-1', 35.31, 139.47989, 'https://www.enosui.com/', 'open', '', '', '公式 展示 https://www.enosui.com/exhibition_penguin.php', '2026-11-29'),
  ('hakone-en-aquarium', '箱根園水族館', 'はこねえんすいぞくかん', 'aquarium', 14, '神奈川県足柄下郡箱根町元箱根139', 35.21181, 139.00996, 'https://www.princehotels.co.jp/amuse/hakone-en/suizokukan/', 'open', 'アザラシ広場で、淡水のバイカルアザラシと海水のゴマフアザラシを展示している。', '', '公式 アザラシ広場 https://www.princehotels.co.jp/amuse/hakone-en/suizokukan/bikal/index.html', '2026-11-29'),
  ('marinepia-nihonkai', '新潟市水族館 マリンピア日本海', 'にいがたしすいぞくかん まりんぴあにほんかい', 'aquarium', 15, '新潟県新潟市中央区西船見町5932-445', 37.92402, 139.02815, 'https://www.marinepia.or.jp/', 'open', '', '', '公式 生物図鑑 ゴマフアザラシ https://www.marinepia.or.jp/picturebook/mammalian/entry-11351.html （展示中）
公式 生物図鑑 バイカルアザラシ https://www.marinepia.or.jp/picturebook/mammalian/entry-11665.html （展示中）
JAZA 飼育動物検索（ゴマフ・バイカル）', '2026-11-30'),
  ('umigatari', '上越市立水族博物館 うみがたり', 'じょうえつしりつすいぞくはくぶつかん うみがたり', 'aquarium', 15, '新潟県上越市五智2-15-15', 37.17326, 138.2328, 'https://www.umigatari.jp/joetsu/', 'open', '', '', '公式 生きもの紹介 https://www.umigatari.jp/joetsu/animals/gomafuazarashi/index.html
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('uozu-aquarium', '魚津水族館', 'うおづすいぞくかん', 'aquarium', 16, '富山県魚津市三ケ1390', 36.7976, 137.38812, 'https://www.uozu-aquarium.jp/', 'open', '', '', '公式 イベント https://www.uozu-aquarium.jp/event/ （アザラシお食事タイム）', '2026-11-29'),
  ('notojima-aquarium', 'のとじま水族館', 'のとじますいぞくかん', 'aquarium', 17, '石川県七尾市能登島曲町15-40', 37.13769, 136.97951, 'https://www.notoaqua.jp/', 'open', '', '', '公式 施設案内 https://www.notoaqua.jp/facility/
公式 イベント https://www.notoaqua.jp/event/ （アザラシのお食事タイム）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('ishikawa-zoo', 'いしかわ動物園', 'いしかわどうぶつえん', 'zoo', 17, '石川県能美市徳山町600', 36.43169, 136.54735, 'https://www.ishikawazoo.jp/', 'open', '', '', '公式サイトがメンテナンス中のため、種は次の資料による。
石川県 報道資料 https://www.pref.ishikawa.lg.jp/kisya/r6-1/documents/0426_10_fureaikousya.pdf （2024-04）
石川県 報道資料 https://www.pref.ishikawa.lg.jp/kisya/h29/documents/1121fureko2.pdf （2017、バイカル）
JAZA 飼育動物検索（ゴマフ・バイカル）', '2026-11-30'),
  ('echizen-matsushima-aquarium', '越前松島水族館', 'えちぜんまつしますいぞくかん', 'aquarium', 18, '福井県坂井市三国町崎74-2-3', 36.25266, 136.14671, 'https://www.echizen-aquarium.com/', 'open', '', '', '公式 アザラシプール https://www.echizen-aquarium.com/floor-guide/spot-seal_pool.html
公式 タイムスケジュール https://www.echizen-aquarium.com/information/time_schedule.html', '2026-11-29'),
  ('izu-mito-sea-paradise', '伊豆・三津シーパラダイス', 'いず・みとしーぱらだいす', 'aquarium', 22, '静岡県沼津市内浦長浜3-1', 35.01908, 138.89632, 'https://www.mitosea.com/', 'open', '', '', '公式 プレスリリース https://www.mitosea.com/press/ （2026-03、ゴマフアザラシ誕生）', '2026-11-29'),
  ('shimoda-aquarium', '下田海中水族館', 'しもだかいちゅうすいぞくかん', 'aquarium', 22, '静岡県下田市3-22-31', 34.66687, 138.94495, 'https://shimoda-aquarium.com/', 'open', 'アザラシ館で展示している。', '', '公式 生きもの紹介 https://shimoda-aquarium.com/animal/seal/ （2026-01 更新）
公式 アザラシ館 https://shimoda-aquarium.com/facility/seal-house/', '2026-11-29'),
  ('awashima-marine-park', 'あわしまマリンパーク', 'あわしままりんぱーく', 'aquarium', 22, '静岡県沼津市内浦重寺186', 35.03314, 138.88818, 'https://www.marinepark.jp/', 'open', '', '', '公式 イベント https://www.marinepark.jp/event/ （アザラシプール）
種は公式通販の記載による https://awashimamp.base.shop/items/110366070', '2026-11-29'),
  ('nihondaira-zoo', '静岡市立日本平動物園', 'しずおかしりつにほんだいらどうぶつえん', 'zoo', 22, '静岡県静岡市駿河区池田1767-6', 34.98048, 138.44045, 'https://www.nhdzoo.jp/', 'open', '猛獣館299で展示している。', '', '公式 動物紹介 https://www.nhdzoo.jp/animals/naka.php?animal_uid=658 （個体紹介あり）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('higashiyama-zoo', '東山動植物園', 'ひがしやまどうしょくぶつえん', 'zoo', 23, '愛知県名古屋市千種区東山元町3-70', 35.15345, 136.97681, 'https://www.higashiyama.city.nagoya.jp/', 'open', 'アシカ・アザラシ舎で展示している。', '', '公式 アシカ・アザラシ舎 https://www.higashiyama.city.nagoya.jp/facilities/zoo/ocean/000017.html
公式 ブログ https://www.higashiyama.city.nagoya.jp/blog/2024/03/post-4998.html （2024-03）
JAZA 飼育動物検索（ゴマフ）
2025年以降の公式の個体情報は未確認', '2026-11-30'),
  ('minamichita-beachland', '南知多ビーチランド', 'みなみちたびーちらんど', 'aquarium', 23, '愛知県知多郡美浜町奥田428-1', 34.78303, 136.87283, 'https://beachland.jp/', 'open', '', '', '公式 ビーチの仲間たち https://beachland.jp/beach-friends/
公式 お知らせ https://beachland.jp/news/10779 （2026-11、ゴマフ「わさび」来園）', '2026-11-29'),
  ('nonhoi-park', '豊橋総合動植物公園（のんほいパーク）', 'とよはしそうごうどうしょくぶつこうえん（のんほいぱーく）', 'zoo', 23, '愛知県豊橋市大岩町字大穴1-238', 34.71974, 137.43314, 'https://www.nonhoi.jp/', 'open', '極地動物館で展示している。', '', '公式 動物紹介 https://www.nonhoi.jp/animal/p4738/ （個体紹介あり）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('toba-aquarium', '鳥羽水族館', 'とばすいぞくかん', 'aquarium', 24, '三重県鳥羽市鳥羽3-3-6', 34.48377, 136.84383, 'https://aquarium.co.jp/', 'open', '', '', '公式 生きもの図鑑 https://aquarium.co.jp/picturebook/phoca-largha.html / https://aquarium.co.jp/picturebook/pusa-sibirica.html / https://aquarium.co.jp/picturebook/halichoerus-grypus.html
公式 飼育日記 https://aquarium.co.jp/diary/2026/05/76378 （2026-05）
JAZA 飼育動物検索（ゴマフ・バイカル・ハイイロ）', '2026-11-29'),
  ('ise-sea-paradise', 'ゼロ距離水族館 伊勢シーパラダイス', 'ぜろきょりすいぞくかん いせしーぱらだいす', 'aquarium', 24, '三重県伊勢市二見町江580', 34.50641, 136.79019, 'https://ise-seaparadise.com/', 'open', '', '', '公式 お知らせ https://ise-seaparadise.com/2887/ （2026-04、赤ちゃん誕生、12頭）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('lake-biwa-museum', '滋賀県立琵琶湖博物館', 'しがけんりつびわこはくぶつかん', 'other', 25, '滋賀県草津市下物町1091', 35.06243, 135.93857, 'https://www.biwahaku.jp/', 'open', '水族展示室で展示している。', '', '公式 水族展示室 https://www.biwahaku.jp/exhibition/aqua.html
2024年度年報（2025-07 発行）にバイカルアザラシの記載あり
JAZA 飼育動物検索（バイカル）', '2026-11-30'),
  ('kyoto-aquarium', '京都水族館', 'きょうとすいぞくかん', 'aquarium', 26, '京都府京都市下京区観喜寺町35-1', 34.9875, 135.74739, 'https://www.kyoto-aquarium.com/', 'open', '', '', '公式 フロア案内 https://www.kyoto-aquarium.com/about/floor/seal/
公式 コラム https://www.kyoto-aquarium.com/column/uzadns_srp6y/ （2026-09）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('kaiyukan', '海遊館', 'かいゆうかん', 'aquarium', 27, '大阪府大阪市港区海岸通1-1-10', 34.65534, 135.43074, 'https://www.kaiyukan.com/', 'open', '「モンタレー湾」水槽にゴマフアザラシ、「北極圏」水槽にワモンアザラシがいる。', '', '公式 生きもの図鑑 https://www.kaiyukan.com/connect/encyclopedia/186.html
公式 ゴマフアザラシ紹介 https://www.kaiyukan.com/connect/notes/post-166.html （2026-04、7頭の個体紹介）
公式 ワモンアザラシ https://www.kaiyukan.com/connect/notes/post-192.html （2026-06）
JAZA 飼育動物検索（ゴマフ・ワモン）', '2026-11-29'),
  ('kobe-suma-seaworld', '神戸須磨シーワールド', 'こうべすましーわーるど', 'aquarium', 28, '兵庫県神戸市須磨区若宮町1-3-5', 34.64407, 135.12868, 'https://www.kobesuma-seaworld.jp/', 'open', '', '', '公式 https://www.kobesuma-seaworld.jp/future/display/8799/ （2026-05）
個体紹介 https://www.kobesuma-seaworld.jp/future/display/2354/
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('kinosaki-marine-world', '城崎マリンワールド', 'きのさきまりんわーるど', 'aquarium', 28, '兵庫県豊岡市瀬戸1090', 35.65908, 134.8174, 'https://marineworld.hiyoriyama.co.jp/', 'open', '', '', '公式 Web魚名板 https://marineworld.hiyoriyama.co.jp/name/sz-ot/tube/ikimono-1131/
JAZA 飼育動物検索にはゼニガタもあるが、公式では未確認', '2026-11-30'),
  ('adventure-world', 'アドベンチャーワールド', 'あどべんちゃーわーるど', 'zoo', 30, '和歌山県西牟婁郡白浜町堅田2399', 33.67607, 135.37387, 'https://www.aws-s.com/', 'open', '', '', '公式 動物紹介 https://www.aws-s.com/animals/sea-animals/modal_largha_seal.html
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('dolphin-resort', 'ドルフィンリゾート', 'どるふぃんりぞーと', 'aquarium', 30, '和歌山県東牟婁郡太地町森浦703-15', 33.59815, 135.93674, 'https://dolphinresort.jp/', 'open', 'アザラシプールがある。', '', '公式 施設情報 https://dolphinresort.jp/information/
公式 プログラム https://dolphinresort.jp/program/ （アザラシのタッチ・キス体験）
種は公式で未確認', '2026-11-29'),
  ('aquas', 'しまね海洋館アクアス', 'しまねかいようかんあくあす', 'aquarium', 32, '島根県浜田市久代町1117-2', 34.95917, 132.14383, 'https://aquas.or.jp/', 'open', '', '', '公式 アザラシプール https://aquas.or.jp/friends/seal-seal-pool/ （個体紹介あり）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('shibukawa-marine-aquarium', '渋川マリン水族館（市立玉野海洋博物館）', 'しぶかわまりんすいぞくかん（しりつたまのかいようはくぶつかん）', 'aquarium', 33, '岡山県玉野市渋川2-6-1', 34.45507, 133.90576, 'https://www.city.tamano.lg.jp/site/kaihaku/', 'open', '', '', '公式 https://www.city.tamano.lg.jp/site/kaihaku/9357.html （個体紹介あり）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('miyajima-aquarium', '宮島水族館', 'みやじますいぞくかん', 'aquarium', 34, '広島県廿日市市宮島町10-3', 34.29548, 132.31508, 'https://www.miyajima-aqua.jp/', 'suspended', '愛称は「みやじマリン」。設備更新のため2026-12-01から2027-03-31まで休館する。', '', '公式パンフレット https://miyajima-aqua.jp/pdf/miyajima2603_JP.pdf （アザラシふれあいタイム）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('kaikyokan', 'しものせき水族館 海響館', 'しものせきすいぞくかん かいきょうかん', 'aquarium', 35, '山口県下関市あるかぽーと6-1', 33.95466, 130.94163, 'https://www.kaikyokan.com/', 'open', '2階のアザラシ水槽で展示している。', '', '公式 https://www.kaikyokan.com/cms/cp_sealife/20260521/ （2026-05）
公式 https://www.kaikyokan.com/cms/cp_sealife/takeruomedetou_2525/ （2026-05）', '2026-11-29'),
  ('shikoku-aquarium', '四国水族館', 'しこくすいぞくかん', 'aquarium', 37, '香川県綾歌郡宇多津町浜一番丁4', 34.31288, 133.80809, 'https://shikoku-aquarium.jp/', 'open', '「海豹の景」で展示している。', '', '公式 展示 https://shikoku-aquarium.jp/kannai/exhibition/active_field/000046/', '2026-11-29'),
  ('new-yashima-aquarium', '新屋島水族館', 'しんやしますいぞくかん', 'aquarium', 37, '香川県高松市屋島東町1785-1', 34.35741, 134.10229, 'https://r.goope.jp/new-yashima-aq', 'suspended', '2025-04-07から休館している。2027年春にリニューアルオープンの予定。休館前はゼニガタアザラシを飼育していた。', '', '公式 https://r.goope.jp/new-yashima-aq
公式ブログ https://ameblo.jp/new-yashima-aq/', '2026-11-29'),
  ('marine-world-uminonakamichi', 'マリンワールド海の中道', 'まりんわーるどうみのなかみち', 'aquarium', 40, '福岡県福岡市東区西戸崎18-28', 33.66316, 130.36548, 'https://marine-world.jp/', 'open', '', '', '公式 https://marine-world.jp/island/
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('omuta-zoo', '大牟田市動物園', 'おおむたしどうぶつえん', 'zoo', 40, '福岡県大牟田市昭和町163', 33.01905, 130.44467, 'https://omutacityzoo.org/', 'open', '', '', '公式 動物紹介 https://omutacityzoo.org/animal/?p=225 （個体紹介あり、2026-11 更新）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29'),
  ('umitamago', '大分マリーンパレス水族館「うみたまご」', 'おおいたまりーんぱれすすいぞくかん「うみたまご」', 'aquarium', 44, '大分県大分市神崎字ウト3078-22', 33.2501, 131.55464, 'https://www.umitamago.jp/', 'open', '', '', '公式 生きもの紹介 https://www.umitamago.jp/exhibition_guide/mammalian/
アゴヒゲアザラシ https://www.umitamago.jp/introduction-Beardedseal
JAZA 飼育動物検索（ゴマフ・アゴヒゲ・ハイイロ）', '2026-11-29'),
  ('io-world', 'いおワールドかごしま水族館', 'いおわーるどかごしますいぞくかん', 'aquarium', 46, '鹿児島県鹿児島市本港新町3-1', 31.59625, 130.56486, 'https://ioworld.jp/', 'open', '', '', '公式 生きもの紹介 https://ioworld.jp/guide/guide-2375-2 （個体紹介あり、2026-04 時点）
JAZA 飼育動物検索（ゴマフ）', '2026-11-29');

-- 施設が飼育している種。公式の資料で確認できた種を入れる（資料が古い場合と、JAZA にだけ載っている種は sources に注記）
WITH v (facility_slug, species_slug) AS (VALUES
  ('otaru-aquarium', 'spotted-seal'),
  ('otaru-aquarium', 'harbor-seal'),
  ('otaru-aquarium', 'ringed-seal'),
  ('otaru-aquarium', 'bearded-seal'),
  ('nixe', 'harbor-seal'),
  ('muroran-aquarium', 'harbor-seal'),
  ('muroran-aquarium', 'spotted-seal'),
  ('sunpiazza-aquarium', 'spotted-seal'),
  ('noshappu-aquarium', 'spotted-seal'),
  ('kushiro-zoo', 'harbor-seal'),
  ('obihiro-zoo', 'spotted-seal'),
  ('okhotsk-tokkari-center', 'spotted-seal'),
  ('okhotsk-tokkari-center', 'ringed-seal'),
  ('asahiyama-zoo', 'spotted-seal'),
  ('maruyama-zoo', 'spotted-seal'),
  ('asamushi-aquarium', 'spotted-seal'),
  ('asamushi-aquarium', 'harbor-seal'),
  ('gao', 'spotted-seal'),
  ('kamo-aquarium', 'spotted-seal'),
  ('uminomori', 'spotted-seal'),
  ('uminomori', 'baikal-seal'),
  ('aquamarine-fukushima', 'spotted-seal'),
  ('aquaworld-oarai', 'spotted-seal'),
  ('nasu-oukoku', 'spotted-seal'),
  ('tobu-zoo', 'spotted-seal'),
  ('kamogawa-seaworld', 'spotted-seal'),
  ('kamogawa-seaworld', 'harbor-seal'),
  ('kamogawa-seaworld', 'ringed-seal'),
  ('ueno-zoo', 'harbor-seal'),
  ('shinagawa-aquarium', 'spotted-seal'),
  ('sunshine-aquarium', 'baikal-seal'),
  ('aqua-park-shinagawa', 'spotted-seal'),
  ('hakkeijima-sea-paradise', 'harbor-seal'),
  ('hakkeijima-sea-paradise', 'grey-seal'),
  ('enoshima-aquarium', 'spotted-seal'),
  ('hakone-en-aquarium', 'baikal-seal'),
  ('hakone-en-aquarium', 'spotted-seal'),
  ('marinepia-nihonkai', 'spotted-seal'),
  ('marinepia-nihonkai', 'baikal-seal'),
  ('umigatari', 'spotted-seal'),
  ('uozu-aquarium', 'spotted-seal'),
  ('notojima-aquarium', 'spotted-seal'),
  ('ishikawa-zoo', 'spotted-seal'),
  ('ishikawa-zoo', 'baikal-seal'),
  ('echizen-matsushima-aquarium', 'spotted-seal'),
  ('izu-mito-sea-paradise', 'spotted-seal'),
  ('shimoda-aquarium', 'spotted-seal'),
  ('awashima-marine-park', 'spotted-seal'),
  ('nihondaira-zoo', 'spotted-seal'),
  ('higashiyama-zoo', 'spotted-seal'),
  ('minamichita-beachland', 'spotted-seal'),
  ('minamichita-beachland', 'baikal-seal'),
  ('nonhoi-park', 'spotted-seal'),
  ('toba-aquarium', 'spotted-seal'),
  ('toba-aquarium', 'baikal-seal'),
  ('toba-aquarium', 'grey-seal'),
  ('ise-sea-paradise', 'spotted-seal'),
  ('lake-biwa-museum', 'baikal-seal'),
  ('kyoto-aquarium', 'spotted-seal'),
  ('kaiyukan', 'spotted-seal'),
  ('kaiyukan', 'ringed-seal'),
  ('kobe-suma-seaworld', 'spotted-seal'),
  ('kinosaki-marine-world', 'spotted-seal'),
  ('adventure-world', 'spotted-seal'),
  ('aquas', 'spotted-seal'),
  ('shibukawa-marine-aquarium', 'spotted-seal'),
  ('miyajima-aquarium', 'spotted-seal'),
  ('kaikyokan', 'spotted-seal'),
  ('shikoku-aquarium', 'spotted-seal'),
  ('marine-world-uminonakamichi', 'spotted-seal'),
  ('omuta-zoo', 'spotted-seal'),
  ('umitamago', 'spotted-seal'),
  ('umitamago', 'bearded-seal'),
  ('umitamago', 'grey-seal'),
  ('io-world', 'spotted-seal')
)
INSERT OR IGNORE INTO facility_species (facility_id, species_id)
SELECT f.id, s.id FROM v
JOIN facilities f ON f.slug = v.facility_slug
JOIN species s ON s.slug = v.species_slug;
