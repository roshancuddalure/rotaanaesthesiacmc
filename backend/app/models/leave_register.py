"""Leave register version 2: yearly workbook downloads and their attributable syncs.

``LeaveRegisterFile`` is one downloaded workbook (its id is embedded in the file).
``baseline`` is what that workbook holds, ``{person id: [ISO days]}``; it starts as the
software's full-day leave at download and becomes the uploaded sheet after each sync,
so a later upload of the same file applies only the edits made since.
``LeaveRegisterSync`` is one upload: previewed, then applied (or left to expire), with
every change line and the record operations needed to undo it.
"""

from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import JSON, DateTime, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column

from app.db.session import Base


class LeaveRegisterFile(Base):
    __tablename__ = "leave_register_files"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    year: Mapped[int] = mapped_column(Integer, index=True)
    members: Mapped[dict] = mapped_column(JSON)
    baseline: Mapped[dict] = mapped_column(JSON)
    created_by_id: Mapped[UUID | None] = mapped_column(nullable=True)
    created_by_name: Mapped[str] = mapped_column(String(255))
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    baseline_updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class LeaveRegisterSync(Base):
    __tablename__ = "leave_register_syncs"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    file_id: Mapped[UUID] = mapped_column(ForeignKey("leave_register_files.id"), index=True)
    year: Mapped[int] = mapped_column(Integer, index=True)
    filename: Mapped[str] = mapped_column(String(255))
    file_sha256: Mapped[str] = mapped_column(String(64))
    status: Mapped[str] = mapped_column(String(20), default="previewed", index=True)
    plan_hash: Mapped[str] = mapped_column(String(64))
    sheet_days: Mapped[dict] = mapped_column(JSON)
    summary: Mapped[dict] = mapped_column(JSON)
    changes: Mapped[list] = mapped_column(JSON)
    operations: Mapped[list] = mapped_column(JSON, default=list)
    previous_baseline: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    uploaded_by_id: Mapped[UUID | None] = mapped_column(nullable=True)
    uploaded_by_name: Mapped[str] = mapped_column(String(255))
    uploaded_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow, index=True)
    applied_by_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    applied_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    undone_by_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    undone_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
