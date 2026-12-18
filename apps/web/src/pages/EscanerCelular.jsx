import { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, MonitorSmartphone, TriangleAlert } from 'lucide-react';
import { fetchEstadoEscaner, publicarCodigo } from '../api/escanerApi';
import { pitar } from './Ventas/scanSound';

const FORMATOS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'];
const INTERVALO_LECTURA_MS = 120;
const MISMO_CODIGO_MS = 2500; // el mismo codigo seguido, con el producto aun frente a la camara, no se manda dos veces
const MAX_HISTORIAL = 6;

const soportaCamara = () => typeof window !== 'undefined'
  && 'BarcodeDetector' in window
  && !!navigator.mediaDevices?.getUserMedia;

// Pagina para el celular: lee codigos de barras con la camara y los manda al POS del PC (mismo usuario).
// Usa la deteccion nativa del navegador (Chrome en Android), rapida y sin librerias ni licencias.
const EscanerCelular = () => {
  const videoRef = useRef(null);
  const ultimo = useRef({ codigo: '', momento: 0 });
  const [fase, setFase] = useState(soportaCamara() ? 'iniciando' : 'sin-soporte');
  const [historial, setHistorial] = useState([]);
  const [posConectado, setPosConectado] = useState(null);

  const registrar = useCallback(async (codigo) => {
    const hora = new Date().toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    try {
      const respuesta = await publicarCodigo(codigo);
      setPosConectado(respuesta.pos_conectado);
      navigator.vibrate?.(60);
      pitar(true);
      setHistorial((actual) => [{ codigo, hora, ok: true }, ...actual].slice(0, MAX_HISTORIAL));
    } catch (err) {
      pitar(false);
      setHistorial((actual) => [{ codigo, hora, ok: false, error: err.message || 'No se pudo enviar' }, ...actual].slice(0, MAX_HISTORIAL));
    }
  }, []);

  // Camara + lectura continua.
  useEffect(() => {
    if (!soportaCamara()) return undefined;

    let activo = true;
    let flujo = null;
    let timer = null;
    let leyendo = false;

    const iniciar = async () => {
      try {
        flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
        if (!activo) {
          flujo.getTracks().forEach((pista) => pista.stop());
          return;
        }
        const video = videoRef.current;
        video.srcObject = flujo;
        await video.play();

        const soportados = await window.BarcodeDetector.getSupportedFormats?.().catch(() => FORMATOS) ?? FORMATOS;
        const detector = new window.BarcodeDetector({ formats: FORMATOS.filter((f) => soportados.includes(f)) });
        setFase('listo');

        timer = setInterval(async () => {
          if (leyendo || video.readyState < 2) return;
          leyendo = true;
          try {
            const [lectura] = await detector.detect(video);
            const codigo = lectura?.rawValue?.trim();
            const ahora = Date.now();
            if (codigo && !(codigo === ultimo.current.codigo && ahora - ultimo.current.momento < MISMO_CODIGO_MS)) {
              ultimo.current = { codigo, momento: ahora };
              await registrar(codigo);
            } else if (codigo) {
              ultimo.current.momento = ahora; // sigue frente a la camara: se extiende la espera
            }
          } catch {
            // Un cuadro sin codigo legible no es un error.
          } finally {
            leyendo = false;
          }
        }, INTERVALO_LECTURA_MS);
      } catch {
        if (activo) setFase('sin-camara');
      }
    };

    void iniciar();
    return () => {
      activo = false;
      clearInterval(timer);
      flujo?.getTracks().forEach((pista) => pista.stop());
    };
  }, [registrar]);

  // Avisa si hay un POS abierto escuchando (el POS consulta cada segundo).
  useEffect(() => {
    if (fase !== 'listo') return undefined;
    let activo = true;
    const consultar = async () => {
      try {
        const estado = await fetchEstadoEscaner();
        if (activo) setPosConectado(estado.pos_conectado);
      } catch {
        if (activo) setPosConectado(null);
      }
    };
    void consultar();
    const timer = setInterval(consultar, 3000);
    return () => {
      activo = false;
      clearInterval(timer);
    };
  }, [fase]);

  if (fase === 'sin-soporte') {
    return (
      <Aviso titulo="Este navegador no puede leer códigos con la cámara">
        Abre esta página en <strong>Chrome para Android</strong>. En iPhone aún no está disponible; usa un lector USB o Bluetooth.
      </Aviso>
    );
  }
  if (fase === 'sin-camara') {
    return (
      <Aviso titulo="No se pudo abrir la cámara">
        Permite el acceso a la cámara en el navegador (candado junto a la dirección) y vuelve a abrir esta página.
      </Aviso>
    );
  }

  return (
    <div className="mx-auto flex max-w-md flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-lg font-bold text-gray-900"><Camera className="h-5 w-5 text-rosewood" aria-hidden="true" /> Escáner del celular</h1>
        <EstadoPos conectado={posConectado} />
      </div>

      <div className="relative overflow-hidden rounded-2xl bg-black">
        <video ref={videoRef} playsInline muted className="aspect-[4/3] w-full object-cover" aria-label="Vista de la cámara" />
        <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-xl border-2 border-white/80" aria-hidden="true" />
        {fase === 'iniciando' && <p className="absolute inset-0 flex items-center justify-center text-sm text-white">Abriendo la cámara...</p>}
      </div>
      <p className="text-center text-sm text-gray-500">Apunta al código de barras dentro del recuadro. Se envía solo al POS del computador.</p>

      <ul className="space-y-1.5" aria-label="Últimos escaneos">
        {historial.map((item, indice) => (
          <li key={`${item.hora}-${indice}`} className={`flex items-center justify-between gap-2 rounded-lg border px-3 py-2 text-sm ${item.ok ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-red-200 bg-red-50 text-red-700'}`}>
            <span className="flex items-center gap-2 font-semibold tabular-nums">
              {item.ok ? <CheckCircle2 className="h-4 w-4" aria-hidden="true" /> : <TriangleAlert className="h-4 w-4" aria-hidden="true" />}
              {item.codigo}
            </span>
            <span className="text-xs">{item.ok ? item.hora : item.error}</span>
          </li>
        ))}
      </ul>
    </div>
  );
};

const EstadoPos = ({ conectado }) => {
  if (conectado == null) return null;
  return conectado
    ? <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700"><MonitorSmartphone className="h-3.5 w-3.5" aria-hidden="true" /> POS conectado</span>
    : <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700"><MonitorSmartphone className="h-3.5 w-3.5" aria-hidden="true" /> Abre el POS en el computador</span>;
};

const Aviso = ({ titulo, children }) => (
  <div className="mx-auto mt-8 max-w-md rounded-2xl border border-amber-200 bg-amber-50 p-6 text-amber-900">
    <p className="flex items-center gap-2 font-bold"><TriangleAlert className="h-5 w-5" aria-hidden="true" /> {titulo}</p>
    <p className="mt-2 text-sm">{children}</p>
  </div>
);

export default EscanerCelular;
