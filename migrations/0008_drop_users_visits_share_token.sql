-- 訪問記録は公開プロフィールで公開するようになり、秘密の鍵の URL を使わなくなったので削除する。
-- インデックスのある列は ALTER TABLE DROP COLUMN で消せないため、先にインデックスを消す。
DROP INDEX users_visits_share_token;
ALTER TABLE users DROP COLUMN visits_share_token;
