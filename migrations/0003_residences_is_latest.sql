-- 個体ごとの最新の在籍履歴（存命ならいまの在籍、永眠なら最後の在籍）に印を付ける
ALTER TABLE residences ADD COLUMN is_latest INTEGER NOT NULL DEFAULT 0 CHECK (is_latest IN (0, 1));

UPDATE residences SET is_latest = 1
 WHERE id IN (
   SELECT (SELECT r2.id FROM residences r2 WHERE r2.seal_id = s.id
            ORDER BY r2.end_date IS NULL DESC, r2.end_date DESC, r2.start_date DESC, r2.id DESC LIMIT 1)
     FROM seals s);

CREATE UNIQUE INDEX residences_latest ON residences (seal_id) WHERE is_latest = 1;
