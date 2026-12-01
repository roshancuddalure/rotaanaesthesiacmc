"""Leave register version 2: downloaded yearly workbooks and their syncs. Additive schema."""

from alembic import op
import sqlalchemy as sa

revision = "20261201_0031"
down_revision = "20261114_0030"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "leave_register_files",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("members", sa.JSON(), nullable=False),
        sa.Column("baseline", sa.JSON(), nullable=False),
        sa.Column("created_by_id", sa.Uuid(), nullable=True),
        sa.Column("created_by_name", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("baseline_updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_leave_register_files_year", "leave_register_files", ["year"])
    op.create_index("ix_leave_register_files_created_at", "leave_register_files", ["created_at"])
    op.create_table(
        "leave_register_syncs",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("file_id", sa.Uuid(), sa.ForeignKey("leave_register_files.id"), nullable=False),
        sa.Column("year", sa.Integer(), nullable=False),
        sa.Column("filename", sa.String(255), nullable=False),
        sa.Column("file_sha256", sa.String(64), nullable=False),
        sa.Column("status", sa.String(20), nullable=False),
        sa.Column("plan_hash", sa.String(64), nullable=False),
        sa.Column("sheet_days", sa.JSON(), nullable=False),
        sa.Column("summary", sa.JSON(), nullable=False),
        sa.Column("changes", sa.JSON(), nullable=False),
        sa.Column("operations", sa.JSON(), nullable=False),
        sa.Column("previous_baseline", sa.JSON(), nullable=True),
        sa.Column("uploaded_by_id", sa.Uuid(), nullable=True),
        sa.Column("uploaded_by_name", sa.String(255), nullable=False),
        sa.Column("uploaded_at", sa.DateTime(), nullable=False),
        sa.Column("applied_by_name", sa.String(255), nullable=True),
        sa.Column("applied_at", sa.DateTime(), nullable=True),
        sa.Column("undone_by_name", sa.String(255), nullable=True),
        sa.Column("undone_at", sa.DateTime(), nullable=True),
    )
    for column in ("file_id", "year", "status", "uploaded_at"):
        op.create_index(f"ix_leave_register_syncs_{column}", "leave_register_syncs", [column])


def downgrade():
    op.drop_table("leave_register_syncs")
    op.drop_table("leave_register_files")
