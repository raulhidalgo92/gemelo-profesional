# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Dependencias comunes de los endpoints."""

from collections.abc import Callable, Iterator
from typing import Annotated

from fastapi import Cookie, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.servicios.cuentas import usuario_de_sesion
from gemelo_core.db import FabricaSesiones
from gemelo_core.ia import ClienteIA, ErrorIA, cliente_ia
from gemelo_core.modelos import Usuario

COOKIE_SESION = "gemelo_sesion"


def obtener_sesion() -> Iterator[Session]:
    s = FabricaSesiones()
    try:
        yield s
    finally:
        s.close()


def obtener_cliente_ia() -> ClienteIA | None:
    """Cliente de IA, o None si no está configurado (los endpoints deben degradarse)."""
    try:
        return cliente_ia()
    except ErrorIA:
        return None


def fabrica_sesiones() -> Callable[[], Session]:
    """Para conexiones largas (WebSocket): abren una sesión corta cada vez que la necesitan
    en lugar de tener una abierta mientras dura la conexión."""
    return FabricaSesiones


SesionDB = Annotated[Session, Depends(obtener_sesion)]
Fabrica = Annotated[Callable[[], Session], Depends(fabrica_sesiones)]
IA = Annotated[ClienteIA | None, Depends(obtener_cliente_ia)]


def usuario_si_hay(
    s: SesionDB, token: Annotated[str | None, Cookie(alias=COOKIE_SESION)] = None
) -> Usuario | None:
    """Usuario de la sesión, o None si no hay sesión válida."""
    return usuario_de_sesion(s, token) if token else None


UsuarioSiHay = Annotated[Usuario | None, Depends(usuario_si_hay)]


def usuario_actual(usuario: UsuarioSiHay) -> Usuario:
    """Usuario de la sesión, o 401 si no hay sesión válida."""
    if usuario is None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "sin_sesion")
    return usuario


UsuarioActual = Annotated[Usuario, Depends(usuario_actual)]
