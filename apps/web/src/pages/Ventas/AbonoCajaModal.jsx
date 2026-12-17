import { useState } from 'react';
import Modal from '../../components/Modal';
import { registrarIngresoCaja } from '../../api/cajaApi';
import { PAYMENT_METHODS } from '../../utils/paymentMethods';
import MoneyInput from './MoneyInput';

const BOTON_MEDIO = 'rounded-lg border px-2 py-2 text-xs font-semibold transition';

// Abono libre a la caja: solo monto, medio de pago y una descripcion opcional. No es una venta ni el abono de un cliente.
const Formulario = ({ onRegistrado, onClose }) => {
  const [monto, setMonto] = useState(0);
  const [descripcion, setDescripcion] = useState('');
  const [medio, setMedio] = useState('efectivo');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();
    if (!(monto > 0)) { setError('Ingresa un monto mayor a 0'); return; }
    setSaving(true);
    setError('');
    try {
      const ingreso = await registrarIngresoCaja({ monto, descripcion: descripcion.trim() || null, medio_pago: medio });
      await onRegistrado(ingreso);
    } catch (err) {
      setError(err.message || 'No se pudo registrar el abono');
      setSaving(false);
    }
  };

  return (
    <form className="space-y-4" onSubmit={handleSubmit}>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <MoneyInput id="abono-caja-monto" label="Monto" value={monto} onChange={setMonto} placeholder="Monto del abono" large />
      <div className="space-y-1">
        <label htmlFor="abono-caja-descripcion" className="text-sm font-semibold text-gray-700">Descripción <span className="font-normal text-gray-400">(opcional)</span></label>
        <input
          id="abono-caja-descripcion"
          type="text"
          value={descripcion}
          onChange={(event) => setDescripcion(event.target.value)}
          maxLength={255}
          placeholder="Ej. propina, devolución, sencillo"
          className="h-11 w-full rounded-lg border border-gray-300 px-3 text-sm focus:border-rosewood focus:outline-none focus:ring-2 focus:ring-rosewood/20"
        />
      </div>
      <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Medio de pago del abono">
        {PAYMENT_METHODS.map((met) => (
          <button
            key={met.id}
            type="button"
            role="radio"
            aria-checked={medio === met.id}
            onClick={() => setMedio(met.id)}
            className={`${BOTON_MEDIO} ${medio === met.id ? 'border-rosewood bg-rosewood text-white' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}
          >
            {met.emoji} {met.label}
          </button>
        ))}
      </div>
      <div className="flex gap-3 pt-1">
        <button type="button" onClick={onClose} className="flex-1 rounded-xl border border-gray-300 px-4 py-3 text-sm font-semibold text-gray-700 transition hover:bg-gray-50">Cancelar</button>
        <button type="submit" disabled={saving} className="flex-1 rounded-xl bg-rosewood px-4 py-3 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:bg-gray-300">
          {saving ? 'Guardando...' : 'Registrar abono'}
        </button>
      </div>
    </form>
  );
};

const AbonoCajaModal = ({ abierto, onRegistrado, onClose }) => (
  <Modal isOpen={abierto} onClose={onClose} title="Abono a caja" maxWidth="max-w-md">
    {abierto && <Formulario onRegistrado={onRegistrado} onClose={onClose} />}
  </Modal>
);

export default AbonoCajaModal;
