// Lo que se lleva Mamita: lista fija con precios fijos. Se registra como un gasto en efectivo de categoria "Mamita",
// asi resta del efectivo esperado, del producido y aparece en los movimientos del turno. No mueve el inventario.
export const CATEGORIA_MAMITA = 'Mamita';

export const PRODUCTOS_MAMITA = [
  { id: 'coca-1-5', nombre: 'Coca-Cola 1.5L', precio: 6500 },
  { id: 'coca-personal', nombre: 'Coca-Cola Personal', precio: 3000 },
  { id: 'canasta-huevos', nombre: 'Canasta huevos', precio: 16000 },
  { id: 'huevo-unidad', nombre: 'Huevos Unidad', precio: 600 },
];

const elegidos = (cantidades) => PRODUCTOS_MAMITA.filter((producto) => (cantidades[producto.id] || 0) > 0);

export const totalMamita = (cantidades) => elegidos(cantidades)
  .reduce((suma, producto) => suma + producto.precio * cantidades[producto.id], 0);

export const unidadesMamita = (cantidades) => elegidos(cantidades)
  .reduce((suma, producto) => suma + cantidades[producto.id], 0);

// "2 x Coca-Cola 1.5L, 1 x Canasta huevos": queda como descripcion del gasto.
export const describirMamita = (cantidades) => elegidos(cantidades)
  .map((producto) => `${cantidades[producto.id]} x ${producto.nombre}`)
  .join(', ');
