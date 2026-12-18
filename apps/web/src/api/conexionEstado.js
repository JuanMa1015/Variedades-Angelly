import { useSyncExternalStore } from 'react';

// Estado global de la conexion con el servidor: el cliente HTTP avisa cuando una lectura se esta reintentando
// (servidor dormido, red caida) para que la pantalla lo muestre en vez de quedarse vacia sin explicacion.
// Es un contador: con varias lecturas a la vez, una que termina bien no apaga el aviso de otra que sigue reintentando.
let reintentos = 0;
const oyentes = new Set();

const emitir = () => oyentes.forEach((oyente) => oyente());

// Registra una lectura que esta reintentando y devuelve la funcion que la da por terminada (se puede llamar varias veces).
export const iniciarReintento = () => {
  reintentos += 1;
  if (reintentos === 1) emitir();

  let liberado = false;
  return () => {
    if (liberado) return;
    liberado = true;
    reintentos -= 1;
    if (reintentos === 0) emitir();
  };
};

export const estaReintentando = () => reintentos > 0;

const suscribir = (oyente) => {
  oyentes.add(oyente);
  return () => oyentes.delete(oyente);
};

export const useServidorLento = () => useSyncExternalStore(suscribir, estaReintentando, () => false);
