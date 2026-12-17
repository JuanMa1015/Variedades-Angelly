import { useMemo, useState } from 'react';
import { Search, Wallet } from 'lucide-react';
import Modal from '../../components/Modal';
import { formatMoney } from '../../utils/format';
import AbonoModal from '../ClientesTienda/AbonoModal';

// Abonos desde el punto de venta: se elige al cliente que debe y se registra el abono sin salir de Ventas.
// Los abonos en efectivo suman a la caja abierta, igual que desde «Clientes».
const AbonosVentaModal = ({ abierto, clientes, onRegistrado, onClose }) => {
  const [texto, setTexto] = useState('');
  const [elegido, setElegido] = useState(null);

  const conDeuda = useMemo(() => {
    const term = texto.trim().toLowerCase();
    return clientes
      .filter((cliente) => Number(cliente.deuda_total || 0) > 0)
      .filter((cliente) => !term || String(cliente.nombre || '').toLowerCase().includes(term))
      .sort((a, b) => Number(b.deuda_total) - Number(a.deuda_total));
  }, [clientes, texto]);

  const cerrar = () => { setElegido(null); setTexto(''); onClose(); };

  if (elegido) {
    return <AbonoModal cliente={elegido} onRegistrado={onRegistrado} onClose={cerrar} />;
  }

  return (
    <Modal isOpen={abierto} onClose={cerrar} title="Abonos de clientes" maxWidth="max-w-lg">
      <div className="space-y-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden="true" />
          <input
            type="text"
            value={texto}
            onChange={(event) => setTexto(event.target.value)}
            placeholder="Buscar cliente"
            aria-label="Buscar cliente con deuda"
            autoFocus
            className="h-10 w-full rounded-lg border border-gray-300 pl-9 pr-3 text-sm focus:border-rosewood focus:outline-none focus:ring-2 focus:ring-rosewood/20"
          />
        </div>
        {conDeuda.length === 0 ? (
          <p className="rounded-lg border border-dashed border-gray-300 bg-gray-50 p-4 text-center text-sm text-gray-500">
            {texto.trim() ? 'Ningún cliente con deuda coincide con la búsqueda.' : 'Ningún cliente le debe a la tienda.'}
          </p>
        ) : (
          <ul className="max-h-80 divide-y divide-gray-100 overflow-y-auto rounded-lg border border-gray-200">
            {conDeuda.map((cliente) => (
              <li key={cliente.id} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-gray-900">{cliente.nombre}</p>
                  <p className="text-xs text-gray-500">Debe {formatMoney(cliente.deuda_total)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setElegido(cliente)}
                  aria-label={`Abonar a ${cliente.nombre}`}
                  className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-rosewood px-3 py-1.5 text-xs font-semibold text-white transition hover:opacity-90"
                >
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" /> Abonar
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
};

export default AbonosVentaModal;
