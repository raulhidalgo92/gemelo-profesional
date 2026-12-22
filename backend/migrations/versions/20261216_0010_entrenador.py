# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Entrenador: qué se practica en cada entrevista, su plan, su estado y su valoración.

Revisión: 0010
Anterior: 0009
Fecha: 2026-12-16
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0010"
down_revision: str | None = "0009"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "entrevista",
        sa.Column("tipo", sa.String(length=16), server_default="oferta", nullable=False),
    )
    op.add_column(
        "entrevista",
        sa.Column("referencia", sa.String(length=255), server_default="", nullable=False),
    )
    op.add_column(
        "entrevista", sa.Column("titulo", sa.String(length=512), server_default="", nullable=False)
    )
    op.add_column(
        "entrevista", sa.Column("plan", postgresql.JSONB(astext_type=sa.Text()), nullable=True)
    )
    op.add_column(
        "entrevista",
        sa.Column("estado", sa.String(length=12), server_default="en_curso", nullable=False),
    )
    op.add_column(
        "entrevista",
        sa.Column("valoracion", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column(
        "entrevista",
        sa.Column(
            "actualizado_en",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )


def downgrade() -> None:
    for columna in (
        "actualizado_en",
        "valoracion",
        "estado",
        "plan",
        "titulo",
        "referencia",
        "tipo",
    ):
        op.drop_column("entrevista", columna)
