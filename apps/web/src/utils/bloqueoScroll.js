// Bloqueo del scroll de la pagina con contador. Varios cuadros (o el menu movil) pueden pedir el bloqueo a la vez,
// y se desbloquea solo cuando se liberan TODOS. Antes cada uno guardaba y restauraba "lo que habia": si dos se
// cerraban a la vez, el ultimo restauraba `hidden` y la pagina se quedaba sin barra ni scroll hasta recargar.
let bloqueos = 0;
let valorOriginal = '';

export const bloquearScroll = () => {
  if (bloqueos === 0) {
    valorOriginal = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  bloqueos += 1;

  let liberado = false;
  return () => {
    if (liberado) return;
    liberado = true;
    bloqueos -= 1;
    if (bloqueos === 0) document.body.style.overflow = valorOriginal;
  };
};
