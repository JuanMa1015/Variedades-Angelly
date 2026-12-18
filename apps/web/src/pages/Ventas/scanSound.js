// Pitido de confirmacion al escanear: agudo si se agrego el producto, grave y largo si hubo error.
// El cajero escucha en vez de mirar la pantalla. Sin audio disponible (o bloqueado) no pasa nada.
let contexto = null;

export const pitar = (ok = true) => {
  try {
    const Audio = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!Audio) return;
    contexto = contexto || new Audio();
    const oscilador = contexto.createOscillator();
    const volumen = contexto.createGain();
    oscilador.frequency.value = ok ? 1200 : 220;
    volumen.gain.value = 0.08;
    oscilador.connect(volumen);
    volumen.connect(contexto.destination);
    oscilador.start();
    oscilador.stop(contexto.currentTime + (ok ? 0.08 : 0.3));
  } catch {
    // Sin sonido el escaneo funciona igual.
  }
};
