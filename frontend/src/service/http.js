let accountId = null;

export function setApiAccount(user) {
  accountId = user?.id ?? null;
}

export async function apiFetch(path, options) {
  const headers = new Headers(options?.headers);
  if (accountId) headers.set('X-Account-Id', accountId);
  let response;
  try {
    response = await fetch(path, { ...options, headers });
  } catch (error) {
    if (error.name === 'TimeoutError') throw new Error('Máy chủ web con phản hồi quá lâu. Vui lòng thử lại.');
    if (options?.signal?.aborted) throw error;
    throw new Error('Không thể kết nối đến máy chủ web con. Vui lòng kiểm tra kết nối và thử lại.');
  }
  if (response.status === 401 && typeof window !== 'undefined') {
    window.dispatchEvent(new Event('shopxukal:session-expired'));
  }
  return response;
}
