"""Dated type opportunities, shared by allocation and duty-mix reporting.

These are structural opportunities, not a promise of final placement. Rest,
overlap, quotas, staffing and OT still run through the canonical transfer checks.
"""
from collections import defaultdict


def opportunity_index(slots, people, can_take):
    """Keep zero-held types visible using the caller's canonical dated check."""
    index = defaultdict(set)
    for key, slot in slots:
        for person in people:
            if can_take(person, key):
                index[person].add(slot.duty_type)
    return index


def structural_types(context, person_id, slots=None):
    """Types with an included posting and at least one non-leave duty window.

    Accepts ExtraDutyContext; uses its existing eligibility and unit-policy caches.
    Does not make the opportunity set depend on the order of provisional duties.
    """
    from app.services.leave_semantics import is_active, leave_blocks_slot
    from app.services.leave_semantics import leaves_for_slot

    cache = getattr(context, '_type_opportunities', None)
    if cache is None:
        cache = context._type_opportunities = {}
    if person_id in cache:
        return cache[person_id]
    person = context.persons.get(person_id)
    found = set()
    if person is None or person.active_status != 'active':
        cache[person_id] = frozenset()
        return cache[person_id]
    windows = set()
    for slot in context.slots if slots is None else slots:
        if (getattr(slot, 'template_status', None) == 'excluded'
                or not context.starts_on <= slot.duty_date <= context.ends_on):
            continue
        if (context.included_unit_ids is not None
                and getattr(slot, 'unit_id', None) not in context.included_unit_ids):
            continue
        key = (slot.duty_date, slot.duty_type, slot.call_level, slot.starts_at, slot.ends_at)
        if key in windows or slot.duty_type in found:
            continue
        windows.add(key)
        if any(is_active(leave.status) and leave_blocks_slot(leave, slot)
               for leave in leaves_for_slot(context.leaves, slot, person_id).get(person_id, [])):
            continue
        for unit_id in context.person_units(slot.duty_date).get(person_id, ()):
            unit = context.units.get(unit_id)
            if unit is None or (unit.active_status or 'active') != 'active':
                continue
            if (context.eligibility_block(person_id, slot, unit_id) is None
                    and not context.unit_rule_blocks(slot, unit_id)):
                found.add(slot.duty_type)
                break
    cache[person_id] = frozenset(found)
    return cache[person_id]
