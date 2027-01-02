"""The initial identity record. Password hashing belongs to the authentication phase."""

from datetime import datetime
from uuid import UUID

from sqlalchemy import Boolean, CheckConstraint, DateTime, PrimaryKeyConstraint, String, Text, UniqueConstraint, Uuid, func, text
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, validates

NORMAL_EMAIL = "email <> '' AND email = lower(btrim(email)) AND email !~ '[[:space:]]'"
NONEMPTY_HASH = "btrim(password_hash) <> ''"


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"
    __table_args__ = (
        PrimaryKeyConstraint("id", name="pk_users"),
        UniqueConstraint("email", name="uq_users_email"),
        CheckConstraint(NORMAL_EMAIL, name="ck_users_normalized_email"),
        CheckConstraint(NONEMPTY_HASH, name="ck_users_nonempty_password_hash"),
        {"schema": "public"},
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, server_default=text("gen_random_uuid()"))
    email: Mapped[str] = mapped_column(String(254), nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=func.now(),
                                               onupdate=func.now())

    @validates("email")
    def normalize_email(self, _key: str, email: str) -> str:
        return email.strip().lower()
