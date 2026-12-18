import { useEffect, useRef, useState } from 'react';
import { Copy, History, MoreVertical, Pencil, RotateCcw, SlidersHorizontal, Star, Trash2 } from 'lucide-react';

const ITEM = 'flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-gray-50';

// Los tres puntitos de la tarjeta: reúne las acciones del producto en un menú que se cierra solo.
const MenuProducto = ({
  producto, canDeactivate, puedeEliminar = canDeactivate, etiquetaEliminar = 'Desactivar',
  onEditar, onAjustar, onHistorial, onEliminar, onReactivar, onFavorito, esFavorito = false, className = '',
}) => {
  const [abierto, setAbierto] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const raiz = useRef(null);
  const activo = producto.activo !== false;

  useEffect(() => {
    if (!abierto) return undefined;
    const cerrarFuera = (event) => { if (!raiz.current?.contains(event.target)) setAbierto(false); };
    const cerrarEsc = (event) => { if (event.key === 'Escape') setAbierto(false); };
    document.addEventListener('mousedown', cerrarFuera);
    document.addEventListener('keydown', cerrarEsc);
    return () => {
      document.removeEventListener('mousedown', cerrarFuera);
      document.removeEventListener('keydown', cerrarEsc);
    };
  }, [abierto]);

  const ejecutar = (accion) => () => { setAbierto(false); accion?.(producto); };

  const copiarCodigo = async () => {
    try {
      await navigator.clipboard.writeText(String(producto.codigo_barras));
      setCopiado(true);
      setTimeout(() => setCopiado(false), 1500);
    } catch {
      // Sin permiso del portapapeles no hay nada que hacer: el código sigue visible en la tarjeta.
    }
    setAbierto(false);
  };

  const sinAcciones = !activo && !canDeactivate;
  if (sinAcciones) return null;

  return (
    <div ref={raiz} className={className || 'relative shrink-0'}>
      <button
        type="button"
        onClick={() => setAbierto((v) => !v)}
        aria-label={`Más opciones de ${producto.nombre}`}
        aria-haspopup="menu"
        aria-expanded={abierto}
        className="rounded-lg p-1.5 text-gray-500 transition hover:bg-gray-100"
      >
        <MoreVertical className="h-5 w-5" aria-hidden="true" />
      </button>
      {copiado && <span role="status" className="absolute right-9 top-2 rounded bg-gray-800 px-2 py-0.5 text-xs text-white">Copiado</span>}
      {abierto && (
        <div role="menu" className="absolute right-0 z-20 mt-1 w-48 overflow-hidden rounded-xl border border-gray-200 bg-white py-1 shadow-lg">
          {activo ? (
            <>
              {onFavorito && (
                <button type="button" role="menuitem" className={ITEM} onClick={() => { setAbierto(false); onFavorito(producto.id); }}>
                  <Star className="h-4 w-4" aria-hidden="true" fill={esFavorito ? 'currentColor' : 'none'} /> {esFavorito ? 'Quitar de favoritos' : 'Marcar favorito'}
                </button>
              )}
              <button type="button" role="menuitem" className={ITEM} onClick={ejecutar(onEditar)}><Pencil className="h-4 w-4" aria-hidden="true" /> Editar</button>
              {onAjustar && <button type="button" role="menuitem" className={ITEM} onClick={ejecutar(onAjustar)}><SlidersHorizontal className="h-4 w-4" aria-hidden="true" /> Ajustar stock</button>}
              <button type="button" role="menuitem" className={ITEM} onClick={ejecutar(onHistorial)}><History className="h-4 w-4" aria-hidden="true" /> Historial de stock</button>
              {producto.codigo_barras && <button type="button" role="menuitem" className={ITEM} onClick={copiarCodigo}><Copy className="h-4 w-4" aria-hidden="true" /> Copiar código</button>}
              {puedeEliminar && (
                <button type="button" role="menuitem" className={`${ITEM} text-red-600 hover:bg-red-50`} onClick={ejecutar(onEliminar)}>
                  <Trash2 className="h-4 w-4" aria-hidden="true" /> {etiquetaEliminar}
                </button>
              )}
            </>
          ) : (
            <button type="button" role="menuitem" className={`${ITEM} text-emerald-700`} onClick={ejecutar(onReactivar)}>
              <RotateCcw className="h-4 w-4" aria-hidden="true" /> Reactivar
            </button>
          )}
        </div>
      )}
    </div>
  );
};

export default MenuProducto;
