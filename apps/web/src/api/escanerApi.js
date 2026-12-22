import { apiGet, apiPost } from './httpClient';

// El celular entrega un codigo leido con su camara (o un ajuste: `cantidad` +n / -n unidades en el carrito del POS)
// y recibe la ficha del producto (nombre, precio, stock, foto) para mostrarla.
export const publicarCodigo = (codigo, cantidad = 1) => apiPost('/api/escaner/codigos', { codigo, cantidad });

// El POS del PC recoge los codigos nuevos. Sin `desdeId` (primera consulta) solo fija el punto de partida.
export const leerCodigos = (desdeId = null, { signal } = {}) => {
  const query = desdeId == null ? '' : `?desde_id=${encodeURIComponent(desdeId)}`;
  return apiGet(`/api/escaner/codigos${query}`, { signal, skipCache: true });
};

// El celular pregunta si hay un POS abierto escuchando.
export const fetchEstadoEscaner = ({ signal } = {}) => apiGet('/api/escaner/estado', { signal, skipCache: true });
