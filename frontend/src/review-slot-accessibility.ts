/** Focus lifecycle for the nested Review slot overlay; delegated actions stay on view-root. */
export function installReviewSlotAccessibility(doc: Document = document): void {
  const win = doc.defaultView;
  if (!win) return;
  let current: HTMLElement | null = null;
  let opener: HTMLElement | null = null;
  let openerSlot: string | undefined;
  const background = new Map<HTMLElement, boolean>();
  const release = () => { for (const [node, inert] of background) node.inert = inert; background.clear(); };
  const visible = (node: HTMLElement) => node.isConnected && node.getClientRects().length > 0
    && !node.closest('[hidden], [inert]') && win.getComputedStyle(node).visibility === 'visible';
  const controls = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea, summary, [tabindex]')]
    .filter(node => node.tabIndex >= 0 && !node.matches(':disabled') && visible(node));
  const refresh = () => {
    const next = doc.querySelector<HTMLElement>('#rota-review-slot-modal');
    const previous = current;
    const ownedFocus = !!previous && (previous.contains(doc.activeElement) || doc.activeElement === doc.body);
    release();
    if (next && !previous) {
      opener = doc.activeElement instanceof win.HTMLElement ? doc.activeElement : null;
      openerSlot = opener?.closest<HTMLElement>('[data-open-rota-review-slot]')?.dataset.openRotaReviewSlot;
    }
    current = next;
    // Native dialogs supply their own modality and focus restoration.
    if (doc.querySelector('dialog[open]')) return;
    if (next) {
      let branch: HTMLElement = next;
      while (branch.parentElement && branch !== doc.body) {
        for (const sibling of branch.parentElement.children) if (sibling !== branch && sibling instanceof win.HTMLElement) {
          background.set(sibling, sibling.inert); sibling.inert = true;
        }
        branch = branch.parentElement;
      }
      if (!next.contains(doc.activeElement)) controls(next)[0]?.focus({ preventScroll: true });
    } else if (ownedFocus) {
      const anotherOverlay = [...doc.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"]')]
        .some(node => visible(node));
      if (anotherOverlay) return;
      const replacement = openerSlot ? [...doc.querySelectorAll<HTMLElement>('[data-open-rota-review-slot]')]
        .find(node => node.dataset.openRotaReviewSlot === openerSlot && visible(node)) : null;
      const target = opener && visible(opener) ? opener : replacement;
      target?.focus({ preventScroll: true });
      opener = null; openerSlot = undefined;
    }
  };
  new win.MutationObserver(refresh).observe(doc.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['open'] });
  doc.addEventListener('keydown', event => {
    if (!current || doc.querySelector('dialog[open]') || event.defaultPrevented) return;
    if (event.key === 'Escape') {
      const help = event.target instanceof win.Element ? event.target.closest('[data-help][aria-expanded="true"]') : null;
      if (help) return;
      event.preventDefault(); current.querySelector<HTMLButtonElement>('[data-close-review-slot-modal]')?.click();
    } else if (event.key === 'Tab') {
      const items = controls(current), first = items[0], last = items[items.length - 1];
      if (!first || !last) { event.preventDefault(); return; }
      if (event.shiftKey && (doc.activeElement === first || !current.contains(doc.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (doc.activeElement === last || !current.contains(doc.activeElement))) { event.preventDefault(); first.focus(); }
    }
  }, true);
  refresh();
}
