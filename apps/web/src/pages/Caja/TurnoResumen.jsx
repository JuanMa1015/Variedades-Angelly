import { Banknote, CreditCard, Receipt, Smartphone, Wallet } from 'lucide-react';
import { formatMoney } from '../../utils/format';
import { sinBase } from './cajaHelpers';
import ResumenDelTurno from './ResumenDelTurno';

const Tarjeta = ({ icono, titulo, valor, detalle, tono = 'text-gray-900', fondo = 'bg-white' }) => {
  const Icono = icono;
  return (
    <div className={`rounded-2xl border border-gray-200 p-4 shadow-sm ${fondo}`}>
      <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
        <Icono className="h-4 w-4" aria-hidden="true" /> {titulo}
      </div>
      <p className={`mt-1 text-2xl font-black tabular-nums ${tono}`}>{valor}</p>
      {detalle && <p className="text-xs text-gray-500">{detalle}</p>}
    </div>
  );
};

// Cifras del turno. Cada medio de pago va aparte: el efectivo es lo que debe haber en el cajon,
// transferencias y tarjeta se comparan con el celular y el datafono.
const TurnoResumen = ({ caja, version = 0 }) => (
  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
    {caja.saldo_esperado != null ? (
      <Tarjeta
        icono={Wallet}
        titulo="Efectivo esperado"
        valor={formatMoney(sinBase(caja.saldo_esperado, caja))}
        detalle={`Ventas − gastos. La base de ${formatMoney(caja.monto_inicial)} no cuenta, se queda en el cajón`}
        tono="text-rosewood"
        fondo="bg-rosewood/5"
      />
    ) : (
      <Tarjeta icono={Wallet} titulo="Base del cajón" valor={formatMoney(caja.monto_inicial)} detalle="Se queda siempre; no cuenta al cerrar" />
    )}
    <Tarjeta icono={Banknote} titulo="Efectivo" valor={formatMoney(caja.monto_ventas_efectivo)} detalle="Ventas y abonos en efectivo" tono="text-emerald-700" />
    <Tarjeta icono={Smartphone} titulo="Transferencias" valor={formatMoney(caja.monto_ventas_transferencia)} detalle="Nequi y otras" tono="text-blue-700" />
    <Tarjeta icono={CreditCard} titulo="Tarjeta" valor={formatMoney(caja.monto_ventas_tarjeta)} detalle="Datáfono" tono="text-sky-700" />
    <div className="col-span-2 space-y-1 rounded-xl bg-gray-50 px-4 py-2 text-sm text-gray-600 lg:col-span-4">
      <p className="flex items-center gap-2">
        <Banknote className="h-4 w-4 text-emerald-600" aria-hidden="true" />
        Cobrado en el turno (sin la base):<strong className="text-emerald-700">{formatMoney(caja.total_ingresos)}</strong>
      </p>
      <p className="flex items-center gap-2">
        <Receipt className="h-4 w-4 text-red-500" aria-hidden="true" />
        Gastos y compras pagados en efectivo: <strong className="text-red-700">{formatMoney(caja.monto_gastos)}</strong>
      </p>
    </div>
    <div className="col-span-2 lg:col-span-4"><ResumenDelTurno cajaId={caja.id} version={version} /></div>
  </div>
);

export default TurnoResumen;
