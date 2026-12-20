"""Aplicacion principal FastAPI para Tienda Angelly."""

from __future__ import annotations

import logging
import os
import re
import time

from contextlib import asynccontextmanager
from datetime import UTC, datetime
from pathlib import Path

from fastapi import FastAPI, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import ValidationError
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from slowapi.middleware import SlowAPIMiddleware
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException as StarletteHTTPException
from starlette.middleware.base import BaseHTTPMiddleware

from src.api.limiter import limiter
from src.api.routers.auditorias import router as auditorias_router
from src.api.routers.auth import router as auth_router
from src.api.routers.caja import router as caja_router
from src.api.routers.escaner import router as escaner_router
from src.api.routers.cartera_dashboard import router as cartera_dashboard_router
from src.api.routers.clientes_cartera_clientes import router as clientes_cartera_clientes_router
from src.api.routers.clientes_cartera_cobros import router as clientes_cartera_cobros_router
from src.api.routers.clientes_cartera_ventas import router as clientes_cartera_ventas_router
from src.api.routers.clientes_tienda_cobros import router as clientes_tienda_cobros_router
from src.api.routers.clientes_tienda_fiado import router as clientes_tienda_fiado_router
from src.api.routers.dashboard_vendedor import router as dashboard_vendedor_router
from src.api.routers.export import router as export_router
from src.api.routers.facturas_compra import router as facturas_compra_router
from src.api.routers.fidelizacion_clientes import router as fidelizacion_clientes_router
from src.api.routers.gastos import router as gastos_router
from src.api.routers.pedidos_proveedor import router as pedidos_proveedor_router
from src.api.routers.productos import router as productos_router
from src.api.routers.productos_stock import router as productos_stock_router
from src.api.routers.proveedores import router as proveedores_router
from src.api.routers.superadmin import router as superadmin_router
from src.api.routers.ventas_devoluciones import router as ventas_devoluciones_router
from src.api.routers.upload import router as upload_router
from src.api.routers.ventas_fidelizacion import router as ventas_fidelizacion_router
from src.infrastructure.database.connection import engine, get_db
from src.infrastructure.database.migraciones import estado_migraciones
from src.api.routers.upload import almacenamiento_de_imagenes
from src.infrastructure.database.models import Base


def _csp_directive(name: str, default: str) -> str:
    raw = os.getenv(f"CSP_{name}", "").strip()
    return raw or default


def _analytics_csp_hosts() -> dict[str, set[str]]:
    """Hosts que el CSP debe permitir segun las analiticas configuradas."""
    hosts: dict[str, set[str]] = {"script": set(), "connect": set(), "img": set(), "frame": set()}

    gtm_or_ga = bool(os.getenv("VITE_GTM_ID")) or bool(os.getenv("VITE_GA_MEASUREMENT_ID"))
    plausible = bool(os.getenv("VITE_PLAUSIBLE_SCRIPT_ID")) or bool(os.getenv("VITE_PLAUSIBLE_DOMAIN"))

    if gtm_or_ga:
        hosts["script"].add("https://www.googletagmanager.com")
        hosts["connect"].update(
            [
                "https://www.googletagmanager.com",
                "https://*.google-analytics.com",
                "https://*.analytics.google.com",
            ],
        )
        hosts["img"].update(
            [
                "https://www.googletagmanager.com",
                "https://*.google-analytics.com",
                "https://*.analytics.google.com",
            ],
        )

    if os.getenv("VITE_GTM_ID"):
        # Iframe noscript del contenedor GTM.
        hosts["frame"].add("https://www.googletagmanager.com")

    if plausible:
        hosts["script"].add("https://plausible.io")
        hosts["connect"].add("https://plausible.io")

    return hosts


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request, call_next):
        response = await call_next(request)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["X-XSS-Protection"] = "1; mode=block"
        response.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        env = os.getenv("APP_ENV", "development").strip().lower()
        is_prod = env == "production"

        analytics = _analytics_csp_hosts()

        connect_default = "'self' http://localhost:5173 ws://localhost:5173 http://localhost:5174 ws://localhost:5174"
        img_default = "'self' data: https://*.public.blob.vercel-storage.com"
        if analytics["connect"]:
            connect_default += " " + " ".join(sorted(analytics["connect"]))
        if analytics["img"]:
            img_default += " " + " ".join(sorted(analytics["img"]))

        connect_src = _csp_directive("CONNECT_SRC", connect_default)
        img_src = _csp_directive("IMG_SRC", img_default)

        script_src = "'self'" if is_prod else "'self' 'unsafe-inline' 'unsafe-eval'"
        if analytics["script"]:
            script_src += " " + " ".join(sorted(analytics["script"]))

        csp = (
            f"default-src 'self'; "
            f"img-src {img_src}; "
            f"style-src 'self' 'unsafe-inline'; "
            f"script-src {script_src}; "
            f"connect-src {connect_src}; "
            f"font-src 'self' data:; "
            f"form-action 'self'"
        )
        if analytics["frame"]:
            csp += "; frame-src " + " ".join(sorted(analytics["frame"]))
        if is_prod:
            csp += "; upgrade-insecure-requests"
        response.headers["Content-Security-Policy"] = csp
        return response


_CSRF_EXEMPT_PREFIXES = ("/api/auth/login", "/api/auth/refresh", "/health", "/ping", "/docs", "/openapi.json", "/uploads")

logger = logging.getLogger("tienda_angelly")
logger.setLevel(logging.INFO)
_handler = logging.StreamHandler()
_handler.setFormatter(logging.Formatter("%(asctime)s [%(levelname)s] %(message)s"))
if not logger.handlers:
    logger.addHandler(_handler)


def _seed_auth_users():
    """Crea usuarios base si AUTH_BOOTSTRAP_ENABLED lo permite.

    Usa el override de get_db cuando existe (pruebas) para sembrar en la BD de test.
    """
    from src.auth.bootstrap import ensure_default_auth_users

    db_factory = app.dependency_overrides.get(get_db, get_db)
    db = next(db_factory())
    try:
        ensure_default_auth_users(db)
    finally:
        db.close()


def _run_startup_tasks():
    env = os.getenv("APP_ENV", "development").strip().lower()

    if env in ("development", "test"):
        Base.metadata.create_all(bind=engine)
        inspector = inspect(engine)
        with engine.connect() as conn:
            for table_name in Base.metadata.tables:
                existing = {c["name"] for c in inspector.get_columns(table_name)}
                model_table = Base.metadata.tables[table_name]
                for col in model_table.columns:
                    if col.name not in existing:
                        col_type = col.type.compile(engine.dialect)
                        conn.execute(
                            text(f"ALTER TABLE {table_name} ADD COLUMN {col.name} {col_type}")
                        )
            conn.commit()

            factura_cols = inspector.get_columns("facturas_compra")
            for c in factura_cols:
                if c["name"] == "numero_factura" and not c["nullable"]:
                    conn.execute(
                        text("ALTER TABLE facturas_compra ALTER COLUMN numero_factura DROP NOT NULL")
                    )
                    conn.commit()
                    break

            conn.execute(
                text("UPDATE clientes_fiado_tienda SET deuda_total = 0 WHERE deuda_total IS NULL")
            )
            conn.commit()
    else:
        logger.info("Saltando create_all — APP_ENV=%s", env)
        regex = _load_cors_origin_regex()
        if env == "production" and regex and "vercel" in regex:
            logger.warning(
                "CORS_ALLOW_ORIGIN_REGEX=%s permite a cualquier proyecto de Vercel usar "
                "credenciales contra esta API. Usa CORS_ALLOW_ORIGINS con el dominio exacto.",
                regex,
            )

    # Limpieza de refresh tokens revocados ya expirados (todos los entornos).
    with engine.connect() as conn:
        # expires_at se guarda en UTC naive; se compara contra UTC (no NOW() del motor,
        # que depende de la zona horaria de la sesion y no existe en SQLite).
        conn.execute(
            text("DELETE FROM refresh_token_blacklist WHERE expires_at < :ahora"),
            {"ahora": datetime.now(UTC).replace(tzinfo=None)},
        )
        conn.commit()

    estado = _estado_migraciones()
    if estado is not None and not estado["al_dia"]:
        logger.error(
            "MIGRACIONES PENDIENTES: la base esta en %s y el codigo espera %s. "
            "Ejecuta `alembic upgrade head`; hasta entonces fallaran las operaciones que usen columnas nuevas.",
            estado["actual"],
            estado["esperada"],
        )

    if not almacenamiento_de_imagenes()["listo"]:
        logger.error(
            "IMAGENES SIN ALMACENAMIENTO PERMANENTE: falta BLOB_READ_WRITE_TOKEN. Las imagenes subidas se rechazan "
            "(en produccion el disco del servidor se borra en cada despliegue; en desarrollo con una base de datos "
            "remota la imagen no la veria ningun otro equipo). Configura Vercel Blob o, si hay un volumen "
            "persistente, IMAGENES_DISCO_LOCAL=true.",
        )

    # Usuarios semilla (auto-guardados por AUTH_BOOTSTRAP_ENABLED).
    _seed_auth_users()


@asynccontextmanager
async def lifespan(app: FastAPI):
    _run_startup_tasks()
    yield


_IS_PRODUCTION = os.getenv("APP_ENV", "development").strip().lower() == "production"

# En produccion no se publica la documentacion interactiva ni el esquema OpenAPI.
app = FastAPI(
    title="Tienda Angelly API",
    version="0.1.0",
    lifespan=lifespan,
    docs_url=None if _IS_PRODUCTION else "/docs",
    redoc_url=None if _IS_PRODUCTION else "/redoc",
    openapi_url=None if _IS_PRODUCTION else "/openapi.json",
)
app.state.limiter = limiter

app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)
app.add_middleware(SlowAPIMiddleware)
app.add_middleware(SecurityHeadersMiddleware)


def _load_cors_origins() -> list[str]:
    raw_origins = os.getenv("CORS_ALLOW_ORIGINS", "").strip()
    if raw_origins:
        return [origin.strip() for origin in raw_origins.split(",") if origin.strip()]

    return [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
    ]


def _load_cors_origin_regex() -> str | None:
    raw_regex = os.getenv("CORS_ALLOW_ORIGIN_REGEX", "").strip()
    return raw_regex or None


app.add_middleware(
    CORSMiddleware,
    allow_origins=_load_cors_origins(),
    allow_origin_regex=_load_cors_origin_regex(),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ─── CSRF Protection Middleware ───

def _origin_is_trusted(request) -> bool:
    """Valida el header Origin de peticiones que modifican datos.

    Sin Origin (clientes no-navegador) se permite: un navegador siempre lo envia en
    POST/PATCH/PUT/DELETE cross-site, que es el vector CSRF. Con Origin debe ser el
    propio host (despliegue same-origin) o estar en la lista blanca de CORS.
    """
    origin = request.headers.get("origin", "").strip()
    if not origin:
        return True
    if origin in _load_cors_origins():
        return True
    regex = _load_cors_origin_regex()
    if regex and re.fullmatch(regex, origin):
        return True
    host = request.headers.get("host", "")
    return bool(host) and origin.split("://", 1)[-1] == host


@app.middleware("http")
async def csrf_protection(request, call_next):
    if request.method in {"GET", "HEAD", "OPTIONS", "TRACE"}:
        return await call_next(request)
    # La validacion de Origin aplica tambien a login/refresh/logout (login CSRF).
    if not _origin_is_trusted(request):
        return _cors_response(
            status.HTTP_403_FORBIDDEN,
            {"detail": "CSRF validation failed: origen no permitido"},
            request,
        )
    if os.getenv("APP_ENV", "development").strip().lower() == "test":
        return await call_next(request)
    path = request.url.path
    if any(path.startswith(prefix) for prefix in _CSRF_EXEMPT_PREFIXES):
        return await call_next(request)
    if request.headers.get("x-requested-with") != "XMLHttpRequest":
        return _cors_response(
            status.HTTP_403_FORBIDDEN,
            {"detail": "CSRF validation failed: missing X-Requested-With header"},
            request,
        )
    return await call_next(request)


# ─── Request Logging Middleware ───

@app.middleware("http")
async def log_requests(request, call_next):
    start = time.perf_counter()
    response = await call_next(request)
    duration_ms = int((time.perf_counter() - start) * 1000)
    logger.info(
        "%s %s → %s (%dms)",
        request.method,
        request.url.path,
        response.status_code,
        duration_ms,
    )
    return response


# ─── Global Exception Handlers ───

def _cors_response(status_code: int, content: dict, request) -> JSONResponse:
    """Retorna JSONResponse con CORS headers para errores fuera del middleware."""
    resp = JSONResponse(status_code=status_code, content=content)
    origin = request.headers.get("origin", "")
    allowed = _load_cors_origins()
    regex = _load_cors_origin_regex()
    if origin in allowed or (regex and re.search(regex, origin)):
        resp.headers["Access-Control-Allow-Origin"] = origin
    resp.headers["Access-Control-Allow-Credentials"] = "true"
    resp.headers["Access-Control-Allow-Methods"] = "*"
    resp.headers["Access-Control-Allow-Headers"] = "*"
    return resp


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request, exc):
    return _cors_response(
        exc.status_code,
        {"detail": exc.detail},
        request,
    )


@app.exception_handler(RequestValidationError)
async def validation_exception_handler(request, exc):
    errors = []
    for error in exc.errors():
        field = " → ".join(str(loc) for loc in error.get("loc", []))
        msg = error.get("msg", "")
        errors.append(f"Campo '{field}': {msg}" if field else msg)
    return _cors_response(
        status.HTTP_422_UNPROCESSABLE_CONTENT,
        {"detail": "Error de validación", "errors": errors},
        request,
    )


@app.exception_handler(ValidationError)
async def pydantic_validation_handler(request, exc):
    errors = []
    for error in exc.errors():
        field = " → ".join(str(loc) for loc in error.get("loc", []))
        msg = error.get("msg", "")
        errors.append(f"Campo '{field}': {msg}" if field else msg)
    return _cors_response(
        status.HTTP_422_UNPROCESSABLE_CONTENT,
        {"detail": "Error de validación", "errors": errors},
        request,
    )


@app.exception_handler(IntegrityError)
async def integrity_error_handler(request, exc):
    logger.error("IntegrityError: %s", str(exc.orig)[:300])
    detail = _extract_integrity_detail(str(exc.orig))
    return _cors_response(
        status.HTTP_409_CONFLICT,
        {"detail": detail},
        request,
    )


@app.exception_handler(Exception)
async def global_exception_handler(request, exc):
    # Sin este log el 500 llegaba al usuario pero no dejaba rastro en los logs del servidor.
    logger.error(
        "Error no controlado en %s %s: %s",
        request.method,
        request.url.path,
        exc,
        exc_info=(type(exc), exc, exc.__traceback__),
    )
    if isinstance(exc, ValueError):
        detail = str(exc)
    else:
        detail = "Ocurrió un error inesperado. Por favor, intenta de nuevo."
    return _cors_response(
        status.HTTP_500_INTERNAL_SERVER_ERROR,
        {"detail": detail},
        request,
    )


def _extract_integrity_detail(error_text: str) -> str:
    error_str = str(error_text)
    constraints = {
        "ck_cliente_limite_credito": "El límite de crédito no puede ser negativo.",
        "ck_cliente_deuda_total": "La deuda total no puede ser negativa.",
        "ck_producto_precio_costo": "El precio de costo no puede ser negativo.",
        "ck_producto_precio_venta": "El precio de venta no puede ser negativo.",
        "ck_producto_stock_actual": "El stock actual no puede ser negativo.",
        "ck_producto_stock_minimo": "El stock mínimo no puede ser negativo.",
        "ck_venta_total": "El total de la venta no puede ser negativo.",
        "ck_venta_saldo_pendiente": "El saldo pendiente no puede ser negativo.",
        "ck_detalle_venta_cantidad": "La cantidad del detalle debe ser mayor a cero.",
        "ck_detalle_venta_precio_unitario": "El precio unitario del detalle no puede ser negativo.",
        "ck_detalle_venta_subtotal": "El subtotal del detalle no puede ser negativo.",
        "ck_pedido_monto_estimado": "El monto estimado del pedido no puede ser negativo.",
        "ck_factura_subtotal": "El subtotal de la factura no puede ser negativo.",
        "ck_factura_total_iva": "El IVA de la factura no puede ser negativo.",
        "ck_factura_total": "El total de la factura no puede ser negativo.",
        "ck_factura_detalle_cantidad": "La cantidad del detalle de factura debe ser mayor a cero.",
        "ck_factura_detalle_precio_unitario": "El precio unitario del detalle de factura no puede ser negativo.",
        "ck_factura_detalle_precio_total": "El precio total del detalle de factura no puede ser negativo.",
        "ck_gasto_monto": "El monto del gasto debe ser mayor a cero.",
        "ck_abono_monto": "El monto del abono debe ser mayor a cero.",
        "ck_abono_saldo_cliente": "El saldo del cliente no puede ser negativo.",
        "ck_abono_tienda_monto": "El monto del abono debe ser mayor a cero.",
        "ck_abono_tienda_saldo_cliente": "El saldo del cliente no puede ser negativo.",
        "ck_caja_monto_inicial": "El monto de apertura no puede ser negativo.",
        "ck_caja_monto_ventas_efectivo": "El monto de ventas en efectivo no puede ser negativo.",
        "ck_caja_monto_ventas_transferencia": "El monto de ventas por transferencia no puede ser negativo.",
        "ck_caja_monto_gastos": "El monto de gastos no puede ser negativo.",
        "ck_movimiento_cantidad": "La cantidad del movimiento debe ser mayor a cero.",
        "ck_devolucion_cantidad": "La cantidad de la devolución debe ser mayor a cero.",
        "ck_devolucion_monto_devuelto": "El monto devuelto no puede ser negativo.",
    }
    for chk, msg in constraints.items():
        if chk in error_str:
            return msg
    if "unique constraint" in error_str or "duplicate key" in error_str:
        return "Ya existe un registro con ese valor único."
    if "foreign key constraint" in error_str or "violates foreign key" in error_str:
        return "El registro relacionado no existe o no es válido."
    if "null value in column" in error_str or "violates not-null constraint" in error_str:
        return "Un campo obligatorio está vacío."

    env = os.getenv("APP_ENV", "development").strip().lower()
    if env != "development":
        # En produccion no filtramos detalles internos del esquema.
        return "No se pudo completar la operación por un conflicto de datos."
    return f"Error de integridad en la base de datos: {error_str[:200]}"


# ─── Static Files (imagenes subidas) ───

UPLOAD_DIR = Path(__file__).resolve().parent.parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")


# ─── Health Check ───

def _estado_migraciones() -> dict | None:
    """Solo en produccion: en desarrollo/test el esquema lo crea create_all."""
    if not _IS_PRODUCTION:
        return None
    try:
        return estado_migraciones(engine)
    except Exception as exc:  # no debe tumbar el health check
        logger.warning("No se pudo comprobar el estado de las migraciones: %s", exc)
        return None


@app.api_route("/ping", methods=["GET", "HEAD"])
def ping():
    """Solo dice que el servidor esta despierto, SIN tocar la base: es para el monitor de disponibilidad.

    Cada consulta a la base mantiene encendido el computo de Neon (plan gratis, con horas limitadas); el monitor llama
    cada pocos minutos, de dia y de noche. `/health` revisa ademas la base, las migraciones y las imagenes.
    """
    return {"status": "ok"}


@app.api_route("/health", methods=["GET", "HEAD"])  # HEAD: los monitores de disponibilidad (UptimeRobot) lo usan
def health_check():
    db_ok = False
    try:
        db = next(get_db())
        db.execute(text("SELECT 1"))
        db.close()
        db_ok = True
    except Exception as e:
        logger.warning("Health check — DB error: %s", e)
    migraciones = _estado_migraciones() if db_ok else None
    pendientes = migraciones is not None and not migraciones["al_dia"]
    imagenes = almacenamiento_de_imagenes()
    return {
        "status": "degraded" if (pendientes or not imagenes["listo"]) else "ok",
        "database": "connected" if db_ok else "unavailable",
        "migraciones": migraciones,
        "imagenes": imagenes,
    }


# ─── Routers ───
app.include_router(auth_router)
app.include_router(productos_router)
app.include_router(ventas_devoluciones_router)
app.include_router(productos_stock_router)
app.include_router(dashboard_vendedor_router)
app.include_router(superadmin_router)
app.include_router(ventas_fidelizacion_router)
app.include_router(clientes_tienda_fiado_router)
app.include_router(clientes_tienda_cobros_router)
app.include_router(fidelizacion_clientes_router)
app.include_router(clientes_cartera_cobros_router)
app.include_router(clientes_cartera_clientes_router)
app.include_router(clientes_cartera_ventas_router)
app.include_router(cartera_dashboard_router)
app.include_router(proveedores_router)
app.include_router(pedidos_proveedor_router)
app.include_router(gastos_router)
app.include_router(facturas_compra_router)
app.include_router(auditorias_router)
app.include_router(caja_router)
app.include_router(escaner_router)
app.include_router(export_router)
app.include_router(upload_router)
