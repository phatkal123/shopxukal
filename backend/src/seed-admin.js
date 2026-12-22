import { readFileSync } from 'node:fs';
import { openDatabase } from './db.js';
import { createAdmin } from './auth.js';

const username = process.argv[2] || 'administrator';
const password = process.env.ADMIN_PASSWORD ?? readFileSync(0, 'utf8').replace(/\r?\n$/, '');
const db = openDatabase();

try {
  const { user, created } = await createAdmin(db, username, password);
  console.log(created ? `Đã tạo Admin ${user.username}.` : `Admin ${user.username} đã tồn tại.`);
} finally {
  db.close();
}
