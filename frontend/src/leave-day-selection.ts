/** Reflect the open and last selected leave date without changing its existing click actions. */
export function installLeaveDaySelection(doc: Document = document): void {
  const win = doc.defaultView;
  if (!win) return;
  let selected: string | undefined;
  let month: string | undefined;
  const refresh = () => {
    const buttons = [...doc.querySelectorAll<HTMLButtonElement>('#view-root [data-leave-day]')];
    const nextMonth = buttons[0]?.dataset.leaveDay?.slice(0, 7);
    if (nextMonth && month && nextMonth !== month) selected = undefined;
    if (nextMonth) month = nextMonth;
    const modal = doc.querySelector<HTMLElement>('#leave-day-modal');
    const openDate = modal?.dataset.leaveModalDate;
    if (openDate) selected = openDate;
    for (const button of buttons) {
      const active = button.dataset.leaveDay === selected;
      const expanded = button.dataset.leaveDay === openDate;
      button.setAttribute('aria-haspopup', 'dialog');
      button.setAttribute('aria-expanded', String(expanded));
      button.classList.toggle('leave-date-selected', active);
      if (active) button.setAttribute('aria-current', 'date');
      else button.removeAttribute('aria-current');
    }
  };
  let frame = 0;
  new win.MutationObserver(() => {
    if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; refresh(); });
  }).observe(doc.body, { childList: true, subtree: true });
  refresh();
}
