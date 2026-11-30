# Gemelo digital profesional · TFG Grado en Ingeniería Informática (UNIR)
# SPDX-License-Identifier: Apache-2.0
"""Mi futuro: punto de partida y destino del gemelo, y vectores de las especialidades del SEPE.

Revisión: 0009
Anterior: 0008
Fecha: 2026-11-26
"""

from collections.abc import Sequence

import pgvector.sqlalchemy
import sqlalchemy as sa
from alembic import op

revision: str = "0009"
down_revision: str | None = "0008"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    for columna in ("ocupacion_anterior_uri", "destino_uri"):
        op.add_column("gemelo", sa.Column(columna, sa.String(length=255), nullable=True))
        op.create_foreign_key(
            op.f(f"fk_gemelo_{columna}_ocupacion"),
            "gemelo",
            "ocupacion",
            [columna],
            ["uri"],
            ondelete="SET NULL",
        )
    op.add_column("gemelo", sa.Column("destino_en", sa.DateTime(timezone=True), nullable=True))

    op.add_column(
        "especialidad_formativa",
        sa.Column("embedding", pgvector.sqlalchemy.Vector(dim=1024), nullable=True),
    )
    op.execute(
        "CREATE INDEX ix_especialidad_formativa_embedding_hnsw ON especialidad_formativa "
        "USING hnsw (embedding vector_cosine_ops)"
    )


def downgrade() -> None:
    op.execute("DROP INDEX IF EXISTS ix_especialidad_formativa_embedding_hnsw")
    op.drop_column("especialidad_formativa", "embedding")
    op.drop_column("gemelo", "destino_en")
    for columna in ("destino_uri", "ocupacion_anterior_uri"):
        op.drop_constraint(op.f(f"fk_gemelo_{columna}_ocupacion"), "gemelo", type_="foreignkey")
        op.drop_column("gemelo", columna)
