"""Reviewed member-draft unit changes, validated without ORM mutations."""
from uuid import UUID

from fastapi import HTTPException

from app.models import Unit
from app.services.allocation_scope import locked_unit_ids
from app.services.extra_duty import _slot_view


def projected_slots(db, slots, proposals, context):
    """Return final slot views and exact before-images for new assignments only."""
    views = dict(slots)
    changes = []
    seen = set()
    for decision in proposals:
        sid = decision['slot_id']
        if sid in seen:
            raise HTTPException(409, 'A duty occurs twice in this proposal. Generate a fresh draft.')
        seen.add(sid)
        if 'unit_id' not in decision and 'original_unit_id' not in decision:
            continue  # Historical jobs did not change template units.
        slot = slots.get(sid)
        if slot is None or 'unit_id' not in decision or 'original_unit_id' not in decision:
            raise HTTPException(409, 'A reviewed unit change is incomplete. Generate a fresh draft.')
        current = str(slot.unit_id) if slot.unit_id else None
        if decision['original_unit_id'] != current:
            raise HTTPException(409, 'A template unit changed. Generate a fresh proposal.')
        target = decision['unit_id']
        if target == current:
            continue
        if slot.template_status == 'excluded' or any(
            str(a.status).lower() in {'assigned', 'confirmed', 'draft'} for a in slot.assignments
        ):
            raise HTTPException(409, 'Existing or excluded duties cannot change unit in member generation.')
        try:
            target_id = UUID(target)
        except (ValueError, TypeError, AttributeError):
            raise HTTPException(409, 'The reviewed target unit is invalid.') from None
        included = locked_unit_ids(db, slot.rota_period_id, context)
        if included is not None and target_id not in included:
            raise HTTPException(409, 'The reviewed target unit is outside this month\'s scope.')
        unit = db.get(Unit, target_id)
        if unit is None:
            raise HTTPException(409, 'The reviewed target unit no longer exists.')
        views[sid] = _slot_view(slot, unit)
        changes.append({'slot_id': sid, 'unit_id_before': current, 'unit_id_after': str(target_id)})
    return views, changes


def apply_unit_changes(slots, changes):
    for change in changes:
        slots[change['slot_id']].unit_id = UUID(change['unit_id_after'])


def restore_unit_changes(db, changes):
    from app.models import DutySlot

    for change in changes:
        slot = db.get(DutySlot, UUID(change['slot_id']))
        if slot is None or str(slot.unit_id) != change['unit_id_after']:
            raise HTTPException(409, 'A generated duty unit changed; automatic reversal is unsafe.')
        slot.unit_id = UUID(change['unit_id_before']) if change['unit_id_before'] else None
