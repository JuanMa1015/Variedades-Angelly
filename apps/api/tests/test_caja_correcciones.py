"""Correcciones de caja: descuadre sin ruido de decimales y abono libre que no entra en un turno ya cerrado."""

from __future__ import annotations

from sqlalchemy import select

from src.infrastructure.database.models import CierreCajaModel
from tests.test_auth_api import _login_token, auth_client  # noqa: F401  (fixture)


def _h(client) -> dict[str, str]:
    return {"Authorization": f"Bearer {_login_token(client, 'vendedor1', 'ventas123')}"}


def _caja_abierta(sf) -> CierreCajaModel:
    with sf() as db:
        return db.execute(select(CierreCajaModel).where(CierreCajaModel.fecha_cierre.is_(None))).scalars().first()


def test_el_descuadre_se_guarda_redondeado_a_dos_decimales(auth_client) -> None:
    client, sf = auth_client
    with sf() as db:
        caja = db.execute(select(CierreCajaModel).where(CierreCajaModel.fecha_cierre.is_(None))).scalars().first()
        caja.monto_inicial = 50000.1
        db.commit()

    # 50000.4 - 50000.1 en coma flotante da 0.29999999999563443: debe quedar 0.3.
    cierre = client.post("/api/caja/cierre", headers=_h(client), json={"monto_cierre": 50000.4})

    assert cierre.status_code == 200, cierre.text
    assert cierre.json()["descuadre"] == 0.3
    with sf() as db:
        assert float(db.execute(select(CierreCajaModel.esperado_vs_real)).scalars().first()) == 0.3


def test_un_abono_libre_no_entra_si_la_caja_ya_se_cerro(auth_client) -> None:
    client, _ = auth_client
    assert client.post("/api/caja/cierre", headers=_h(client), json={"monto_cierre": 50000}).status_code == 200

    respuesta = client.post("/api/caja/ingresos", headers=_h(client), json={"monto": 1000, "medio_pago": "efectivo"})

    assert respuesta.status_code == 409
    assert "caja abierta" in respuesta.json()["detail"].lower()


def test_un_abono_libre_se_registra_en_la_caja_abierta(auth_client) -> None:
    client, sf = auth_client

    respuesta = client.post("/api/caja/ingresos", headers=_h(client), json={"monto": 1500, "medio_pago": "efectivo", "descripcion": "sencillo"})

    assert respuesta.status_code == 201, respuesta.text
    assert respuesta.json()["caja_id"] == _caja_abierta(sf).id
