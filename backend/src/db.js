import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const databasePath = process.env.SHOPXUKAL_DB_PATH || fileURLToPath(new URL('../data/shopxukal.db', import.meta.url));

class Database extends DatabaseSync {
  prepare(sql) {
    const statement = super.prepare(sql);
    return {
      get(...params) {
        const row = statement.get(...params);
        return row === undefined ? undefined : { ...row };
      },
      all(...params) {
        return statement.all(...params).map((row) => ({ ...row }));
      },
      run(...params) {
        return statement.run(...params);
      },
    };
  }

  transaction(callback) {
    return (...args) => {
      // Savepoints also support the nested transactions used by legacy order import.
      this.exec('SAVEPOINT shopxukal_transaction');
      try {
        const result = callback(...args);
        this.exec('RELEASE SAVEPOINT shopxukal_transaction');
        return result;
      } catch (error) {
        if (this.isTransaction) {
          this.exec('ROLLBACK TO SAVEPOINT shopxukal_transaction');
          this.exec('RELEASE SAVEPOINT shopxukal_transaction');
        }
        throw error;
      }
    };
  }
}

export function openDatabase(path = databasePath) {
  if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
  const db = new Database(path);
  if (path !== ':memory:') chmodSync(path, 0o600);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA journal_mode = WAL');

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('ADMIN', 'DEALER', 'CTV')),
      status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'LOCKED')),
      created_by TEXT REFERENCES users(id),
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS user_server_prices (
      user_id TEXT NOT NULL REFERENCES users(id),
      server_id INTEGER NOT NULL,
      price_per_unit INTEGER NOT NULL CHECK (price_per_unit > 0),
      markup_per_unit INTEGER CHECK (markup_per_unit >= 0),
      PRIMARY KEY (user_id, server_id)
    );

    CREATE TABLE IF NOT EXISTS user_server_packages (
      user_id TEXT NOT NULL,
      server_id INTEGER NOT NULL,
      mode TEXT NOT NULL,
      unit TEXT NOT NULL,
      amount INTEGER NOT NULL CHECK (amount > 0),
      PRIMARY KEY (user_id, server_id, mode, unit, amount),
      FOREIGN KEY (user_id, server_id) REFERENCES user_server_prices(user_id, server_id)
    );

    CREATE TABLE IF NOT EXISTS wallets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL UNIQUE REFERENCES users(id),
      balance_vnd INTEGER NOT NULL DEFAULT 0 CHECK (balance_vnd >= 0),
      held_vnd INTEGER NOT NULL DEFAULT 0 CHECK (held_vnd >= 0 AND held_vnd <= balance_vnd),
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id),
      idempotency_key TEXT NOT NULL UNIQUE,
      request_key TEXT NOT NULL UNIQUE,
      external_order_code TEXT UNIQUE,
      cost_vnd INTEGER NOT NULL CHECK (cost_vnd >= 0),
      sale_vnd INTEGER NOT NULL CHECK (sale_vnd >= 0),
      payment_state TEXT NOT NULL CHECK (payment_state IN ('held', 'uncertain', 'paid', 'failed')),
      payment_json TEXT NOT NULL CHECK (json_valid(payment_json)),
      display_json TEXT NOT NULL CHECK (json_valid(display_json)),
      upstream_json TEXT CHECK (upstream_json IS NULL OR json_valid(upstream_json)),
      credential_fingerprint TEXT NOT NULL,
      error TEXT,
      revision INTEGER NOT NULL CHECK (revision >= 0),
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS orders_user_id_idx ON orders(user_id);

    CREATE TABLE IF NOT EXISTS shipxu_order_history (
      order_id TEXT PRIMARY KEY REFERENCES orders(id),
      snapshot_json TEXT CHECK (snapshot_json IS NULL OR json_valid(snapshot_json)),
      checked_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS payment_sessions (
      user_id TEXT PRIMARY KEY REFERENCES users(id),
      request_key TEXT NOT NULL UNIQUE,
      started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS wallet_transactions (
      id TEXT PRIMARY KEY,
      wallet_id TEXT NOT NULL REFERENCES wallets(id),
      order_id TEXT REFERENCES orders(id),
      performed_by TEXT NOT NULL REFERENCES users(id),
      operation_key TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL CHECK (type IN ('ALLOCATION', 'DEDUCTION', 'HOLD', 'PURCHASE', 'RELEASE', 'REFUND')),
      amount_vnd INTEGER NOT NULL CHECK (amount_vnd > 0),
      balance_before INTEGER NOT NULL,
      balance_after INTEGER NOT NULL,
      held_before INTEGER NOT NULL,
      held_after INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE INDEX IF NOT EXISTS wallet_transactions_wallet_idx ON wallet_transactions(wallet_id);
    CREATE INDEX IF NOT EXISTS wallet_transactions_order_idx ON wallet_transactions(order_id, type);

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);
  `);

  if (!db.prepare('PRAGMA table_info(users)').all().some((column) => column.name === 'deleted_at')) {
    db.exec('ALTER TABLE users ADD COLUMN deleted_at TEXT');
  }
  if (!db.prepare('PRAGMA table_info(user_server_prices)').all().some((column) => column.name === 'markup_per_unit')) {
    db.exec('ALTER TABLE user_server_prices ADD COLUMN markup_per_unit INTEGER CHECK (markup_per_unit >= 0)');
  }

  return db;
}
