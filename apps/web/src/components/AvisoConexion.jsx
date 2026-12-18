import { useServidorLento } from '../api/conexionEstado';

// Banner global: aparece solo cuando el servidor tarda (p. ej. esta despertando) y se reintenta la lectura.
const AvisoConexion = () => {
  const lento = useServidorLento();
  if (!lento) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[100] bg-amber-100 px-4 py-2 text-center text-sm font-medium text-amber-900 shadow"
    >
      El servidor está tardando en responder (puede estar despertando). Reintentando automáticamente…
    </div>
  );
};

export default AvisoConexion;
