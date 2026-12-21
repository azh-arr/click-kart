const AUTH_TOKEN_KEY = 'clickkart_auth_token';
let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
  if (typeof window !== 'undefined') {
    try {
      if (token) window.localStorage.setItem(AUTH_TOKEN_KEY, token);
      else window.localStorage.removeItem(AUTH_TOKEN_KEY);
    } catch {}
  }
}

export function getAuthToken(): string | null {
  if (inMemoryToken) return inMemoryToken;
  if (typeof window !== 'undefined') {
    try {
      const saved = window.localStorage.getItem(AUTH_TOKEN_KEY);
      if (saved) inMemoryToken = saved;
    } catch {}
  }
  return inMemoryToken;
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  const activeToken = getAuthToken();
  if (activeToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${activeToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text();

  if (contentType.includes('text/html')) {
    throw new Error(
      res.ok
        ? 'Marketplace service is currently unavailable. Please try again once the backend is connected.'
        : `Request failed (${res.status})`
    );
  }

  let data: any = null;
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      if (!res.ok) {
        throw new Error(`Request failed (${res.status})`);
      }
      throw new Error(
        'Marketplace service returned an invalid non-JSON response. Please try again later.'
      );
    }
  }

  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }

  if (res.status === 204) {
    return {} as T;
  }

  if (data === null || (contentType && !contentType.includes('json') && typeof data !== 'object')) {
    throw new Error(
      'Marketplace service is currently unavailable (unexpected response format). Please try again later.'
    );
  }

  return data as T;
}

export function formatINR(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function formatDate(ts: number): string {
  return new Date(ts).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function formatDateTime(ts: number): string {
  return new Date(ts).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
