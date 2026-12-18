import { useState } from 'react';
import { apiPatch } from '../../api/httpClient';
import { resolveImageUrl } from '../../api/imagesApi';
import Modal from '../../components/Modal';
import { PIE_FIJO } from '../../components/modalClasses';
import { formatMoney } from '../../utils/format';
import MoneyInput from '../Ventas/MoneyInput';
import ImagenCampo from './ImagenCampo';
import { IMAGEN_VACIA, imagenCambio } from './imagenHelpers';
import { MARGEN_META, margen, precioSugerido } from './margenHelpers';

const INPUT = 'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-rosewood focus:outline-none';
const LABEL = 'mb-1 block text-xs font-semibold uppercase tracking-wide text-gray-500';


export const Margen = ({ costo, venta }) => {
  if (!(venta > 0)) return null;
  // Sin costo no hay ganancia que calcular: mostrar 100% engaña.
  if (!(costo > 0)) return <p className="text-xs text-gray-500">Escribe el costo para ver la ganancia.</p>;
  if (venta < costo) {
    return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm font-semibold text-red-700">Estás vendiendo por debajo del costo: pierdes {formatMoney(costo - venta)} por unidad.</p>;
  }
  const actual = margen(costo, venta);
  return (
    <p className={`text-xs ${actual < MARGEN_META ? 'text-amber-700' : 'text-gray-500'}`}>
      Margen: {actual}% (meta {MARGEN_META}%) · ganas {formatMoney(venta - costo)} por unidad.
      {actual < MARGEN_META && <> Para {MARGEN_META}% vende a {formatMoney(precioSugerido(costo))}.</>}
    </p>
  );
};

// Solo se envia lo que el usuario cambio: asi editar un precio nunca pisa el stock ni otros campos.
const diferencias = (producto, form, conProveedor = true) => {
  const cambios = {};
  const nombre = form.nombre.trim();
  const codigo = form.codigo_barras.trim() || null;
  const proveedor = form.proveedor_id ? Number(form.proveedor_id) : null;
  if (nombre !== producto.nombre) cambios.nombre = nombre;
  if (codigo !== (producto.codigo_barras || null)) cambios.codigo_barras = codigo;
  if (form.precio_costo !== Number(producto.precio_costo)) cambios.precio_costo = form.precio_costo;
  if (form.precio_venta !== Number(producto.precio_venta)) cambios.precio_venta = form.precio_venta;
  if (Number(form.stock_minimo) !== Number(producto.stock_minimo)) cambios.stock_minimo = Number(form.stock_minimo || 0);
  if (conProveedor && proveedor !== (producto.proveedor_id ?? null)) cambios.proveedor_id = proveedor;
  return cambios;
};

const Formulario = ({ producto, proveedores, confirmar, onSaved, onAjustar, onClose }) => {
  const [form, setForm] = useState({
    nombre: producto.nombre || '',
    codigo_barras: producto.codigo_barras || '',
    precio_costo: Number(producto.precio_costo || 0),
    precio_venta: Number(producto.precio_venta || 0),
    stock_minimo: String(producto.stock_minimo ?? 0),
    proveedor_id: producto.proveedor_id ? String(producto.proveedor_id) : '',
  });
  const [imagen, setImagen] = useState(IMAGEN_VACIA);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const campo = (nombre) => (valor) => setForm((actual) => ({ ...actual, [nombre]: valor }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    const cambios = diferencias(producto, form, Boolean(proveedores));
    const imagenCambia = imagenCambio(imagen);
    if (!form.nombre.trim()) { setError('El nombre del producto es obligatorio'); return; }
    if (!(form.precio_venta > 0)) { setError('El precio de venta debe ser mayor a 0'); return; }
    if (Number(form.stock_minimo) < 0) { setError('El stock mínimo no puede ser negativo'); return; }
    if (Object.keys(cambios).length === 0 && !imagenCambia) { setError('No hay cambios para guardar'); return; }
    if (form.precio_venta < form.precio_costo) {
      const seguro = await confirmar({ title: 'Precio por debajo del costo', message: `Vas a vender "${form.nombre.trim()}" a ${formatMoney(form.precio_venta)} y te cuesta ${formatMoney(form.precio_costo)}. ¿Guardar así?`, variant: 'primary' });
      if (!seguro) return;
    }
    setSaving(true);
    setError('');
    try {
      const payload = { ...cambios };
      if (imagenCambia) payload.imagen_url = imagen.quitar ? null : await resolveImageUrl(imagen.url.trim(), imagen.archivo);
      await apiPatch(`/api/productos/${producto.id}`, payload);
      await onSaved(form.nombre.trim());
    } catch (err) {
      setError(err.message || 'No se pudo actualizar el producto');
      setSaving(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={handleSubmit}>
      {error && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      <div>
        <label htmlFor="prod-nombre" className={LABEL}>Nombre</label>
        <input id="prod-nombre" type="text" value={form.nombre} onChange={(e) => campo('nombre')(e.target.value)} maxLength={120} className={INPUT} />
      </div>
      <div>
        <label htmlFor="prod-codigo" className={LABEL}>Código de barras</label>
        <input id="prod-codigo" type="text" value={form.codigo_barras} onChange={(e) => campo('codigo_barras')(e.target.value)} maxLength={64} className={INPUT} placeholder="Opcional" />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label htmlFor="prod-costo" className={LABEL}>Precio de costo</label>
          <MoneyInput id="prod-costo" label="Precio de costo" value={form.precio_costo} onChange={campo('precio_costo')} placeholder="0" />
        </div>
        <div>
          <label htmlFor="prod-venta" className={LABEL}>Precio de venta</label>
          <MoneyInput id="prod-venta" label="Precio de venta" value={form.precio_venta} onChange={campo('precio_venta')} placeholder="0" />
        </div>
      </div>
      <Margen costo={form.precio_costo} venta={form.precio_venta} />
      <div className="grid grid-cols-2 gap-3">
        <div>
          <span className={LABEL}>Stock actual</span>
          <div className="flex items-center justify-between rounded-lg border border-gray-200 bg-gray-50 px-3 py-2">
            <strong className="text-sm text-gray-900">{producto.stock_actual} u</strong>
            <button type="button" onClick={() => onAjustar(producto)} className="text-xs font-semibold text-rosewood underline-offset-2 hover:underline">Ajustar</button>
          </div>
        </div>
        <div>
          <label htmlFor="prod-minimo" className={LABEL}>Stock mínimo</label>
          <input id="prod-minimo" type="number" min="0" value={form.stock_minimo} onChange={(e) => campo('stock_minimo')(e.target.value)} className={INPUT} />
        </div>
      </div>
      {proveedores && (
        <div>
          <label htmlFor="prod-proveedor" className={LABEL}>Proveedor</label>
          <select id="prod-proveedor" value={form.proveedor_id} onChange={(e) => campo('proveedor_id')(e.target.value)} className={INPUT}>
            <option value="">Sin proveedor</option>
            {proveedores.filter((p) => p.activo).map((prov) => <option key={prov.id} value={prov.id}>{prov.nombre}</option>)}
          </select>
        </div>
      )}
      <ImagenCampo actual={producto.imagen_url} valor={imagen} onChange={setImagen} />
      <div className={`flex gap-2 ${PIE_FIJO}`}>
        <button type="button" onClick={onClose} className="flex-1 rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">Cancelar</button>
        <button type="submit" disabled={saving} className="flex-1 rounded-lg bg-rosewood px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:bg-gray-300">
          {saving ? 'Guardando...' : 'Guardar cambios'}
        </button>
      </div>
    </form>
  );
};

const EditarProductoModal = ({ producto, ...resto }) => (
  <Modal isOpen={producto !== null} onClose={resto.onClose} title="Editar producto">
    {producto && <Formulario key={producto.id} producto={producto} {...resto} />}
  </Modal>
);

export default EditarProductoModal;
