"""ingresos_caja: dinero que entra a la caja sin ser venta ni abono de cliente

Revision ID: s6b7c8d9e0f1
Revises: r5a6b7c8d9e0
Create Date: 2026-12-17 14:00:00

Idempotente: solo crea la tabla si falta.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

# revision identifiers, used by Alembic.
revision: str = "s6b7c8d9e0f1"
down_revision: Union[str, None] = "r5a6b7c8d9e0"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    if "ingresos_caja" in sa.inspect(op.get_bind()).get_table_names():
        return
    op.create_table(
        "ingresos_caja",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("monto", sa.Numeric(14, 2), nullable=False),
        sa.Column("descripcion", sa.String(255), nullable=True),
        sa.Column("medio_pago", sa.String(20), nullable=False, server_default="efectivo"),
        sa.Column("fecha", sa.DateTime(), nullable=False),
        sa.Column("registrado_por", sa.String(50), nullable=False),
        sa.Column("caja_id", sa.Integer(), sa.ForeignKey("cierres_caja.id", ondelete="CASCADE"), nullable=False),
        sa.Column("anulado", sa.Boolean(), nullable=False, server_default=sa.false()),
    )
    op.create_index("ix_ingresos_caja_caja_id", "ingresos_caja", ["caja_id"])


def downgrade() -> None:
    op.drop_index("ix_ingresos_caja_caja_id", table_name="ingresos_caja")
    op.drop_table("ingresos_caja")
