"""Movimientos de un turno de caja: lo que explica el efectivo esperado (ventas, abonos, gastos y compras)."""

from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.orm import Session

from src.api.schemas.caja import MovimientoCajaResponse, ResumenTurnoResponse
from src.infrastructure.database.models import (
    AbonoCarteraModel,
    AbonoTiendaModel,
    CierreCajaModel,
    ClienteFiadoTiendaModel,
    ClienteModel,
    DevolucionVentaModel,
    FacturaCompraModel,
    GastoModel,
    IngresoCajaModel,
    ProveedorModel,
    VentaModel,
)
from src.infrastructure.repositories.ingresos import cobrado_en_venta


def _del_turno(modelo, caja: CierreCajaModel, hasta: datetime):
    """Lo asociado al turno; para turnos viejos (sin ``caja_id``) se usa el rango de fechas."""
    return or_(
        modelo.caja_id == caja.id,
        and_(modelo.caja_id.is_(None), modelo.fecha >= caja.fecha_apertura, modelo.fecha <= hasta),
    )


def _nombres(db: Session, modelo, ids: set[int]) -> dict[int, str]:
    if not ids:
        return {}
    filas = db.execute(select(modelo.id, modelo.nombre).where(modelo.id.in_(ids))).all()
    return {fila.id: fila.nombre for fila in filas}


def _ventas(db: Session, caja: CierreCajaModel, hasta: datetime) -> list[MovimientoCajaResponse]:
    filas = db.execute(
        select(VentaModel, cobrado_en_venta().label("cobrado")).where(_del_turno(VentaModel, caja, hasta), VentaModel.fuera_de_caja.is_(False)),
    ).all()
    clientes = _nombres(db, ClienteModel, {v.cliente_id for v, _ in filas if v.cliente_id})
    tienda = _nombres(db, ClienteFiadoTiendaModel, {v.cliente_tienda_id for v, _ in filas if v.cliente_tienda_id})
    movimientos = []
    for venta, cobrado in filas:
        nombre = clientes.get(venta.cliente_id) or tienda.get(venta.cliente_tienda_id)
        movimientos.append(
            MovimientoCajaResponse(
                tipo="venta",
                id=venta.id,
                fecha=venta.fecha,
                descripcion=f"Venta #{venta.id}" + (f" · {nombre}" if nombre else ""),
                metodo_pago=venta.metodo_pago,
                monto=float(cobrado or 0.0),
                total=float(venta.total),
                es_fiado=bool(venta.es_fiado),
                anulada=bool(venta.anulada),
            ),
        )
    return movimientos


def _abonos(db: Session, caja: CierreCajaModel, hasta: datetime) -> list[MovimientoCajaResponse]:
    movimientos = []
    for modelo, tipo, modelo_cliente in (
        (AbonoTiendaModel, "abono_tienda", ClienteFiadoTiendaModel),
        (AbonoCarteraModel, "abono_cartera", ClienteModel),
    ):
        consulta = select(modelo).where(_del_turno(modelo, caja, hasta))
        if modelo is AbonoCarteraModel:
            consulta = consulta.where(AbonoCarteraModel.fuera_de_caja.is_(False), AbonoCarteraModel.anulado.is_(False))  # los cobros del modulo de cartera no pasan por la caja
        abonos = db.execute(consulta).scalars().all()
        nombres = _nombres(db, modelo_cliente, {a.cliente_id for a in abonos})
        movimientos.extend(
            MovimientoCajaResponse(
                tipo=tipo,
                id=a.id,
                fecha=a.fecha,
                descripcion=f"Abono · {nombres.get(a.cliente_id, 'cliente')}",
                metodo_pago=a.metodo_pago,
                monto=0.0 if a.anulado else float(a.monto),
                total=float(a.monto) if a.anulado else None,
                anulada=bool(a.anulado),
            )
            for a in abonos
        )
    return movimientos


def _gastos(db: Session, caja: CierreCajaModel, hasta: datetime) -> list[MovimientoCajaResponse]:
    gastos = db.execute(select(GastoModel).where(_del_turno(GastoModel, caja, hasta))).scalars().all()
    return [
        MovimientoCajaResponse(
            tipo="gasto",
            id=g.id,
            fecha=g.fecha,
            descripcion=f"{g.categoria} · {g.descripcion}",
            metodo_pago=g.medio_pago,
            monto=float(g.monto),
            total=float(g.monto),
            anulada=bool(g.anulado),
        )
        for g in gastos
    ]


def _ingresos(db: Session, caja: CierreCajaModel) -> list[MovimientoCajaResponse]:
    """Abonos libres a la caja (monto y descripcion opcional)."""
    ingresos = db.execute(select(IngresoCajaModel).where(IngresoCajaModel.caja_id == caja.id)).scalars().all()
    return [
        MovimientoCajaResponse(
            tipo="ingreso_caja",
            id=i.id,
            fecha=i.fecha,
            descripcion=i.descripcion or "Abono a caja",
            metodo_pago=i.medio_pago,
            monto=0.0 if i.anulado else float(i.monto),
            total=float(i.monto) if i.anulado else None,
            anulada=bool(i.anulado),
        )
        for i in ingresos
    ]


def _devoluciones(db: Session, caja: CierreCajaModel) -> list[MovimientoCajaResponse]:
    """Dinero devuelto a clientes en este turno (solo lo que realmente salio; lo que bajo una deuda no mueve la caja)."""
    devoluciones = db.execute(select(DevolucionVentaModel).where(DevolucionVentaModel.caja_id == caja.id)).scalars().all()
    return [
        MovimientoCajaResponse(
            tipo="devolucion",
            id=d.id,
            fecha=d.fecha,
            descripcion=f"Devolución · venta #{d.venta_id}",
            metodo_pago=d.metodo_pago,
            monto=float(d.monto_reembolsado),
            total=float(d.total_devuelto),
        )
        for d in devoluciones
    ]


def _compras(db: Session, caja: CierreCajaModel) -> list[MovimientoCajaResponse]:
    """Facturas de compra del turno (solo las que quedaron en esta caja; no hay turnos viejos que reconstruir)."""
    facturas = db.execute(select(FacturaCompraModel).where(FacturaCompraModel.caja_id == caja.id)).scalars().all()
    proveedores = _nombres(db, ProveedorModel, {f.proveedor_id for f in facturas})
    return [
        MovimientoCajaResponse(
            tipo="compra",
            id=f.id,
            fecha=f.fecha_creacion,
            descripcion=f"Factura #{f.id} · {proveedores.get(f.proveedor_id, 'proveedor')}",
            metodo_pago=f.medio_pago if f.medio_pago in ("efectivo", "transferencia", "tarjeta") else None,
            monto=float(f.total_factura),
            total=float(f.total_factura),
            anulada=bool(f.anulada),
        )
        for f in facturas
    ]


def movimientos_de_turno(db: Session, caja: CierreCajaModel) -> list[MovimientoCajaResponse]:
    """Ventas (lo cobrado), abonos y gastos del turno, del mas reciente al mas antiguo."""
    hasta = caja.fecha_cierre or datetime.now(UTC).replace(tzinfo=None)
    todos = [
        *_ventas(db, caja, hasta), *_abonos(db, caja, hasta), *_gastos(db, caja, hasta),
        *_ingresos(db, caja), *_compras(db, caja), *_devoluciones(db, caja),
    ]
    return sorted(todos, key=lambda m: m.fecha, reverse=True)


def resumen_de_turno(db: Session, caja: CierreCajaModel) -> ResumenTurnoResponse:
    """Cifras del turno (ventas, anuladas, descuentos, devoluciones, abonos, gastos y compras)."""
    hasta = caja.fecha_cierre or datetime.now(UTC).replace(tzinfo=None)

    vigentes = (_del_turno(VentaModel, caja, hasta), VentaModel.fuera_de_caja.is_(False), VentaModel.anulada.is_(False))
    ventas, vendido, a_credito, descuentos = db.execute(
        select(
            func.count(VentaModel.id),
            func.coalesce(func.sum(VentaModel.total - VentaModel.total_devuelto), 0.0),
            func.coalesce(func.sum(case((VentaModel.es_fiado.is_(True), VentaModel.total - VentaModel.total_devuelto), else_=0.0)), 0.0),
            func.coalesce(func.sum(VentaModel.descuento_manual + VentaModel.descuento_puntos), 0.0),
        ).where(*vigentes),
    ).one()
    anuladas = db.execute(
        select(func.count(VentaModel.id)).where(_del_turno(VentaModel, caja, hasta), VentaModel.fuera_de_caja.is_(False), VentaModel.anulada.is_(True)),
    ).scalar_one()

    devoluciones, devuelto = db.execute(
        select(func.count(DevolucionVentaModel.id), func.coalesce(func.sum(DevolucionVentaModel.monto_reembolsado), 0.0)).where(
            DevolucionVentaModel.caja_id == caja.id,
        ),
    ).one()

    abonos, abonos_total = 0, 0.0
    for modelo in (AbonoTiendaModel, AbonoCarteraModel):
        consulta = select(func.count(modelo.id), func.coalesce(func.sum(modelo.monto), 0.0)).where(_del_turno(modelo, caja, hasta), modelo.anulado.is_(False))
        if modelo is AbonoCarteraModel:
            consulta = consulta.where(AbonoCarteraModel.fuera_de_caja.is_(False))
        cantidad, monto = db.execute(consulta).one()
        abonos += int(cantidad or 0)
        abonos_total += float(monto or 0)

    # Abonos libres a la caja: suman al efectivo esperado igual que un cobro, asi que el resumen los cuenta aparte.
    ingresos, ingresos_total = db.execute(
        select(func.count(IngresoCajaModel.id), func.coalesce(func.sum(IngresoCajaModel.monto), 0.0)).where(
            IngresoCajaModel.caja_id == caja.id, IngresoCajaModel.anulado.is_(False),
        ),
    ).one()

    gastos, gastos_total = db.execute(
        select(func.count(GastoModel.id), func.coalesce(func.sum(GastoModel.monto), 0.0)).where(_del_turno(GastoModel, caja, hasta), GastoModel.anulado.is_(False)),
    ).one()
    compras, compras_total = db.execute(
        select(func.count(FacturaCompraModel.id), func.coalesce(func.sum(FacturaCompraModel.total_factura), 0.0)).where(
            FacturaCompraModel.caja_id == caja.id, FacturaCompraModel.anulada.is_(False),
        ),
    ).one()

    return ResumenTurnoResponse(
        ventas=int(ventas or 0),
        vendido=round(float(vendido or 0), 2),
        ventas_a_credito=round(float(a_credito or 0), 2),
        ventas_anuladas=int(anuladas or 0),
        descuentos=round(float(descuentos or 0), 2),
        devoluciones=int(devoluciones or 0),
        devuelto_en_dinero=round(float(devuelto or 0), 2),
        abonos=abonos,
        abonos_total=round(abonos_total, 2),
        ingresos_caja=int(ingresos or 0),
        ingresos_caja_total=round(float(ingresos_total or 0), 2),
        gastos=int(gastos or 0),
        gastos_total=round(float(gastos_total or 0), 2),
        compras=int(compras or 0),
        compras_total=round(float(compras_total or 0), 2),
    )
