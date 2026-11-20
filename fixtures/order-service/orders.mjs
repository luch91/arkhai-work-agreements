import { DatabaseSync } from 'node:sqlite';

export class OrderStore {
  #database;

  constructor(path = ':memory:') {
    this.#database = new DatabaseSync(path);
    this.#database.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS orders (
        id INTEGER PRIMARY KEY,
        idempotency_key TEXT NOT NULL UNIQUE,
        product TEXT NOT NULL,
        quantity INTEGER NOT NULL CHECK (quantity > 0)
      ) STRICT;
    `);
  }

  create(key, { product, quantity }) {
    if (typeof key !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(key)) {
      throw new OrderError(400, 'A valid idempotency key is required.');
    }
    if (typeof product !== 'string' || product.length === 0 || product.length > 100
        || !Number.isSafeInteger(quantity) || quantity < 1) {
      throw new OrderError(400, 'Provide a product and a positive integer quantity.');
    }

    const inserted = this.#database.prepare(`
      INSERT INTO orders (idempotency_key, product, quantity)
      VALUES (?, ?, ?) ON CONFLICT (idempotency_key) DO NOTHING
      RETURNING id, product, quantity
    `).get(key, product, quantity);

    if (inserted) return { order: { ...inserted }, created: true };

    const existing = this.#database.prepare(`
      SELECT id, product, quantity FROM orders WHERE idempotency_key = ?
    `).get(key);

    if (existing.product !== product || existing.quantity !== quantity) {
      throw new OrderError(409, 'The idempotency key is already bound to another payload.');
    }

    return { order: { ...existing }, created: false };
  }

  count() {
    return this.#database.prepare('SELECT COUNT(*) AS count FROM orders').get().count;
  }

  close() {
    this.#database.close();
  }
}

export class OrderError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
