import { useEffect, useRef } from 'react';

// Un lector "teclea" el codigo de golpe (pocos milisegundos entre teclas) y termina con Enter;
// una persona escribe mucho mas despacio. Si el gap entre teclas supera esto, no es un escaneo.
const MAX_MS_ENTRE_TECLAS = 80;
const LARGO_MINIMO = 4;

const esCampoDeTexto = (el) => (
  !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
);

const dentroDeDialogo = (el) => !!el?.closest?.('[role="dialog"], [aria-modal="true"]');

// Captura el escaneo aunque el cursor no este en la barra (por ejemplo tras tocar una tarjeta o un boton).
// No interfiere cuando se escribe en un campo de texto ni cuando hay un cuadro de dialogo abierto: ahi manda lo que se teclea.
export const useCapturaEscaner = ({ enabled, onScan }) => {
  const alEscanear = useRef(onScan);
  useEffect(() => {
    alEscanear.current = onScan;
  });

  useEffect(() => {
    if (!enabled) return undefined;

    let buffer = '';
    let ultimaTecla = 0;

    const onKeyDown = (event) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      if (esCampoDeTexto(event.target) || dentroDeDialogo(event.target)) {
        buffer = '';
        return;
      }

      const ahora = Date.now();
      if (ahora - ultimaTecla > MAX_MS_ENTRE_TECLAS) buffer = '';
      ultimaTecla = ahora;

      if (event.key === 'Enter') {
        const codigo = buffer;
        buffer = '';
        if (codigo.length < LARGO_MINIMO) return;
        // Sin esto, el Enter del lector "pulsaria" el boton que tenga el foco (p. ej. la tarjeta recien tocada).
        event.preventDefault();
        alEscanear.current?.(codigo);
        return;
      }
      if (event.key.length === 1) buffer += event.key;
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [enabled]);
};
