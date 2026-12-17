import { useState } from 'react';
import { Minus, Plus } from 'lucide-react';
import { crearGasto } from '../../api/gastosApi';
import Modal from '../../components/Modal';
import { formatMoney } from '../../utils/format';
import { CATEGORIA_MAMITA, PRODUCTOS_MAMITA, describirMamita, totalMamita, unidadesMamita } from './mamita';

const PASO = 'flex h-8 w-8 items-center justify-center rounded-full border border-gray-300 text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40';

const Formulario = ({ onRegistrado, onClose }) => {
  const [cantidades, setCantidades] = useState({});
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const total = totalMamita(cantidades);

  const cambiar = (id, delta) => setCantidades((actual) => ({ ...actual, [id]: Math.max(0, (actual[id] || 0) + delta) }));

  const cobrar = async () => {
    if (total <= 0) return;
    setSaving(true);
    setError('');
    try {
      await crearGasto({ categoria: CATEGORIA_MAMITA, descripcion: describirMamita(cantidades), monto: total });
      await onRegistrado({ total, unidades: unidadesMamita(cantidades) });
    } catch (err) {
      setError(err.message || 'No se pudo registrar lo de Mamita');
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <ul className="divide-y divide-gray-100 rounded-xl border border-gray-200">
        {PRODUCTOS_MAMITA.map((producto) => {
          const cantidad = cantidades[producto.id] || 0;
          return (
            <li key={producto.id} className="flex items-center justify-between gap-3 px-3 py-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-gray-900">{producto.nombre}</p>
                <p className="text-xs text-gray-500">{formatMoney(producto.precio)} c/u</p>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" className={PASO} onClick={() => cambiar(producto.id, -1)} disabled={cantidad === 0} aria-label={`Quitar ${producto.nombre}`}>
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <span className="w-6 text-center text-sm font-bold tabular-nums" aria-label={`Cantidad de ${producto.nombre}`}>{cantidad}</span>
                <button type="button" className={PASO} onClick={() => cambiar(producto.id, 1)} aria-label={`Agregar ${producto.nombre}`}>
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
              <p className="w-20 text-right text-sm font-semibold tabular-nums text-gray-700">{cantidad > 0 ? formatMoney(producto.precio * cantidad) : ''}</p>
            </li>
          );
        })}
      </ul>
      <p className="rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
        Este valor sale del efectivo de la caja y se descuenta del producido del día. No cambia el inventario.
      </p>
      <div className="flex gap-3">
        <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-gray-300 px-4 py-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-50">Cancelar</button>
        <button
          type="button"
          onClick={cobrar}
          disabled={saving || total <= 0}
          className="flex-1 rounded-xl bg-rosewood px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:bg-gray-300"
        >
          {saving ? 'Guardando...' : `Cobrar ${formatMoney(total)}`}
        </button>
      </div>
    </div>
  );
};

const MamitaModal = ({ abierto, onRegistrado, onClose }) => (
  <Modal isOpen={abierto} onClose={onClose} title="Mamita" maxWidth="max-w-md">
    {abierto && <Formulario onRegistrado={onRegistrado} onClose={onClose} />}
  </Modal>
);

export default MamitaModal;
