import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import Modal from '../../components/Modal';

// Como usar el celular de lector: abrir /escaner en el celular con el mismo usuario; el POS lo recibe solo.
const EscanerCelularModal = ({ abierto, onClose }) => {
  const [copiado, setCopiado] = useState(false);
  const enlace = `${window.location.origin}/escaner`;

  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(enlace);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Sin permiso de portapapeles el enlace sigue visible para copiarlo a mano.
    }
  };

  return (
    <Modal isOpen={abierto} onClose={onClose} title="Usar el celular como lector" maxWidth="max-w-md">
      <ol className="list-decimal space-y-2 pl-5 text-sm text-gray-700">
        <li>En el celular abre <strong>Chrome</strong> e inicia sesión con <strong>este mismo usuario</strong>.</li>
        <li>Entra a la dirección de abajo y permite el acceso a la cámara.</li>
        <li>Deja esta pantalla del POS abierta y apunta al código de barras: el producto se agrega aquí solo.</li>
      </ol>
      <div className="mt-4 flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 p-2">
        <code className="min-w-0 flex-1 truncate px-1 text-sm text-gray-800">{enlace}</code>
        <button
          type="button"
          onClick={copiar}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-gray-300 bg-white px-3 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50"
        >
          {copiado ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
          {copiado ? 'Copiado' : 'Copiar'}
        </button>
      </div>
      <p className="mt-3 text-xs text-gray-500">Gratis y sin límite de escaneos. Los códigos viajan por tu propio servidor y no se guardan. Con un lector USB o Bluetooth no hace falta nada de esto.</p>
    </Modal>
  );
};

export default EscanerCelularModal;
