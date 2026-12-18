import { useEffect, useRef } from 'react';
import { leerCodigos } from '../../api/escanerApi';

const INTERVALO_MS = 1000;

// Recibe los codigos que el celular lee con su camara (pagina /escaner) y los entrega al POS como si se hubieran escaneado aqui.
// La primera consulta solo fija el punto de partida: un escaneo viejo no se agrega al abrir la pantalla.
// Si una consulta falla (sin red un momento) se ignora y se reintenta en el siguiente ciclo.
export const useEscanerRemoto = ({ enabled, onScan, intervaloMs = INTERVALO_MS }) => {
  const alEscanear = useRef(onScan);
  useEffect(() => {
    alEscanear.current = onScan;
  });

  useEffect(() => {
    if (!enabled) return undefined;

    let activo = true;
    let enCurso = false;
    let ultimoId = null;

    const sondear = async () => {
      if (enCurso) return;
      enCurso = true;
      try {
        const respuesta = await leerCodigos(ultimoId);
        if (!activo) return;
        ultimoId = respuesta.ultimo_id;
        respuesta.codigos.forEach((item) => alEscanear.current?.(item.codigo));
      } catch {
        // Se reintenta en el siguiente ciclo.
      } finally {
        enCurso = false;
      }
    };

    void sondear();
    const timer = setInterval(sondear, intervaloMs);
    return () => {
      activo = false;
      clearInterval(timer);
    };
  }, [enabled, intervaloMs]);
};
