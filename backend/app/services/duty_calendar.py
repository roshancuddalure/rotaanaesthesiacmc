"""Shared duty-date policy. Weekend switches do not shorten overnight duties."""


def calendar_block(rule, day):
    if rule is None or day is None:
        return None
    if day.weekday() == 5 and not getattr(rule, 'allocate_on_saturday', True):
        return 'saturday_not_allowed'
    if day.weekday() == 6 and not getattr(rule, 'allocate_on_sunday', True):
        return 'sunday_not_allowed'
    return None


def duty_runs_on_date(rule, day):
    return calendar_block(rule, day) is None


def calendar_message(day):
    return f"{day.strftime('%A')} allocation is disabled for this duty in Rota Rules"
