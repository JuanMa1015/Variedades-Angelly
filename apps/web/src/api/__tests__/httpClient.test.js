import { afterEach, describe, expect, it, vi } from 'vitest';
import { estaReintentando } from '../conexionEstado';
import { apiGet, apiPost, setAuthToken } from '../httpClient';

const jsonResponse = (status, body = {}) => ({
  ok: status >= 200 && status < 300,
  status,
  json: async () => body,
});

describe('httpClient reintentos', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('no reintenta un POST cuando el servidor responde 503 (evita ventas duplicadas)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(503, { detail: 'caido' }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiPost('/api/ventas', { items: [] })).rejects.toMatchObject({ status: 503 });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('no reintenta un POST ante un error de red', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new TypeError('network'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiPost('/api/gastos', {})).rejects.toThrow('network');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('un POST descarta el cache de lecturas para no mostrar stock viejo', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(200, [{ id: 1, stock_actual: 5 }]))
      .mockResolvedValueOnce(jsonResponse(201, {}))
      .mockResolvedValueOnce(jsonResponse(200, [{ id: 1, stock_actual: 4 }]));
    vi.stubGlobal('fetch', fetchMock);

    const antes = await apiGet('/api/productos/cache-test');
    await apiPost('/api/ventas', {});
    const despues = await apiGet('/api/productos/cache-test');

    expect(antes[0].stock_actual).toBe(5);
    expect(despues[0].stock_actual).toBe(4);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});

describe('httpClient servidor dormido', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it('una lectura reintenta varias veces y avisa mientras espera; al responder el aviso se apaga', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse(503))
      .mockResolvedValueOnce(jsonResponse(502))
      .mockResolvedValueOnce(jsonResponse(504))
      .mockResolvedValueOnce(jsonResponse(200, { ok: 'despierto' }));
    vi.stubGlobal('fetch', fetchMock);
    expect(estaReintentando()).toBe(false);

    const promesa = apiGet('/api/dormido-test-1', { skipCache: true });
    await vi.advanceTimersByTimeAsync(0);
    expect(estaReintentando()).toBe(true); // el 503 inicia la espera: el aviso se ve mientras tanto
    expect(fetchMock).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2000);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(4000);
    await vi.advanceTimersByTimeAsync(6000);
    await expect(promesa).resolves.toEqual({ ok: 'despierto' });

    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(estaReintentando()).toBe(false);
  });

  it('una lectura que termina bien no apaga el aviso de otra que sigue reintentando', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation((url) => {
      if (String(url).includes('/lenta')) {
        return Promise.resolve(jsonResponse(fetchMock.mock.calls.filter(([u]) => String(u).includes('/lenta')).length < 3 ? 503 : 200, { ok: 'lenta' }));
      }
      return Promise.resolve(jsonResponse(200, { ok: 'rapida' }));
    });
    vi.stubGlobal('fetch', fetchMock);

    const lenta = apiGet('/api/concurrencia/lenta', { skipCache: true });
    await vi.advanceTimersByTimeAsync(0); // la lenta recibio 503 y espera para reintentar
    expect(estaReintentando()).toBe(true);

    await apiGet('/api/concurrencia/rapida', { skipCache: true }); // termina bien mientras la otra reintenta
    expect(estaReintentando()).toBe(true);

    await vi.advanceTimersByTimeAsync(2000 + 4000);
    await expect(lenta).resolves.toEqual({ ok: 'lenta' });
    expect(estaReintentando()).toBe(false);
  });

  it('una lectura colgada se corta a los 20 s y se reintenta', async () => {
    vi.useFakeTimers();
    const fetchMock = vi
      .fn()
      .mockImplementationOnce((_url, opciones) => new Promise((_resolve, reject) => {
        opciones.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
      }))
      .mockResolvedValueOnce(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const promesa = apiGet('/api/colgado-test', { skipCache: true });
    await vi.advanceTimersByTimeAsync(20_000);
    await vi.advanceTimersByTimeAsync(2000);

    await expect(promesa).resolves.toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('si el servidor nunca contesta termina con un mensaje claro tras agotar los reintentos', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn().mockImplementation((_url, opciones) => new Promise((_resolve, reject) => {
      opciones.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
    }));
    vi.stubGlobal('fetch', fetchMock);

    const promesa = apiGet('/api/muerto-test', { skipCache: true });
    const resultado = expect(promesa).rejects.toThrow('El servidor tardó demasiado en responder');
    await vi.advanceTimersByTimeAsync(5 * 20_000 + 2000 + 4000 + 6000 + 8000);

    await resultado;
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('cancelar la lectura (AbortController) no se reintenta', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn().mockImplementation(() => {
      controller.abort();
      return Promise.reject(new DOMException('Aborted', 'AbortError'));
    });
    vi.stubGlobal('fetch', fetchMock);

    await expect(apiGet('/api/cancelado-test', { signal: controller.signal, skipCache: true })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('httpClient token de acceso', () => {
  afterEach(() => {
    setAuthToken(null);
    vi.restoreAllMocks();
  });

  it('envia el token como Bearer ademas de la cookie (por si el navegador bloquea cookies de terceros)', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    setAuthToken('token-abc');

    await apiGet('/api/auth-header-test');

    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer token-abc');
    expect(fetchMock.mock.calls[0][1].credentials).toBe('include');
  });

  it('sin token no envia Authorization', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, { ok: true }));
    vi.stubGlobal('fetch', fetchMock);
    setAuthToken(null);

    await apiGet('/api/sin-token-test');

    expect(fetchMock.mock.calls[0][1].headers).not.toHaveProperty('Authorization');
  });

  it('respeta un Authorization explicito', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(200, {}));
    vi.stubGlobal('fetch', fetchMock);
    setAuthToken('token-abc');

    await apiGet('/api/explicito-test', { headers: { Authorization: 'Bearer otro' } });

    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer otro');
  });
});
