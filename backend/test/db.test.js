import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { openDatabase } from '../src/db.js';

test('SQLite transactions preserve committed data and roll back nested changes', (t) => {
  const directory = mkdtempSync(join(tmpdir(), 'shopxukal-db-'));
  const path = join(directory, 'shopxukal.db');
  t.after(() => rmSync(directory, { recursive: true, force: true }));

  const db = openDatabase(path);
  try {
    assert.equal(db.prepare('PRAGMA journal_mode').get().journal_mode, 'wal');
    assert.equal(db.prepare('PRAGMA foreign_keys').get().foreign_keys, 1);
    db.exec('CREATE TABLE transaction_test (value INTEGER NOT NULL)');
    const insert = db.prepare('INSERT INTO transaction_test (value) VALUES (?)');
    const save = db.transaction((value) => insert.run(value));
    const fail = db.transaction(() => {
      insert.run(2);
      throw new Error('nested failure');
    });

    db.transaction(() => {
      save(1);
      assert.throws(fail, /nested failure/);
      save(3);
    })();
    assert.throws(db.transaction(() => {
      save(4);
      throw new Error('outer failure');
    }), /outer failure/);
    assert.equal(db.isTransaction, false);
  } finally {
    db.close();
  }

  const reopened = openDatabase(path);
  try {
    assert.deepEqual(reopened.prepare('SELECT value FROM transaction_test ORDER BY value').all(), [{ value: 1 }, { value: 3 }]);
  } finally {
    reopened.close();
  }
});
