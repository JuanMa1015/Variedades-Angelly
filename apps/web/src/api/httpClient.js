import { iniciarReintento } from './conexionEstado';

const API_BASE_URL = import.meta.env.VITE_API_URL ?? '';

// ─── Response Cache ───

// Token de acceso en memoria. Se envia como Bearer ademas de la cookie: si el navegador
// bloquea cookies de terceros (front y API en dominios distintos) la sesion sigue funcionando.
let authToken = null;
export const setAuthToken = (token) => {
  authToken = token || null;
};

let isRefreshing = false;
let refreshPromise = null;

const responseCache = new Map();
const CACHE_TTL_MS = 10_000;

const getCacheKey = (endpoint) => {
  const base = endpoint.split('?')[0];
  const params = [];
  if (endpoint.includes('?')) {
    const searchParams = new URLSearchParams(endpoint.split('?')[1]);
    Array.from(searchParams.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([k, v]) => params.push(`${k}=${v}`));
  }
  return params.length > 0 ? `${base}?${params.join('&')}` : base;
};

const getCached = (key) => {
  const entry = responseCache.get(key);
  if (entry && Date.now() - entry.timestamp < CACHE_TTL_MS) {
    return entry.data;
  }
  responseCache.delete(key);
  return undefined;
};

const setCache = (key, data) => {
  responseCache.set(key, { data, timestamp: Date.now() });
};

const invalidateCache = (pattern) => {
  if (!pattern) {
    responseCache.clear();
    return;
  }
  for (const key of responseCache.keys()) {
    if (key.includes(pattern)) {
      responseCache.delete(key);
    }
  }
};

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

const buildUrl = (endpoint) => {
  if (endpoint.startsWith('http://') || endpoint.startsWith('https://')) {
    return endpoint;
  }
  return `${API_BASE_URL}${endpoint}`;
};

const notifyUnauthorized = () => {
  try {
    window.dispatchEvent(new CustomEvent('auth:unauthorized'));
  } catch {
    // No-op for non-browser contexts.
  }
};

const tryRefreshToken = async () => {
  try {
    const response = await fetch(buildUrl('/api/auth/refresh'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
    });

    if (!response.ok) return null;

    const data = await response.json();
    return data.access_token ?? null;
  } catch {
    return null;
  }
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const GET_MAX_RETRIES = 4;
const GET_TIMEOUT_MS = 20_000;

// Une la senal del llamador con un limite de tiempo por intento (solo lecturas): sin esto un servidor dormido
// deja la conexion colgada sin error y la pantalla nunca se recupera.
const withTimeout = (externa, ms) => {
  if (!ms) return { signal: externa, vencio: () => false, limpiar: () => {} };
  const controller = new AbortController();
  let vencido = false;
  const abortarPorLlamador = () => controller.abort();
  if (externa?.aborted) controller.abort();
  externa?.addEventListener('abort', abortarPorLlamador);
  const timer = setTimeout(() => {
    vencido = true;
    controller.abort();
  }, ms);
  return {
    signal: controller.signal,
    vencio: () => vencido,
    limpiar: () => {
      clearTimeout(timer);
      externa?.removeEventListener('abort', abortarPorLlamador);
    },
  };
};

// Despierta el servidor (plan gratis de Render) sin esperar respuesta: se llama al abrir el login.
export const despertarServidor = () => {
  try {
    Promise.resolve(fetch(buildUrl('/health'), { method: 'GET', cache: 'no-store' })).catch(() => {});
  } catch {
    // Solo es un empujon para despertar el servidor: si falla no importa.
  }
};

const shouldRetry = (response, error) => {
  if (error) return true;
  if (!response) return true;
  const status = response.status;
  return status === 502 || status === 503 || status === 504;
};

const performRequest = async (endpoint, options) => {
  const { method = 'GET', body, headers = {}, signal, skipCache } = options;

  const isGet = method === 'GET';
  const cacheKey = isGet ? getCacheKey(endpoint) : null;

  if (isGet && !skipCache) {
    const cached = getCached(cacheKey);
    if (cached !== undefined) {
      return { response: { ok: true, status: 200 }, payload: cached, fromCache: true };
    }
  }

  const nextHeaders = { ...headers };
  const hasJsonBody = body !== undefined;
  if (hasJsonBody && !nextHeaders['Content-Type']) {
    nextHeaders['Content-Type'] = 'application/json';
  }
  if (!nextHeaders['X-Requested-With']) {
    nextHeaders['X-Requested-With'] = 'XMLHttpRequest';
  }
  if (authToken && !nextHeaders.Authorization) {
    nextHeaders.Authorization = `Bearer ${authToken}`;
  }

  // Solo se reintentan lecturas. Reintentar POST/PATCH/DELETE ante un 502 o un corte
  // de red puede duplicar ventas, abonos o gastos que el servidor ya proceso.
  // Un servidor dormido (Render gratis) puede tardar ~1 minuto en despertar: 4 reintentos con espera creciente.
  const MAX_RETRIES = isGet ? GET_MAX_RETRIES : 0;
  let lastError = null;
  let lastResponse = null;
  let liberarAviso = null; // este pedido cuenta para el aviso de "servidor lento" solo mientras reintenta

  try {
    for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
      if (attempt > 0) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        liberarAviso ??= iniciarReintento();
        await sleep(2000 * attempt);
      }

      const intento = withTimeout(signal, isGet ? GET_TIMEOUT_MS : null);
      try {
        const response = await fetch(buildUrl(endpoint), {
          method,
          headers: nextHeaders,
          body: hasJsonBody ? JSON.stringify(body) : undefined,
          signal: intento.signal,
          credentials: 'include',
        });

        if (attempt < MAX_RETRIES && shouldRetry(response, null)) {
          lastResponse = response;
          continue;
        }

        const payload = await response.json().catch(() => null);

        if (isGet && payload !== null && response.ok && cacheKey) {
          setCache(cacheKey, payload);
        }

        return { response, payload };
      } catch (err) {
        if (intento.vencio() && !signal?.aborted) {
          // El servidor no contesto a tiempo: se trata como un corte de red (se reintenta si quedan intentos).
          lastError = new Error('El servidor tardó demasiado en responder');
          if (attempt < MAX_RETRIES) continue;
          throw lastError;
        }
        if (attempt < MAX_RETRIES && !signal?.aborted && shouldRetry(null, err)) {
          lastError = err;
          continue;
        }
        throw err;
      } finally {
        intento.limpiar();
      }
    }
  } finally {
    liberarAviso?.();
  }

  throw lastError || new ApiError('No se pudo conectar con el servidor', lastResponse?.status || 0, null);
};

export const apiRequest = async (endpoint, options = {}) => {
  if (options.method && options.method !== 'GET') {
    // Una escritura puede cambiar stock, deudas, caja y dashboard a la vez:
    // se descarta todo el cache de lecturas (vive solo 10 s) para no mostrar datos viejos.
    invalidateCache();
  }

  let result = await performRequest(endpoint, options);

  if (result.response.status === 401 && options.includeAuth !== false) {
    if (!isRefreshing) {
      isRefreshing = true;
      refreshPromise = tryRefreshToken().finally(() => {
        isRefreshing = false;
        refreshPromise = null;
      });
    }

    const newToken = await refreshPromise;

    if (newToken) {
      result = await performRequest(endpoint, { ...options, skipCache: true });
    }

    if (!newToken || result.response.status === 401) {
      notifyUnauthorized();
    }
  }

  if (!result.response.ok) {
    const message = result.payload?.detail || result.payload?.message || 'No se pudo completar la solicitud';
    throw new ApiError(message, result.response.status, result.payload);
  }

  return result.payload;
};

export const apiGet = (endpoint, options = {}) => apiRequest(endpoint, { ...options, method: 'GET' });

export { invalidateCache };
export const apiPost = (endpoint, body, options = {}) => apiRequest(endpoint, { ...options, method: 'POST', body });
export const apiPatch = (endpoint, body, options = {}) => apiRequest(endpoint, { ...options, method: 'PATCH', body });
export const apiDelete = async (endpoint, options = {}) => {
  await apiRequest(endpoint, { ...options, method: 'DELETE' });
};

export const apiUpload = async (endpoint, file) => {
  const formData = new FormData();
  formData.append('file', file);

  const response = await fetch(buildUrl(endpoint), {
    method: 'POST',
    headers: {
      'X-Requested-With': 'XMLHttpRequest',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
    },
    body: formData,
    credentials: 'include',
  });

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const message = payload?.detail || 'No se pudo subir el archivo';
    throw new ApiError(message, response.status, payload);
  }

  return response.json();
};
