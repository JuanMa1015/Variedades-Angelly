"""Escaner con el celular: el celular publica el codigo leido y el POS del PC lo recoge."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field

from src.api.dependencies import AuthenticatedUser, require_roles
from src.api.limiter import limiter
from src.api.services.escaner import buzon_escaner

router = APIRouter(prefix="/api/escaner", tags=["escaner"])

# Mismas personas que usan el POS: vendedor (y superadmin, que siempre pasa).
_puede_vender = require_roles("vendedor")


class CodigoEscaneadoRequest(BaseModel):
    # Codigos de barras de productos: digitos (EAN/UPC) o alfanumericos (Code 128).
    codigo: str = Field(min_length=4, max_length=64, pattern=r"^[A-Za-z0-9._-]+$")


class CodigoPublicadoResponse(BaseModel):
    id: int
    pos_conectado: bool


class CodigoItem(BaseModel):
    id: int
    codigo: str


class CodigosPendientesResponse(BaseModel):
    ultimo_id: int
    codigos: list[CodigoItem]
    # True si el celular esta en uso: el POS consulta cada segundo; si no, espacia las consultas.
    celular_activo: bool = False


class EstadoEscanerResponse(BaseModel):
    pos_conectado: bool


# Estas rutas quedan fuera del limite general de peticiones por IP: el POS consulta cada segundo y el celular cada
# pocos segundos, y los dos salen por la misma IP (el wifi de la tienda). Con el limite, el POS dejaba de recibir y el
# celular decia "Abre el POS". Siguen exigiendo sesion y rol de vendedor.
@router.post("/codigos", response_model=CodigoPublicadoResponse, status_code=201)
@limiter.exempt
def publicar_codigo(
    payload: CodigoEscaneadoRequest,
    user: AuthenticatedUser = Depends(_puede_vender),
) -> CodigoPublicadoResponse:
    """El celular entrega un codigo leido con su camara."""
    codigo_id = buzon_escaner.publicar(user.username, payload.codigo)
    return CodigoPublicadoResponse(id=codigo_id, pos_conectado=buzon_escaner.pos_conectado(user.username))


@router.get("/codigos", response_model=CodigosPendientesResponse)
@limiter.exempt
def leer_codigos(
    desde_id: int | None = Query(default=None, ge=0),
    user: AuthenticatedUser = Depends(_puede_vender),
) -> CodigosPendientesResponse:
    """El POS del PC recoge los codigos nuevos (sin `desde_id` solo fija el punto de partida)."""
    ultimo_id, nuevos = buzon_escaner.leer(user.username, desde_id)
    return CodigosPendientesResponse(
        ultimo_id=ultimo_id,
        codigos=[CodigoItem(id=c.id, codigo=c.codigo) for c in nuevos],
        celular_activo=buzon_escaner.celular_activo(user.username),
    )


@router.get("/estado", response_model=EstadoEscanerResponse)
@limiter.exempt
def estado_escaner(user: AuthenticatedUser = Depends(_puede_vender)) -> EstadoEscanerResponse:
    """El celular pregunta si hay un POS abierto escuchando (no cuenta como consulta del POS, pero marca el celular en uso)."""
    buzon_escaner.marcar_celular(user.username)
    return EstadoEscanerResponse(pos_conectado=buzon_escaner.pos_conectado(user.username))
