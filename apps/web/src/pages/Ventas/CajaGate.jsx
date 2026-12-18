import { useState } from 'react';
import { Lock } from 'lucide-react';
import { abrirCaja } from '../../api/cajaApi';
import MontoInicialCampo from '../Caja/MontoInicialCampo';
import { BASE_POR_DEFECTO, montoInicialListo } from '../Caja/cajaHelpers';

// Sin turno abierto el dinero no entra a ningun cuadre: el POS pide abrir la caja antes de vender.
const CajaGate = ({ onOpened }) => {
  const [monto, setMonto] = useState(BASE_POR_DEFECTO);
  const [sinEfectivo, setSinEfectivo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try {
      await abrirCaja({ monto_inicial: monto });
    } catch (err) {
      setError(err.message || 'No fue posible abrir la caja');
      setSaving(false);
      return;
    }
    // La caja ya quedo abierta: si falla la recarga no se presenta como error de apertura.
    try {
      await onOpened();
    } catch {
      setError('La caja se abrió, pero no se pudo actualizar la pantalla. Recarga la página.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="mx-auto mt-10 w-full max-w-md space-y-4 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"
    >
      <div className="flex items-center gap-3">
        <span className="rounded-full bg-amber-50 p-3 text-amber-600"><Lock className="h-5 w-5" aria-hidden="true" /></span>
        <div>
          <h2 className="text-lg font-bold text-gray-900">La caja está cerrada</h2>
          <p className="text-sm text-gray-500">Abre la caja para empezar a vender.</p>
        </div>
      </div>
      <div>
        <p className="mb-1 text-sm font-semibold text-gray-700">Base que queda en el cajón</p>
        <MontoInicialCampo id="caja-monto-inicial" label="Efectivo inicial" monto={monto} onMonto={setMonto} sinEfectivo={sinEfectivo} onSinEfectivo={setSinEfectivo} />
      </div>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={saving || !montoInicialListo(monto, sinEfectivo)}
        className="h-11 w-full rounded-xl bg-rosewood text-sm font-bold text-white transition hover:bg-rosewood/90 disabled:opacity-50"
      >
        {saving ? 'Abriendo…' : 'Abrir caja y vender'}
      </button>
    </form>
  );
};

export default CajaGate;
