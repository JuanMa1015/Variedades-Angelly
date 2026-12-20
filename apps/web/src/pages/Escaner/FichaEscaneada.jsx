import { CheckCircle2, Minus, Plus, TriangleAlert } from 'lucide-react';
import { formatMoney } from '../../utils/format';
import ProductImage from '../Ventas/ProductImage';

// Un producto leido con el celular: foto, nombre, precio y stock, con botones para sumar o restar en la venta del POS.
// `ficha`: { codigo, producto (o null si no existe), cantidad (lo que se ha mandado al POS), hora, error }.
const FichaEscaneada = ({ ficha, onAjustar, ocupado = false }) => {
  const { codigo, producto, cantidad, hora, error } = ficha;

  if (!producto) {
    return (
      <li className="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
        <span className="flex items-center gap-2 font-semibold tabular-nums">
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
          {codigo}
        </span>
        <span className="text-right text-xs">{error || 'No existe un producto con este código'}</span>
      </li>
    );
  }

  const stock = Number(producto.stock_actual || 0);
  const sinStock = stock <= 0;
  const puedeSumar = !sinStock && cantidad < stock && !ocupado;
  const puedeRestar = cantidad > 0 && !ocupado;

  return (
    <li className="rounded-xl border border-emerald-200 bg-white p-3 shadow-sm">
      <div className="flex gap-3">
        <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-lg">
          <ProductImage producto={producto} iconClass="text-3xl" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="line-clamp-2 text-sm font-bold leading-tight text-gray-900">{producto.nombre}</p>
          <p className="mt-0.5 text-base font-bold text-rosewood">{formatMoney(producto.precio_venta)}</p>
          <p className={`text-xs font-semibold ${sinStock ? 'text-red-600' : stock <= 3 ? 'text-amber-600' : 'text-gray-500'}`}>
            {sinStock ? 'Sin stock' : `Stock: ${stock}`}
          </p>
        </div>
        <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" aria-label="Enviado al POS" />
      </div>

      <div className="mt-2.5 flex items-center justify-between gap-2">
        <span className="text-xs tabular-nums text-gray-400">{codigo} · {hora}</span>
        <div className="flex items-center gap-1" role="group" aria-label={`Cantidad de ${producto.nombre} en la venta`}>
          <button
            type="button"
            onClick={() => onAjustar(codigo, -1)}
            disabled={!puedeRestar}
            aria-label={`Quitar una unidad de ${producto.nombre}`}
            className="flex h-11 w-11 items-center justify-center rounded-lg border border-gray-300 bg-white text-gray-700 active:bg-gray-100 disabled:opacity-40"
          >
            <Minus className="h-5 w-5" aria-hidden="true" />
          </button>
          <span className="min-w-10 text-center text-lg font-bold tabular-nums text-gray-900" aria-live="polite">{cantidad}</span>
          <button
            type="button"
            onClick={() => onAjustar(codigo, 1)}
            disabled={!puedeSumar}
            aria-label={`Agregar una unidad de ${producto.nombre}`}
            className="flex h-11 w-11 items-center justify-center rounded-lg bg-rosewood text-white active:opacity-80 disabled:opacity-40"
          >
            <Plus className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      </div>
      {error && <p className="mt-1.5 text-xs text-red-600" role="alert">{error}</p>}
    </li>
  );
};

export default FichaEscaneada;
