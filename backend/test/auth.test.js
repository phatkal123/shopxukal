import assert from 'node:assert/strict';
import test from 'node:test';
import { openDatabase } from '../src/db.js';
import { createAdmin, createAuth, verifyPassword } from '../src/auth.js';

function response() {
  return {
    statusCode: 200,
    status(code) { this.statusCode = code; return this; },
    set() { return this; },
    json(body) { this.body = body; return this; },
    cookie(name, value, options) { this.session = { name, value, options }; return this; },
    clearCookie(name) { this.clearedCookie = name; return this; },
  };
}

test('Admin seed hashes the password and preserves an existing account', async (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const password = 'test-password-for-admin';
  const first = await createAdmin(db, 'test-admin', password);
  const stored = db.prepare('SELECT * FROM users WHERE id = ?').get(first.user.id);
  assert.equal(first.created, true);
  assert.equal(stored.role, 'ADMIN');
  assert.notEqual(stored.password_hash, password);
  assert.equal(await verifyPassword(password, stored.password_hash), true);
  assert.equal((await createAdmin(db, 'test-admin', password)).created, false);
  await assert.rejects(createAdmin(db, 'test-admin', 'different-test-password'));
  assert.equal(db.prepare('SELECT password_hash FROM users WHERE id = ?').get(first.user.id).password_hash, stored.password_hash);
});

test('login creates a hashed, expiring session and logout revokes access', async (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  await createAdmin(db, 'test-admin', 'test-password-for-admin');
  const auth = createAuth(db);
  const request = { ip: '127.0.0.1', headers: {}, secure: false, body: { username: 'test-admin', password: 'wrong-password' } };
  let res = response();
  await auth.login(request, res);
  assert.equal(res.statusCode, 401);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM sessions').get().count, 0);
  request.body.password = 'test-password-for-admin';
  res = response();
  await auth.login(request, res);
  assert.equal(res.body.user.role, 'ADMIN');
  assert.equal(res.session.options.httpOnly, true);
  assert.equal(res.session.options.sameSite, 'strict');
  const session = db.prepare('SELECT * FROM sessions').get();
  assert.notEqual(session.token_hash, res.session.value);
  assert.ok(session.expires_at > Date.now());
  request.headers.cookie = `${res.session.name}=${res.session.value}`;
  let authenticated = false;
  auth.requireAuth(request, response(), () => { authenticated = true; });
  assert.equal(authenticated, true);
  assert.equal(request.user.username, 'test-admin');
  auth.logout(request, response());
  res = response();
  auth.requireAuth(request, res, () => assert.fail('Revoked session was accepted'));
  assert.equal(res.statusCode, 401);
});

test('production session cookies are secure behind a TLS-terminating proxy', async (t) => {
  const db = openDatabase(':memory:');
  t.after(() => db.close());
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  t.after(() => {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
  });
  await createAdmin(db, 'test-admin', 'test-password-for-admin');
  const auth = createAuth(db);
  const res = response();
  await auth.login({ ip: '127.0.0.1', headers: {}, secure: false,
    body: { username: 'test-admin', password: 'test-password-for-admin' } }, res);
  assert.equal(res.session.options.secure, true);
});
