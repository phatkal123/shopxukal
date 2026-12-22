import { createHash, randomBytes, randomUUID, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
const passwordOptions = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
const sessionCookie = 'shopxukal_session';
const sessionLifetime = 24 * 60 * 60 * 1000;
const dummyHash = `scrypt$${'0'.repeat(32)}$${'0'.repeat(128)}`;

export async function hashPassword(password) {
  const salt = randomBytes(16).toString('hex');
  const hash = await deriveKey(password, salt, 64, passwordOptions);
  return `scrypt$${salt}$${hash.toString('hex')}`;
}

export async function verifyPassword(password, storedHash) {
  const match = /^scrypt\$([0-9a-f]{32})\$([0-9a-f]{128})$/.exec(storedHash);
  if (!match) return false;
  const actual = await deriveKey(password, match[1], 64, passwordOptions);
  return timingSafeEqual(actual, Buffer.from(match[2], 'hex'));
}

function publicUser(user) {
  return { id: user.id, username: user.username, role: user.role };
}

export async function createAdmin(db, username, password) {
  if (typeof username !== 'string' || !/^[a-zA-Z0-9_.-]{3,64}$/.test(username) ||
      typeof password !== 'string' || password.length < 8 || password.length > 256) {
    throw new Error('Tên đăng nhập hoặc mật khẩu khởi tạo không hợp lệ.');
  }
  const hash = await hashPassword(password);
  const inserted = db.prepare(`
    INSERT INTO users (id, username, password_hash, role) VALUES (?, ?, ?, 'ADMIN')
    ON CONFLICT(username) DO NOTHING
  `).run(randomUUID(), username, hash);
  const user = db.prepare('SELECT * FROM users WHERE username = ?').get(username);
  if (user.role !== 'ADMIN' || !await verifyPassword(password, user.password_hash)) {
    throw new Error('Tên đăng nhập đã được sử dụng. Tài khoản hiện có được bảo toàn.');
  }
  return { user: publicUser(user), created: inserted.changes === 1 };
}

function tokenHash(token) {
  return createHash('sha256').update(token).digest('hex');
}

function readToken(req) {
  const cookie = req.headers.cookie?.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${sessionCookie}=`));
  const token = cookie?.slice(sessionCookie.length + 1);
  return /^[0-9a-f]{64}$/.test(token ?? '') ? token : null;
}

export function createAuth(db) {
  const production = process.env.NODE_ENV === 'production';
  const attempts = new Map();
  const findUser = db.prepare('SELECT * FROM users WHERE username = ?');
  const findSession = db.prepare(`
    SELECT users.id, users.username, users.role
    FROM sessions JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ? AND users.status = 'ACTIVE' AND users.role IN ('ADMIN', 'CTV')
  `);

  function requireAuth(req, res, next) {
    const token = readToken(req);
    const user = token && findSession.get(tokenHash(token), Date.now());
    if (!user || (req.headers['x-account-id'] && req.headers['x-account-id'] !== user.id)) {
      return res.status(401).json({ error: 'Vui lòng đăng nhập.' });
    }
    req.user = publicUser(user);
    res.set('Cache-Control', 'no-store');
    next();
  }

  function requireAdmin(req, res, next) {
    if (req.user.role !== 'ADMIN') return res.status(403).json({ error: 'Bạn không có quyền truy cập chức năng này.' });
    next();
  }

  async function login(req, res) {
    const { username, password } = req.body ?? {};
    const now = Date.now();
    for (const [key, value] of attempts) {
      if (value.until <= now) attempts.delete(key);
    }
    const key = req.ip;
    const attempt = attempts.get(key) ?? { count: 0, until: now + 60000 };
    if (attempt.count >= 8) {
      res.set('Retry-After', String(Math.ceil((attempt.until - now) / 1000)));
      return res.status(429).json({ error: 'Bạn đã thử đăng nhập quá nhiều lần. Vui lòng thử lại sau một phút.' });
    }
    attempts.set(key, { ...attempt, count: attempt.count + 1 });

    if (typeof username !== 'string' || username.length > 64 ||
        typeof password !== 'string' || !password || password.length > 256) {
      return res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không đúng.' });
    }

    const user = findUser.get(username.trim());
    const verified = await verifyPassword(password, user?.password_hash ?? dummyHash);
    if (!user || !verified || findUser.get(username.trim())?.status !== 'ACTIVE' || !['ADMIN', 'CTV'].includes(user.role)) {
      return res.status(401).json({ error: 'Tên đăng nhập hoặc mật khẩu không đúng.' });
    }

    const token = randomBytes(32).toString('hex');
    db.transaction(() => {
      db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(now);
      const oldToken = readToken(req);
      if (oldToken) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(oldToken));
      db.prepare('INSERT INTO sessions (id, user_id, token_hash, expires_at) VALUES (?, ?, ?, ?)')
        .run(randomUUID(), user.id, tokenHash(token), now + sessionLifetime);
    })();
    attempts.delete(key);
    res.cookie(sessionCookie, token, { httpOnly: true, sameSite: 'strict', secure: production || req.secure, maxAge: sessionLifetime, path: '/' });
    return res.set('Cache-Control', 'no-store').json({ user: publicUser(user) });
  }

  function logout(req, res) {
    const token = readToken(req);
    if (token) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash(token));
    res.clearCookie(sessionCookie, { httpOnly: true, sameSite: 'strict', secure: production || req.secure, path: '/' });
    res.set('Cache-Control', 'no-store').json({ success: true });
  }

  return { login, logout, requireAuth, requireAdmin };
}
