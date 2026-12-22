import { useCallback, useEffect, useRef, useState } from 'react';
import { apiGet } from '../../api/httpClient';
import { CATALOGO_ENDPOINT, LIMITE_DESCUENTO_POR_DEFECTO, extractProductos, mergeProductos } from './posHelpers';

const fetchJson = async ({ endpoint, signal, errorMessage }) => {
  try {
    return await apiGet(endpoint, { signal });
  } catch (error) {
    throw new Error(error.message || errorMessage);
  }
};

const MAX_PAGINAS_CATALOGO = 10; // hasta 2.000 productos
const REFRESCO_TRAS_PAUSA_MS = 5 * 60_000; // si el catalogo tiene mas de 5 min al volver a usar el POS, se actualiza

const asList =(payload) => (Array.isArray(payload) ? payload : []);

// Datos que necesita el POS: catalogo, clientes, reglas de fidelizacion y estado de la caja.
export const useVentasData = (token) => {
  const [productos, setProductos] = useState([]);
  const [clientesTienda, setClientesTienda] = useState([]);
  const [clientesFidelizacion, setClientesFidelizacion] = useState([]);
  const [fidelizacionConfig, setFidelizacionConfig] = useState({ pesos_por_punto: 1000, valor_punto: 20, umbral_bono: 100 });
  const [cajaAbierta, setCajaAbierta] = useState(null);
  const [catalogoTotal, setCatalogoTotal] = useState(null);
  const [descuentoMaxPct, setDescuentoMaxPct] = useState(LIMITE_DESCUENTO_POR_DEFECTO);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const reload = useCallback(async (signal) => {
    if (!token) return;

    const [primeraPagina, tiendaPayload, fidelizacionPayload, configPayload, cajaPayload, ventasConfig] = await Promise.all([
      fetchJson({ endpoint: `${CATALOGO_ENDPOINT}&limit=200`, signal, errorMessage: 'No fue posible cargar productos' }),
      fetchJson({ endpoint: '/api/clientes/tienda-fiado', signal, errorMessage: 'No fue posible cargar clientes de fiado tienda' }),
      // Extras: si fallan, la venta sigue funcionando.
      fetchJson({ endpoint: '/api/fidelizacion/clientes', signal, errorMessage: '' }).catch(() => []),
      fetchJson({ endpoint: '/api/fidelizacion/config', signal, errorMessage: '' }).catch(() => null),
      fetchJson({ endpoint: '/api/caja/estado', signal, errorMessage: '' }).catch(() => null),
      fetchJson({ endpoint: '/api/ventas/config', signal, errorMessage: '' }).catch(() => null),
    ]);

    if (signal?.aborted) return;

    // El servidor entrega maximo 200 por pagina: se traen todas para que ningun producto "no exista" en el POS.
    const paginas = Math.min(Number(primeraPagina?.page?.total_pages) || 1, MAX_PAGINAS_CATALOGO);
    const restantes = await Promise.all(
      Array.from({ length: Math.max(paginas - 1, 0) }, (_, i) => (
        fetchJson({ endpoint: `${CATALOGO_ENDPOINT}&limit=200&page=${i + 2}`, signal, errorMessage: 'No fue posible cargar productos' })
      )),
    );

    if (signal?.aborted) return;

    setProductos([primeraPagina, ...restantes].flatMap(extractProductos));
    setCatalogoTotal(Number.isInteger(primeraPagina?.page?.total) ? primeraPagina.page.total : null);
    setClientesTienda(asList(tiendaPayload));
    setClientesFidelizacion(asList(fidelizacionPayload));
    if (configPayload?.pesos_por_punto > 0) setFidelizacionConfig(configPayload);
    setCajaAbierta(typeof cajaPayload?.abierta === 'boolean' ? cajaPayload.abierta : null);
    const limite = Number(ventasConfig?.descuento_max_sin_autorizacion_pct);
    if (Number.isFinite(limite)) setDescuentoMaxPct(limite);
  }, [token]);

  useEffect(() => {
    if (!token) {
      setProductos([]);
      setClientesTienda([]);
      setLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    const load = async () => {
      try {
        setLoading(true);
        setError('');
        await reload(controller.signal);
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message || 'No se pudo cargar el módulo de ventas');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };
    void load();
    return () => controller.abort();
  }, [reload, token]);

  // Actualizacion silenciosa: otro equipo (el del dueno) pudo crear o cambiar productos, precios o stock. Sin spinner
  // ni errores visibles: si falla se conserva lo que ya se ve y se reintenta en la siguiente vuelta.
  const ultimaCarga = useRef(Date.now());
  const refrescando = useRef(false);
  useEffect(() => {
    if (!token) return undefined;

    const refrescar = async () => {
      if (refrescando.current || document.hidden) return;
      refrescando.current = true;
      try {
        await reload();
        ultimaCarga.current = Date.now();
      } catch {
        // Se conserva el catalogo actual.
      } finally {
        refrescando.current = false;
      }
    };
    // Sin temporizador: refrescar cada pocos minutos con la pantalla quieta mantendria encendida la base (Neon, plan
    // gratis, con horas limitadas) aunque nadie venda. Se refresca cuando alguien vuelve a usar el POS tras una pausa:
    // un toque, una tecla, o volver a la ventana. La base despierta en un par de segundos, sin que el cajero espere.
    const alUsar = () => {
      if (!document.hidden && Date.now() - ultimaCarga.current > REFRESCO_TRAS_PAUSA_MS) void refrescar();
    };

    const eventos = [['document', 'visibilitychange'], ['window', 'focus'], ['window', 'pointerdown'], ['window', 'keydown']];
    const destino = (nombre) => (nombre === 'document' ? document : window);
    eventos.forEach(([donde, evento]) => destino(donde).addEventListener(evento, alUsar, { passive: true }));
    return () => {
      eventos.forEach(([donde, evento]) => destino(donde).removeEventListener(evento, alUsar));
    };
  }, [reload, token]);

  const addFetchedProductos = useCallback((incoming) => {
    setProductos((current) => mergeProductos(current, incoming));
  }, []);

  return {
    productos,
    clientesTienda,
    setClientesTienda,
    clientesFidelizacion,
    setClientesFidelizacion,
    fidelizacionConfig,
    cajaAbierta,
    catalogoTotal,
    descuentoMaxPct,
    loading,
    error,
    setError,
    reload,
    addFetchedProductos,
  };
};
