"""Pruebas del escaner con el celular: buzon en memoria y endpoints."""

from __future__ import annotations

import time
from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from src.api.services.escaner import (
    CELULAR_ACTIVO_SEG,
    MAX_POR_USUARIO,
    POS_CONECTADO_SEG,
    TTL_CODIGO_SEG,
    BuzonEscaner,
    buzon_escaner,
)
from src.infrastructure.database.connection import get_db
from src.infrastructure.database.models import Base, ProductoModel, UsuarioModel
from src.main import app


class RelojFalso:
    def __init__(self) -> None:
        self.ahora = 1000.0

    def __call__(self) -> float:
        return self.ahora


# ─── Buzon ───


def test_buzon_entrega_solo_lo_publicado_despues_del_punto_de_partida() -> None:
    buzon = BuzonEscaner(RelojFalso())
    buzon.publicar("ana", "7702189060204")  # escaneo viejo, antes de abrir el POS

    inicio, vacio = buzon.leer("ana", None)
    assert vacio == []

    buzon.publicar("ana", "7701000000011")
    ultimo, nuevos = buzon.leer("ana", inicio)
    assert [c.codigo for c in nuevos] == ["7701000000011"]

    # Con el id al dia no se repite nada.
    assert buzon.leer("ana", ultimo) == (ultimo, [])


def test_buzon_separa_a_cada_usuario() -> None:
    buzon = BuzonEscaner(RelojFalso())
    inicio_a, _ = buzon.leer("ana", None)
    inicio_b, _ = buzon.leer("beto", None)

    buzon.publicar("ana", "7702189060204")

    assert [c.codigo for c in buzon.leer("ana", inicio_a)[1]] == ["7702189060204"]
    assert buzon.leer("beto", inicio_b)[1] == []


def test_buzon_descarta_codigos_caducados() -> None:
    reloj = RelojFalso()
    buzon = BuzonEscaner(reloj)
    inicio, _ = buzon.leer("ana", None)
    buzon.publicar("ana", "7702189060204")

    reloj.ahora += TTL_CODIGO_SEG + 1

    assert buzon.leer("ana", inicio)[1] == []


def test_buzon_limita_la_cola_por_usuario() -> None:
    buzon = BuzonEscaner(RelojFalso())
    inicio, _ = buzon.leer("ana", None)
    for i in range(MAX_POR_USUARIO + 20):
        buzon.publicar("ana", f"77000{i:08d}")

    _, nuevos = buzon.leer("ana", inicio)

    assert len(nuevos) == MAX_POR_USUARIO
    assert nuevos[-1].codigo == f"77000{MAX_POR_USUARIO + 19:08d}"


def test_buzon_sabe_si_hay_un_pos_escuchando() -> None:
    reloj = RelojFalso()
    buzon = BuzonEscaner(reloj)
    assert buzon.pos_conectado("ana") is False

    buzon.leer("ana", None)
    assert buzon.pos_conectado("ana") is True

    reloj.ahora += POS_CONECTADO_SEG + 1
    assert buzon.pos_conectado("ana") is False


def test_buzon_reiniciado_numera_por_encima_del_anterior_y_el_pos_no_pierde_codigos() -> None:
    """El bug: el contador volvia a 0 al reiniciar el servidor y el POS (que recordaba un id alto) ignoraba lo nuevo."""
    reloj = RelojFalso()
    hace_un_minuto = int(time.time() * 1000) - 60_000  # el proceso anterior arranco antes del reinicio
    antes = BuzonEscaner(reloj, id_inicial=hace_un_minuto)
    antes.publicar("ana", "7702189060204")
    id_que_recuerda_el_pos, _ = antes.leer("ana", None)

    # El servidor se reinicia: buzon nuevo (con el id inicial por defecto, basado en la hora).
    despues = BuzonEscaner(reloj)
    despues.publicar("ana", "7701000000011")
    _, nuevos = despues.leer("ana", id_que_recuerda_el_pos)

    assert [c.codigo for c in nuevos] == ["7701000000011"]


def test_buzon_distingue_si_el_celular_esta_en_uso() -> None:
    reloj = RelojFalso()
    buzon = BuzonEscaner(reloj)
    assert buzon.celular_activo("ana") is False

    buzon.marcar_celular("ana")
    assert buzon.celular_activo("ana") is True
    assert buzon.celular_activo("beto") is False

    reloj.ahora += CELULAR_ACTIVO_SEG + 1
    assert buzon.celular_activo("ana") is False

    buzon.publicar("ana", "7702189060204")  # publicar tambien cuenta como celular en uso
    assert buzon.celular_activo("ana") is True


# ─── API ───


@pytest.fixture()
def escaner_client() -> Generator[tuple[TestClient, dict[str, str], dict[str, str]], None, None]:
    import os

    os.environ["APP_ENV"] = "test"
    os.environ["JWT_SECRET_KEY"] = "test-jwt-secret-key-with-32-bytes-minimum"

    from src.auth.security import create_access_token

    engine = create_engine(
        "sqlite+pysqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    session_local = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = session_local()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    token_v, _ = create_access_token(username="vendedor_esc", role="vendedor")
    token_a, _ = create_access_token(username="admin_esc", role="admin")
    with session_local() as seed:
        seed.add_all([
            UsuarioModel(username="vendedor_esc", password_hash="x", rol="vendedor"),
            UsuarioModel(username="admin_esc", password_hash="x", rol="admin"),
            ProductoModel(nombre="Arroz Diana 500g", codigo_barras="7702189060204", precio_costo=3000, precio_venta=4500,
                          stock_actual=12, stock_minimo=2, catalogo="tienda", imagen_url="/uploads/arroz.jpg"),
            ProductoModel(nombre="Producto retirado", codigo_barras="7701111111111", precio_costo=1, precio_venta=2,
                          stock_actual=3, stock_minimo=0, catalogo="tienda", activo=False),
            ProductoModel(nombre="Producto de cartera", codigo_barras="7702222222222", precio_costo=1, precio_venta=2,
                          stock_actual=3, stock_minimo=0, catalogo="cartera"),
        ])
        seed.commit()

    buzon_escaner._codigos.clear()
    buzon_escaner._ultimo_sondeo.clear()
    buzon_escaner._ultimo_celular.clear()
    with TestClient(app) as client:
        yield client, {"Authorization": f"Bearer {token_v}"}, {"Authorization": f"Bearer {token_a}"}

    app.dependency_overrides.clear()
    del os.environ["APP_ENV"]
    del os.environ["JWT_SECRET_KEY"]


def test_api_el_celular_publica_y_el_pos_recibe(escaner_client) -> None:
    client, vendedor, _ = escaner_client

    inicio = client.get("/api/escaner/codigos", headers=vendedor).json()
    assert inicio["codigos"] == []

    publicado = client.post("/api/escaner/codigos", json={"codigo": "7702189060204"}, headers=vendedor)
    assert publicado.status_code == 201
    assert publicado.json()["pos_conectado"] is True  # el POS ya consulto

    recibido = client.get("/api/escaner/codigos", params={"desde_id": inicio["ultimo_id"]}, headers=vendedor).json()
    assert [c["codigo"] for c in recibido["codigos"]] == ["7702189060204"]

    repetido = client.get("/api/escaner/codigos", params={"desde_id": recibido["ultimo_id"]}, headers=vendedor).json()
    assert repetido["codigos"] == []


def test_api_estado_indica_si_hay_un_pos_abierto(escaner_client) -> None:
    client, vendedor, _ = escaner_client

    assert client.get("/api/escaner/estado", headers=vendedor).json() == {"pos_conectado": False}

    client.get("/api/escaner/codigos", headers=vendedor)  # el POS empieza a escuchar

    assert client.get("/api/escaner/estado", headers=vendedor).json() == {"pos_conectado": True}


def test_api_el_pos_sabe_si_el_celular_esta_en_uso(escaner_client) -> None:
    client, vendedor, _ = escaner_client

    assert client.get("/api/escaner/codigos", headers=vendedor).json()["celular_activo"] is False

    client.get("/api/escaner/estado", headers=vendedor)  # la pagina del celular esta abierta

    assert client.get("/api/escaner/codigos", headers=vendedor).json()["celular_activo"] is True


def test_api_el_sondeo_del_escaner_no_cae_en_el_limite_general_de_peticiones(escaner_client) -> None:
    """El POS y el celular salen por la misma IP (el wifi de la tienda): el sondeo no puede agotar el limite de 100/min."""
    client, vendedor, _ = escaner_client

    estados = {client.get("/api/escaner/codigos", headers=vendedor).status_code for _ in range(130)}
    estados |= {client.get("/api/escaner/estado", headers=vendedor).status_code for _ in range(130)}

    assert estados == {200}


def test_api_publicar_devuelve_la_ficha_del_producto_sin_costos(escaner_client) -> None:
    client, vendedor, _ = escaner_client

    respuesta = client.post("/api/escaner/codigos", json={"codigo": "7702189060204"}, headers=vendedor).json()

    assert respuesta["producto"] == {
        "id": respuesta["producto"]["id"], "nombre": "Arroz Diana 500g", "precio_venta": 4500.0, "stock_actual": 12,
        "imagen_url": "/uploads/arroz.jpg",
    }


def test_api_un_codigo_sin_producto_se_publica_igual_pero_sin_ficha(escaner_client) -> None:
    """El POS mostrara su propio error; el celular solo avisa que no existe. Tampoco hay ficha de lo retirado o de cartera."""
    client, vendedor, _ = escaner_client

    for codigo in ("7709999999999", "7701111111111", "7702222222222"):
        respuesta = client.post("/api/escaner/codigos", json={"codigo": codigo}, headers=vendedor)
        assert respuesta.status_code == 201
        assert respuesta.json()["producto"] is None


def test_api_la_cantidad_llega_al_pos_con_su_signo(escaner_client) -> None:
    client, vendedor, _ = escaner_client
    inicio = client.get("/api/escaner/codigos", headers=vendedor).json()

    client.post("/api/escaner/codigos", json={"codigo": "7702189060204"}, headers=vendedor)  # escaneo normal: +1
    client.post("/api/escaner/codigos", json={"codigo": "7702189060204", "cantidad": 3}, headers=vendedor)
    client.post("/api/escaner/codigos", json={"codigo": "7702189060204", "cantidad": -1}, headers=vendedor)

    recibido = client.get("/api/escaner/codigos", params={"desde_id": inicio["ultimo_id"]}, headers=vendedor).json()
    assert [c["cantidad"] for c in recibido["codigos"]] == [1, 3, -1]


@pytest.mark.parametrize("cantidad", [0, 100, -100, 1.5, "x"])
def test_api_rechaza_cantidades_invalidas(escaner_client, cantidad) -> None:
    client, vendedor, _ = escaner_client

    respuesta = client.post("/api/escaner/codigos", json={"codigo": "7702189060204", "cantidad": cantidad}, headers=vendedor)

    assert respuesta.status_code == 422


def test_api_el_sondeo_no_consulta_la_base_para_dejar_dormir_a_neon(escaner_client) -> None:
    """El POS y el celular consultan cada pocos segundos: si cada una tocara la base, Neon no se suspenderia nunca."""
    client, vendedor, _ = escaner_client

    def sin_base():
        raise AssertionError("El sondeo del escaner consulto la base de datos")
        yield  # pragma: no cover  (lo convierte en generador, como la dependencia real)

    app.dependency_overrides[get_db] = sin_base

    assert client.get("/api/escaner/codigos", headers=vendedor).status_code == 200
    assert client.get("/api/escaner/estado", headers=vendedor).status_code == 200


def test_api_el_sondeo_rechaza_tokens_falsos_o_de_otro_tipo_sin_consultar_la_base(escaner_client) -> None:
    from src.auth.security import create_refresh_token

    client, _, _ = escaner_client
    refresco, *_ = create_refresh_token(username="vendedor_esc", role="vendedor")

    assert client.get("/api/escaner/codigos", headers={"Authorization": "Bearer inventado"}).status_code == 401
    assert client.get("/api/escaner/estado", headers={"Authorization": f"Bearer {refresco}"}).status_code == 401


def test_ping_no_consulta_la_base(escaner_client) -> None:
    """El monitor de disponibilidad lo llama de dia y de noche: no puede mantener despierta la base."""
    client, _, _ = escaner_client

    def sin_base():
        raise AssertionError("/ping consulto la base de datos")
        yield  # pragma: no cover

    app.dependency_overrides[get_db] = sin_base

    assert client.get("/ping").json() == {"status": "ok"}
    assert client.head("/ping").status_code == 200


@pytest.mark.parametrize("codigo", ["123", "", "77 02", "77;DROP", "x" * 65])
def test_api_rechaza_codigos_invalidos(escaner_client, codigo: str) -> None:
    client, vendedor, _ = escaner_client

    respuesta = client.post("/api/escaner/codigos", json={"codigo": codigo}, headers=vendedor)

    assert respuesta.status_code == 422


def test_api_exige_sesion_y_rol_de_vendedor(escaner_client) -> None:
    client, _, admin = escaner_client

    assert client.post("/api/escaner/codigos", json={"codigo": "7702189060204"}).status_code == 401
    assert client.get("/api/escaner/codigos").status_code == 401
    assert client.post("/api/escaner/codigos", json={"codigo": "7702189060204"}, headers=admin).status_code == 403
