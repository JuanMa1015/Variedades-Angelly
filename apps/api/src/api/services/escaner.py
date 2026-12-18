"""Buzon en memoria de codigos escaneados con el celular, para que el POS del PC los reciba.

El celular publica el codigo leido con su camara; el POS del mismo usuario lo consulta cada
segundo. Los codigos son efimeros (caducan en minutos): no se guardan en la base de datos.
Vive en el proceso del backend, que corre con un solo worker de uvicorn (ver release_api.sh);
si algun dia se escala a varios procesos o instancias, este buzon debe pasar a la base o a Redis.
"""

from __future__ import annotations

import time
from collections import deque
from collections.abc import Callable
from dataclasses import dataclass
from threading import Lock

TTL_CODIGO_SEG = 120  # un codigo que el POS no recogio en dos minutos ya no sirve
MAX_POR_USUARIO = 100
POS_CONECTADO_SEG = 5  # el POS consulta cada segundo: sin consultas en 5 s, no hay POS escuchando


@dataclass(frozen=True)
class CodigoEscaneado:
    id: int
    codigo: str
    publicado: float


class BuzonEscaner:
    def __init__(self, reloj: Callable[[], float] = time.monotonic) -> None:
        self._reloj = reloj
        self._lock = Lock()
        self._contador = 0
        self._codigos: dict[str, deque[CodigoEscaneado]] = {}
        self._ultimo_sondeo: dict[str, float] = {}

    def _purgar(self, usuario: str) -> None:
        cola = self._codigos.get(usuario)
        limite = self._reloj() - TTL_CODIGO_SEG
        while cola and cola[0].publicado < limite:
            cola.popleft()

    def publicar(self, usuario: str, codigo: str) -> int:
        """Guarda un codigo escaneado y devuelve su id."""
        with self._lock:
            self._contador += 1
            cola = self._codigos.setdefault(usuario, deque(maxlen=MAX_POR_USUARIO))
            self._purgar(usuario)
            cola.append(CodigoEscaneado(self._contador, codigo, self._reloj()))
            return self._contador

    def leer(self, usuario: str, desde_id: int | None) -> tuple[int, list[CodigoEscaneado]]:
        """Codigos publicados despues de `desde_id` y el id hasta donde se leyo.

        Sin `desde_id` (primera consulta del POS) no devuelve nada: solo marca el punto de partida,
        para que un escaneo viejo no se agregue al abrir la pantalla.
        """
        with self._lock:
            self._ultimo_sondeo[usuario] = self._reloj()
            self._purgar(usuario)
            if desde_id is None:
                return self._contador, []
            nuevos = [c for c in self._codigos.get(usuario, ()) if c.id > desde_id]
            return (nuevos[-1].id if nuevos else desde_id), nuevos

    def pos_conectado(self, usuario: str) -> bool:
        with self._lock:
            visto = self._ultimo_sondeo.get(usuario)
            return visto is not None and self._reloj() - visto <= POS_CONECTADO_SEG


buzon_escaner = BuzonEscaner()
