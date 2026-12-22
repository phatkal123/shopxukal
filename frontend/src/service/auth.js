import { setApiAccount } from './http.js';

export async function getSession({ signal } = {}) {
  const response = await fetch('/api/auth/me', { signal, cache: 'no-store' });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error('Không thể kiểm tra phiên đăng nhập.');
  const user = (await response.json()).user;
  if (!signal?.aborted) setApiAccount(user);
  return user;
}

export async function login(username, password) {
  const response = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username, password }),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.user) throw new Error(data?.error || 'Không thể đăng nhập. Vui lòng thử lại.');
  setApiAccount(data.user);
  return data.user;
}

export async function logout() {
  const response = await fetch('/api/auth/logout', { method: 'POST' });
  if (!response.ok) throw new Error('Không thể đăng xuất. Vui lòng thử lại.');
  setApiAccount(null);
}
