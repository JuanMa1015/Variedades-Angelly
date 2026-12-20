import { useEffect, useRef } from 'react';
import { leerCodigos } from '../../api/escanerApi';

const INTERVALO_MS = 1000; // mientras el celular esta en uso
const INTERVALO_OCIOSO_MS = 5000; // el resto del tiempo: 5 veces menos consultas al servidor y a la base

// Recibe los codigos que el celular lee con su camara (pagina /escaner) y los entrega al POS como si se hubieran escaneado aqui:
// `onScan(codigo, cantidad)`, con cantidad 1 en un escaneo normal y +n / -n cuando se ajusta con los botones del celular.
// La primera consulta solo fija el punto de partida: un escaneo viejo no se agrega al abrir la pantalla.
// El servidor avisa si el celular esta en uso (`celular_activo`): consulta cada segundo solo entonces.
// Si una consulta falla (sin red un momento) se ignora y se reintenta en el siguiente ciclo.
export const useEscanerRemoto = ({ enabled, onScan, intervaloMs = INTERVALO_MS, intervaloOciosoMs = INTERVALO_OCIOSO_MS }) => {
  const alEscanear = useRef(onScan);
  useEffect(() => {
    alEscanear.current = onScan;
  });

  useEffect(() => {
    if (!enabled) return undefined;

    let montado = true;
    let ultimoId = null;
    let celularActivo = false;
    let temporizador = null;

    const sondear = async () => {
      try {
        const respuesta = await leerCodigos(ultimoId);
        if (!montado) return;
        ultimoId = respuesta.ultimo_id;
        celularActivo = Boolean(respuesta.celular_activo);
        respuesta.codigos.forEach((item) => alEscanear.current?.(item.codigo, item.cantidad ?? 1));
      } catch {
        // Se reintenta en el siguiente ciclo, con el ritmo que ya se tenia.
      }
      if (montado) temporizador = setTimeout(sondear, celularActivo ? intervaloMs : intervaloOciosoMs);
    };

    void sondear();
    return () => {
      montado = false;
      clearTimeout(temporizador);
    };
  }, [enabled, intervaloMs, intervaloOciosoMs]);
};
