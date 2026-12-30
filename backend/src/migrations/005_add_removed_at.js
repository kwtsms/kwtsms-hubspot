module.exports = {
  up(db) {
    db.prepare('ALTER TABLE oauth_tokens ADD COLUMN removed_at TEXT').run();
  }
};
