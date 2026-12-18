import { apiDelete, apiGet, apiPatch, apiPost } from './httpClient';

// Los datos de la caja cambian con cada venta: siempre se piden al servidor, sin cache.
export const fetchCajaEstado = ({ signal } = {}) => {
  return apiGet('/api/caja/estado', { signal, skipCache: true });
};

export const abrirCaja = ({ monto_inicial }) => {
  return apiPost('/api/caja/apertura', { monto_inicial });
};

// Abono libre a la caja abierta: monto, medio de pago y descripcion opcional (no es venta ni abono de cliente).
export const registrarIngresoCaja = ({ monto, descripcion, medio_pago }) => {
  return apiPost('/api/caja/ingresos', { monto, descripcion, medio_pago });
};

// `observaciones` es una nota opcional que explica un descuadre.
export const cerrarCaja = ({ monto_cierre, observaciones }) => {
  const body = { monto_cierre };
  if (observaciones) body.observaciones = observaciones;
  return apiPost('/api/caja/cierre', body);
};

export const fetchCajaHistorial = ({ signal } = {}) => {
  return apiGet('/api/caja', { signal, skipCache: true });
};

// Ventas (lo cobrado), abonos y gastos de un turno: lo que explica su efectivo esperado.
export const fetchCajaMovimientos = (cajaId, { signal } = {}) => {
  return apiGet(`/api/caja/${cajaId}/movimientos`, { signal, skipCache: true });
};

// Cifras del turno: ventas, anuladas, descuentos, devoluciones, abonos, gastos y compras.
export const fetchCajaResumen = (cajaId, { signal } = {}) => {
  return apiGet(`/api/caja/${cajaId}/resumen`, { signal, skipCache: true });
};

export const updateCaja = (cajaId, payload) => {
  return apiPatch(`/api/caja/${cajaId}`, payload);
};

export const deleteCaja = (cajaId) => {
  return apiDelete(`/api/caja/${cajaId}`);
};
