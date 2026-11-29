/** Keep the existing long-list count, bulk actions and sortable headers reachable.
 * Only presentation/scrolling changes: existing controls and handlers stay put.
 */
export function installMemberTableControls(doc: Document = document) {
  const win = doc.defaultView;
  if (!win) return () => {};
  let frame = 0;
  const watched = new Map<HTMLElement, HTMLElement>();
  const measure = (caption: HTMLElement, panel: HTMLElement) => {
    panel.style.setProperty('--member-caption-height', `${Math.ceil(caption.getBoundingClientRect().height)}px`);
  };
  const observer = new win.ResizeObserver(entries => {
    for (const entry of entries) {
      const caption = entry.target as HTMLElement;
      const panel = watched.get(caption);
      if (panel) measure(caption, panel);
    }
  });
  const refresh = () => {
    for (const [caption] of watched) if (!caption.isConnected) { observer.unobserve(caption); watched.delete(caption); }
    const panel = doc.querySelector<HTMLElement>('#view-root #member-list');
    const caption = panel?.querySelector<HTMLElement>(':scope > .table-caption');
    if (!panel || !caption || !panel.querySelector('.member-table')) return;
    panel.classList.add('member-list-scroll');
    if (!panel.hasAttribute('tabindex')) panel.tabIndex = 0;
    if (!watched.has(caption)) { watched.set(caption, panel); observer.observe(caption); }
    measure(caption, panel);
  };
  const schedule = () => { if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; refresh(); }); };
  const mutations = new win.MutationObserver(schedule);
  mutations.observe(doc.body, {childList:true,subtree:true});
  win.addEventListener('resize', schedule);
  refresh();
  return () => { mutations.disconnect(); observer.disconnect(); win.removeEventListener('resize',schedule); win.cancelAnimationFrame(frame); };
}
