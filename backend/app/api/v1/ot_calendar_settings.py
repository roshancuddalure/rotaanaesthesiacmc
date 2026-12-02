"""The administrator switch remains accessible while OT calendars are disabled."""

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, ConfigDict, Field, StrictBool
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.api.v1.auth import require_admin
from app.db.session import get_db
from app.models import UserAccount
from app.services import ot_calendar_feature as feature

router = APIRouter(prefix="/admin/ot-calendar-settings", dependencies=[Depends(require_admin)])


class FeatureUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")
    enabled: StrictBool
    base_revision: str = Field(min_length=1, max_length=64)


@router.get("")
def get_settings(response: Response, db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    return feature.status(db)


@router.put("")
def put_settings(payload: FeatureUpdate, db: Session = Depends(get_db),
                 operator: UserAccount = Depends(require_admin)):
    try:
        return feature.update(db, payload, operator)
    except OperationalError as exc:
        db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "55P03":
            raise HTTPException(409, "Allocation work is active. Try changing the OT setting after it finishes.") from exc
        raise
