module.exports = {
  up(db) {
    db.prepare('ALTER TABLE settings ADD COLUMN login_refused INTEGER DEFAULT 0').run();
  }
};
