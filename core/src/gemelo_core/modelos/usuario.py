# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Dominio «usuario»: cuenta, gemelo profesional, evidencias y entrevistas.

El gemelo distingue entre competencias DECLARADAS (CV/LinkedIn) y
DEMOSTRADAS (entrevistas, tests). Cada evidencia ajusta el nivel de la
competencia y dispara el recálculo de trayectorias y encajes.
"""

import uuid
from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, SmallInteger, String, Text, func
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from gemelo_core.modelos.base import Base, ConMarcasTiempo


class Usuario(ConMarcasTiempo, Base):
    __tablename__ = "usuario"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    email: Mapped[str] = mapped_column(String(320), unique=True)
    nombre: Mapped[str] = mapped_column(String(80), default="")
    hash_contrasena: Mapped[str] = mapped_column(String(255))
    # RGPD: fecha y versión del texto de consentimiento aceptado
    consentimiento_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    consentimiento_version: Mapped[str | None] = mapped_column(String(16))
    # La cuenta solo se puede usar tras confirmar el correo
    verificado_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Asistente de bienvenida terminado (o pospuesto) por el usuario
    bienvenida_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Avatar elegido de la colección de la app; sin avatar se muestra la inicial
    avatar: Mapped[str | None] = mapped_column(String(16))

    gemelo: Mapped["Gemelo"] = relationship(
        back_populates="usuario", cascade="all, delete-orphan", uselist=False
    )


class CodigoVerificacion(Base):
    """Código y enlace enviados por correo para activar la cuenta o recuperar la contraseña.
    Se guardan solo sus resúmenes (hash). Hay como mucho uno por usuario: la activación es
    para cuentas sin activar y la recuperación para cuentas ya activas."""

    __tablename__ = "codigo_verificacion"

    usuario_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("usuario.id", ondelete="CASCADE"), primary_key=True
    )
    hash_codigo: Mapped[str] = mapped_column(String(64))
    hash_enlace: Mapped[str] = mapped_column(String(64), unique=True)
    intentos: Mapped[int] = mapped_column(SmallInteger, default=0)
    expira_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    enviado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    # «activacion» o «recuperacion»: un enlace de un tipo no sirve para el otro
    proposito: Mapped[str] = mapped_column(
        String(12), default="activacion", server_default="activacion"
    )


class SesionUsuario(Base):
    """Sesión iniciada. La cookie lleva un token aleatorio; aquí solo se guarda su hash."""

    __tablename__ = "sesion_usuario"

    hash_token: Mapped[str] = mapped_column(String(64), primary_key=True)
    usuario_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("usuario.id", ondelete="CASCADE"), index=True
    )
    creada_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    expira_en: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class Gemelo(ConMarcasTiempo, Base):
    """Gemelo digital profesional de un usuario."""

    __tablename__ = "gemelo"

    id: Mapped[int] = mapped_column(primary_key=True)
    usuario_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("usuario.id", ondelete="CASCADE"), unique=True
    )
    # Ocupaciones ESCO del puesto actual y del anterior: punto de partida de «Mi futuro».
    # Se deducen de la trayectoria y se vacían cuando un CV nuevo la cambia.
    ocupacion_actual_uri: Mapped[str | None] = mapped_column(
        ForeignKey("ocupacion.uri", ondelete="SET NULL")
    )
    ocupacion_anterior_uri: Mapped[str | None] = mapped_column(
        ForeignKey("ocupacion.uri", ondelete="SET NULL")
    )
    # Ocupación ESCO que el usuario ha elegido como destino profesional
    destino_uri: Mapped[str | None] = mapped_column(
        ForeignKey("ocupacion.uri", ondelete="SET NULL")
    )
    destino_en: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    nivel_ingles: Mapped[str | None] = mapped_column(String(2))  # MCER: A1..C2
    # Resumen seudonimizado de la trayectoria (sin datos identificativos)
    trayectoria: Mapped[dict | None] = mapped_column(JSONB)

    usuario: Mapped[Usuario] = relationship(back_populates="gemelo")
    competencias: Mapped[list["GemeloCompetencia"]] = relationship(
        back_populates="gemelo", cascade="all, delete-orphan"
    )


class GemeloCompetencia(Base):
    """Estado de una competencia ESCO dentro del gemelo."""

    __tablename__ = "gemelo_competencia"

    gemelo_id: Mapped[int] = mapped_column(
        ForeignKey("gemelo.id", ondelete="CASCADE"), primary_key=True
    )
    competencia_uri: Mapped[str] = mapped_column(
        ForeignKey("competencia.uri", ondelete="CASCADE"), primary_key=True
    )
    nivel_declarado: Mapped[float | None] = mapped_column(Float)  # 0..1
    nivel_demostrado: Mapped[float | None] = mapped_column(Float)  # 0..1
    num_evidencias: Mapped[int] = mapped_column(Integer, default=0)
    actualizado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    gemelo: Mapped[Gemelo] = relationship(back_populates="competencias")


class Evidencia(Base):
    """Prueba que respalda (o no) una competencia: fragmento de CV, respuesta de entrevista..."""

    __tablename__ = "evidencia"

    id: Mapped[int] = mapped_column(primary_key=True)
    gemelo_id: Mapped[int] = mapped_column(ForeignKey("gemelo.id", ondelete="CASCADE"), index=True)
    competencia_uri: Mapped[str] = mapped_column(ForeignKey("competencia.uri", ondelete="CASCADE"))
    origen: Mapped[str] = mapped_column(
        String(16)
    )  # cv | conservada | manual | linkedin | entrevista | test
    fragmento: Mapped[str | None] = mapped_column(Text)
    puntuacion: Mapped[float | None] = mapped_column(Float)  # 0..1
    explicacion: Mapped[str | None] = mapped_column(Text)
    entrevista_id: Mapped[int | None] = mapped_column(
        ForeignKey("entrevista.id", ondelete="CASCADE")
    )
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class Entrevista(Base):
    """Práctica del Entrenador: una entrevista simulada sobre una oferta, una competencia,
    un curso o el inglés. Solo se guarda texto: el audio se descarta."""

    __tablename__ = "entrevista"

    id: Mapped[int] = mapped_column(primary_key=True)
    gemelo_id: Mapped[int] = mapped_column(ForeignKey("gemelo.id", ondelete="CASCADE"), index=True)
    # Qué se practica: oferta | competencia | formacion | ingles, y su referencia
    # (id de la oferta, URI ESCO de la competencia o código de la especialidad del SEPE)
    tipo: Mapped[str] = mapped_column(String(16), default="oferta", server_default="oferta")
    referencia: Mapped[str] = mapped_column(String(255), default="", server_default="")
    titulo: Mapped[str] = mapped_column(String(512), default="", server_default="")
    oferta_id: Mapped[int | None] = mapped_column(ForeignKey("oferta.id", ondelete="SET NULL"))
    modo: Mapped[str] = mapped_column(String(8), default="texto")  # texto | voz
    # Preguntas previstas y de qué tratan (se adaptan a cada respuesta al hacerlas)
    plan: Mapped[dict | None] = mapped_column(JSONB)
    turnos: Mapped[list | None] = mapped_column(JSONB)  # [{rol, texto, ...}]
    estado: Mapped[str] = mapped_column(
        String(12), default="en_curso", server_default="en_curso"
    )  # en_curso | terminada
    # Valoración pregunta a pregunta y qué cambió en el gemelo
    valoracion: Mapped[dict | None] = mapped_column(JSONB)
    nota_global: Mapped[float | None] = mapped_column(Float)
    nivel_ingles_estimado: Mapped[str | None] = mapped_column(String(2))
    creado_en: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    actualizado_en: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )
