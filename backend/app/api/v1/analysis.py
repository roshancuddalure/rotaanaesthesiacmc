"""Authenticated duty analysis: historical dashboards and current saved-month statistics.

All routes require the current user; monthly statistics are read-only.
``/analysis/manual-review`` reads CSV artefacts from ``Plan/Data/analysis_rebuild`` on disk.
"""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.api.v1.auth import current_user
from app.services.analysis import analyze_dashboard, analyze_preflight, analysis_manual_review

router = APIRouter(dependencies=[Depends(current_user)])


@router.get("/analysis/dashboard")
def get_analysis_dashboard(db: Session = Depends(get_db)) -> dict[str, object]:
    return analyze_dashboard(db)


@router.get("/analysis/preflight")
def get_analysis_preflight(db: Session = Depends(get_db)) -> dict[str, object]:
    return analyze_preflight(db)


@router.get("/analysis/manual-review")
def get_analysis_manual_review(limit: int = 300) -> dict[str, object]:
    return analysis_manual_review(limit=limit)


@router.get("/analysis/monthly-statistics")
def get_monthly_statistics(month: str, db: Session = Depends(get_db)) -> dict:
    from app.services.duty_statistics import build_monthly_statistics
    try:
        with db.no_autoflush:
            return build_monthly_statistics(db, month)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail="Choose a valid month in YYYY-MM format.") from exc
