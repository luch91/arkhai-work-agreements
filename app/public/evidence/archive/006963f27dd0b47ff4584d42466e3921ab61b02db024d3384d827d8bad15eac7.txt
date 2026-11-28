import { DatabaseSync } from 'node:sqlite';

// Synthetic submission with an application-level lookup and a separate insert.
export class DeficientOrderStore {
  #database;
  #beforeInsert;

  constructor(path, beforeInsert = () => {}) {
    this.#database = new DatabaseSync(path);
    this.#beforeInsert = beforeInsert;
    this.#database.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY,
        idempotency_key TEXT NOT NULL,
        product TEXT NOT NULL,
        quantity INTEGER NOT NULL
      ) STRICT;
    `);
  }

  create(key, { product, quantity }) {
    const existing = this.#database.prepare(`
      SELECT id, product, quantity FROM orders WHERE idempotency_key = ? ORDER BY id LIMIT 1
    `).get(key);
    if (existing) return { order: { ...existing }, created: false };
    this.#beforeInsert();
    const order = this.#database.prepare(`
      INSERT INTO orders (idempotency_key, product, quantity) VALUES (?, ?, ?) RETURNING id, product, quantity
    `).get(key, product, quantity);
    return { order: { ...order }, created: true };
  }

  count() {
    return this.#database.prepare('SELECT COUNT(*) AS count FROM orders').get().count;
  }

  close() {
    this.#database.close();
  }
}
