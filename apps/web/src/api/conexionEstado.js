import { useSyncExternalStore } from 'react';

// Estado global de la conexion con el servidor: el cliente HTTP avisa cuando una lectura se esta reintentando
// (servidor dormido, red caida) para que la pantalla lo muestre en vez de quedarse vacia sin explicacion.
let reintentando = false;
const oyentes = new Set();

const emitir = () => oyentes.forEach((oyente) => oyente());

export const marcarReintentando = (valor) => {
  if (reintentando === valor) return;
  reintentando = valor;
  emitir();
};

export const estaReintentando = () => reintentando;

const suscribir =(oyente) => {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
};

export const useServidorLento = () => useSyncExternalStore(suscribir, estaReintentando, () => false);
