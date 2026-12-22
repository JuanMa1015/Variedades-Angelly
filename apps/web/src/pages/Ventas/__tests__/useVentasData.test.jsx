import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiGet } from '../../../api/httpClient';
import { useVentasData } from '../useVentasData';

vi.mock('../../../api/httpClient', () => ({ apiGet: vi.fn() }));

const producto = (id) => ({ id, nombre: `Producto ${id}`, stock_actual: 5, precio_venta: 1000 });
const pagina = (ids, current, totalPages, total) => ({
  data: ids.map(producto),
  page: { total, total_pages: totalPages, current_page: current, limit: 200 },
});

// Catalogo de 3 paginas (el servidor entrega maximo 200 por pagina).
const responder = (catalogo) => (endpoint) => {
  if (endpoint.includes('/api/productos/paginados')) {
    const numero = Number(/page=(\d+)/.exec(endpoint)?.[1] || 1);
    return Promise.resolve(catalogo(numero));
  }
  if (endpoint.includes('/api/clientes/tienda-fiado')) return Promise.resolve([]);
  if (endpoint.includes('/api/caja/estado')) return Promise.resolve({ abierta: true });
  return Promise.resolve(null);
};

const catalogoDe3Paginas = (numero) => ({
  1: pagina([1, 2], 1, 3, 5),
  2: pagina([3, 4], 2, 3, 5),
  3: pagina([5], 3, 3, 5),
}[numero]);

describe('useVentasData', () => {
  beforeEach(() => {
    apiGet.mockReset();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('trae todas las paginas del catalogo, no solo las primeras 200', async () => {
    apiGet.mockImplementation(responder(catalogoDe3Paginas));

    const { result } = renderHook(() => useVentasData('token'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    expect(result.current.productos.map((p) => p.id)).toEqual([1, 2, 3, 4, 5]);
    expect(result.current.catalogoTotal).toBe(5);
  });

  it('con una sola pagina no pide paginas de mas', async () => {
    apiGet.mockImplementation(responder(() => pagina([1, 2], 1, 1, 2)));

    const { result } = renderHook(() => useVentasData('token'));
    await waitFor(() => expect(result.current.loading).toBe(false));

    const pedidasDeProductos = apiGet.mock.calls.filter(([endpoint]) => endpoint.includes('/api/productos/paginados'));
    expect(pedidasDeProductos).toHaveLength(1);
  });

  it('al volver a usar el POS tras una pausa refresca el catalogo en silencio (ve lo que otro equipo cargo) sin spinner', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let catalogo = pagina([1], 1, 1, 1);
    apiGet.mockImplementation(responder(() => catalogo));

    const { result } = renderHook(() => useVentasData('token'));
    await waitFor(() => expect(result.current.productos).toHaveLength(1));

    catalogo = pagina([1, 2], 1, 1, 2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000 + 100);
      window.dispatchEvent(new Event('pointerdown')); // el cajero vuelve a tocar la pantalla
    });

    await waitFor(() => expect(result.current.productos).toHaveLength(2));
    expect(result.current.loading).toBe(false);
    expect(result.current.error).toBe('');
  });

  it('con la pantalla quieta no consulta nada: dejar dormir la base es la idea', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    apiGet.mockImplementation(responder(() => pagina([1], 1, 1, 1)));

    const { result } = renderHook(() => useVentasData('token'));
    await waitFor(() => expect(result.current.productos).toHaveLength(1));
    const llamadas = apiGet.mock.calls.length;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60 * 60_000); // una hora sin que nadie toque nada
    });

    expect(apiGet).toHaveBeenCalledTimes(llamadas);
  });

  it('si se usa el POS poco despues de cargar no vuelve a pedir el catalogo', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    apiGet.mockImplementation(responder(() => pagina([1], 1, 1, 1)));

    const { result } = renderHook(() => useVentasData('token'));
    await waitFor(() => expect(result.current.productos).toHaveLength(1));
    const llamadas = apiGet.mock.calls.length;

    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
      window.dispatchEvent(new Event('keydown'));
    });

    expect(apiGet).toHaveBeenCalledTimes(llamadas);
  });

  it('si el refresco silencioso falla conserva el catalogo y no muestra error', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let falla = false;
    apiGet.mockImplementation((endpoint) => (falla ? Promise.reject(new Error('sin red')) : responder(() => pagina([1], 1, 1, 1))(endpoint)));

    const { result } = renderHook(() => useVentasData('token'));
    await waitFor(() => expect(result.current.productos).toHaveLength(1));

    falla = true;
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5 * 60_000 + 100);
      window.dispatchEvent(new Event('focus'));
    });

    expect(result.current.productos).toHaveLength(1);
    expect(result.current.error).toBe('');
  });
});
