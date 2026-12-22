"""Escaner con el celular: el celular publica el codigo leido y el POS del PC lo recoge."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.api.dependencies import AuthenticatedUser, require_roles
from src.api.limiter import limiter
from src.api.services.escaner import buzon_escaner
from src.infrastructure.database.connection import get_db
from src.infrastructure.database.models import ProductoModel

router = APIRouter(prefix="/api/escaner", tags=["escaner"])

# Mismas personas que usan el POS: vendedor (y superadmin, que siempre pasa).
_puede_vender = require_roles("vendedor")
# El sondeo (POS cada pocos segundos, celular cada 3) toma la identidad solo del token: no consulta la base y deja
# dormir a Neon (plan gratis). El buzon es un dato efimero en memoria con codigos de barras, nada sensible.
_puede_sondear = require_roles("vendedor", desde_la_base=False)

MAX_CANTIDAD = 99


class CodigoEscaneadoRequest(BaseModel):
    # Codigos de barras de productos: digitos (EAN/UPC) o alfanumericos (Code 128).
    codigo: str = Field(min_length=4, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")
    # Unidades a sumar (+) o restar (-) en el carrito del POS: 1 es un escaneo normal; los botones del celular mandan +1 / -1.
    cantidad: int = Field(default=1, ge=-MAX_CANTIDAD, le=MAX_CANTIDAD)

    @field_validator("cantidad")
    @classmethod
    def _no_cero(cls, valor: int) -> int:
        if valor == 0:
            raise ValueError("La cantidad no puede ser 0")
        return valor


class ProductoEscaneado(BaseModel):
    """Lo que el celular muestra del producto que acaba de leer (sin costos)."""

    id: int
    nombre: str
    precio_venta: float
    stock_actual: int
    imagen_url: str | None = None


class CodigoPublicadoResponse(BaseModel):
    id: int
    pos_conectado: bool
    # None si ningun producto de la tienda tiene ese codigo: el POS mostrara el error igual.
    producto: ProductoEscaneado | None = None


class CodigoItem(BaseModel):
    id: int
    codigo: str
    cantidad: int = 1


class CodigosPendientesResponse(BaseModel):
    ultimo_id: int
    codigos: list[CodigoItem]
    # True si el celular esta en uso: el POS consulta cada segundo; si no, espacia las consultas.
    celular_activo: bool = False


class EstadoEscanerResponse(BaseModel):
    pos_conectado: bool


def _producto_por_codigo(db: Session, codigo: str) -> ProductoEscaneado | None:
    """El mismo producto que el POS encontraria para ese codigo: de la tienda y activo."""
    producto = db.execute(
        select(ProductoModel).where(
            ProductoModel.codigo_barras == codigo,
            ProductoModel.catalogo == "tienda",
            ProductoModel.activo.is_(True),
        ).limit(1),
    ).scalar_one_or_none()
    if producto is None:
        return None
    return ProductoEscaneado(
        id=producto.id,
        nombre=producto.nombre,
        precio_venta=float(producto.precio_venta),
        stock_actual=int(producto.stock_actual),
        imagen_url=producto.imagen_url,
    )


# Estas rutas quedan fuera del limite general de peticiones por IP: el POS consulta cada segundo y el celular cada
# pocos segundos, y los dos salen por la misma IP (el wifi de la tienda). Con el limite, el POS dejaba de recibir y el
# celular decia "Abre el POS". Siguen exigiendo sesion y rol de vendedor.
@router.post("/codigos", response_model=CodigoPublicadoResponse, status_code=201)
@limiter.exempt
def publicar_codigo(
    payload: CodigoEscaneadoRequest,
    user: AuthenticatedUser = Depends(_puede_vender),
    db: Session = Depends(get_db),
) -> CodigoPublicadoResponse:
    """El celular entrega un codigo leido (o un ajuste de cantidad) y recibe la ficha del producto."""
    codigo_id = buzon_escaner.publicar(user.username, payload.codigo, payload.cantidad)
    return CodigoPublicadoResponse(
        id=codigo_id,
        pos_conectado=buzon_escaner.pos_conectado(user.username),
        producto=_producto_por_codigo(db, payload.codigo),
    )


@router.get("/codigos", response_model=CodigosPendientesResponse)
@limiter.exempt
def leer_codigos(
    desde_id: int | None = Query(default=None, ge=0),
    user: AuthenticatedUser = Depends(_puede_sondear),
) -> CodigosPendientesResponse:
    """El POS del PC recoge los codigos nuevos (sin `desde_id` solo fija el punto de partida)."""
    ultimo_id, nuevos = buzon_escaner.leer(user.username, desde_id)
    return CodigosPendientesResponse(
        ultimo_id=ultimo_id,
        codigos=[CodigoItem(id=c.id, codigo=c.codigo, cantidad=c.cantidad) for c in nuevos],
        celular_activo=buzon_escaner.celular_activo(user.username),
    )


@router.get("/estado", response_model=EstadoEscanerResponse)
@limiter.exempt
def estado_escaner(user: AuthenticatedUser = Depends(_puede_sondear)) -> EstadoEscanerResponse:
    """El celular pregunta si hay un POS abierto escuchando (no cuenta como consulta del POS, pero marca el celular en uso)."""
    buzon_escaner.marcar_celular(user.username)
    return EstadoEscanerResponse(pos_conectado=buzon_escaner.pos_conectado(user.username))
