// Meta de la tienda: dejar 30% de margen en cada producto.
export const MARGEN_META = 30;

// Margen sobre el precio de venta: lo que queda de cada $100 vendidos despues de pagar el producto.
export const margen = (costo, venta) => (venta > 0 ? Math.round(((venta - costo) / venta) * 100) : 0);

// Precio de venta que deja el margen meta: costo / 0,70, redondeado hacia arriba a los $50 (3.500 → 5.000).
export const precioSugerido = (costo) => (costo > 0 ? Math.ceil((costo * 100) / (100 - MARGEN_META) / 50 - 1e-9) * 50 : 0);
