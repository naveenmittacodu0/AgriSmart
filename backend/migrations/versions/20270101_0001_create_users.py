"""Create the initial user identity table."""

from alembic import op
import sqlalchemy as sa

revision = "20270101_0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), server_default=sa.text("gen_random_uuid()"), nullable=False),
        sa.Column("email", sa.String(length=254), nullable=False),
        sa.Column("password_hash", sa.Text(), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
        sa.UniqueConstraint("email", name="uq_users_email"),
        sa.CheckConstraint(
            "email <> '' AND email = lower(btrim(email)) AND email !~ '[[:space:]]'",
            name="ck_users_normalized_email",
        ),
        sa.CheckConstraint("btrim(password_hash) <> ''", name="ck_users_nonempty_password_hash"),
        schema="public",
    )
    if op.get_context().config.attributes["agrismart_database"] == "agrismart":
        op.execute("GRANT SELECT, INSERT, UPDATE ON public.users TO agrismart_app")


def downgrade() -> None:
    op.drop_table("users", schema="public")
