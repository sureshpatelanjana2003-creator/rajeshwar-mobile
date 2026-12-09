const API_BASE = process.env.NEXT_PUBLIC_API_URL || '/api/v1';

let inMemoryAccessToken: string | null = null;

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
  if (typeof window !== 'undefined') {
    if (token) {
      window.sessionStorage.setItem('msfm_access_token', token);
    } else {
      window.sessionStorage.removeItem('msfm_access_token');
    }
  }
}

export function getAccessToken(): string | null {
  if (inMemoryAccessToken) return inMemoryAccessToken;
  if (typeof window !== 'undefined') {
    inMemoryAccessToken = window.sessionStorage.getItem('msfm_access_token');
  }
  return inMemoryAccessToken;
}

export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

async function rawFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const token = getAccessToken();
  const headers = new Headers(init.headers);
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(init.body instanceof FormData) && !headers.has('Content-Type') && init.body) {
    headers.set('Content-Type', 'application/json');
  }

  return fetch(`${API_BASE}${path}`, {
    ...init,
    headers,
    credentials: 'include',
  });
}

export async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res = await rawFetch(path, init);

  if (res.status === 401 && !path.startsWith('/auth/')) {
    const refreshRes = await rawFetch('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    if (refreshRes.ok) {
      const refreshJson = await refreshRes.json();
      if (refreshJson?.data?.accessToken) {
        setAccessToken(refreshJson.data.accessToken);
      }
      res = await rawFetch(path, init);
    }
  }

  const text = await res.text();
  let json: { success?: boolean; data?: T; message?: string | string[] } = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    if (text.trim().startsWith('<')) {
      throw new ApiError(
        res.status,
        res.status === 404
          ? 'Backend API is not connected (404). Please configure NEXT_PUBLIC_API_URL in Vercel.'
          : `Server returned an unexpected HTML response (HTTP ${res.status}).`,
      );
    }
    throw new ApiError(res.status, text || `HTTP ${res.status}`);
  }

  if (!res.ok) {
    const msg = Array.isArray(json.message)
      ? json.message.join(', ')
      : json.message || `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }

  return (json.data !== undefined ? json.data : json) as T;
}

export async function downloadProtectedFile(path: string, filename: string): Promise<void> {
  const res = await rawFetch(path, { method: 'GET' });
  if (!res.ok) {
    throw new ApiError(res.status, `Download failed (${res.status})`);
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
