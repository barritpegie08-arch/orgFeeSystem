// Tiny fetch wrapper: the session lives in an httpOnly cookie (set by the
// server on login), so every request is sent with `credentials: 'include'`
// and no token is ever stored in localStorage / read by JavaScript.
async function request(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body === undefined ? undefined : { 'Content-Type': 'application/json' },
    credentials: 'include', // send + accept the session cookie
    body: body === undefined ? undefined : JSON.stringify(body),
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* non-JSON response */
  }

  if (!res.ok) {
    // Session expired while using the app: send the user back to the login
    // page. Auth endpoints are skipped so the login/session probes never
    // trigger a redirect loop.
    if (res.status === 401 && !url.startsWith('/api/auth/') && !window.location.pathname.startsWith('/login')) {
      window.location.assign('/login');
    }
    throw new Error((data && data.message) || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body ?? {}),
  put: (url, body) => request('PUT', url, body ?? {}),
  del: (url) => request('DELETE', url),
};

export const peso = (n) =>
  '₱' + Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtDateTime = (raw) => {
  if (!raw) return '';
  return String(raw).replace('T', ' ').slice(0, 16);
};

export const fmtDate = (raw) => (raw ? String(raw).slice(0, 10) : '');
