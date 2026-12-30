module.exports = {
  up(db) {
    db.prepare(`
      CREATE TABLE IF NOT EXISTS workflow_callbacks (
        callback_key TEXT PRIMARY KEY,
        result TEXT,
        created_at DATETIME DEFAULT (datetime('now'))
      )
    `).run();
  }
};
