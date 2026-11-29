import { refreshRotaTableContext } from './rota-table-context';

/** Context labels only: never navigate away from or close an unsaved editor. */
export function installWorkspaceOrientation(doc: Document = document): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  let frame = 0;
  const refresh = () => {
    refreshRotaTableContext(doc);
    const section = doc.querySelector('#section-title')?.textContent?.trim();
    doc.querySelectorAll<HTMLDialogElement>('dialog[open]').forEach(dialog => {
      const header = dialog.querySelector('header');
      const title = header?.querySelector('h2, h3')?.textContent?.trim();
      if (!header || !section || !title || title === section) return;
      let crumb = header.querySelector<HTMLElement>('[data-workspace-breadcrumb]');
      if (!crumb) {
        crumb = doc.createElement('nav');
        crumb.className = 'workspace-breadcrumb';
        crumb.dataset.workspaceBreadcrumb = '';
        crumb.setAttribute('aria-label', 'Workspace breadcrumb');
        header.prepend(crumb);
      }
      const text = `${section} / ${title}`;
      if (crumb.textContent !== text) crumb.textContent = text;
    });
    doc.querySelectorAll<HTMLElement>('#view-root .table-scroll, dialog[open] .table-scroll').forEach(region => {
      if (!region.querySelector('table')) return;
      if (!region.hasAttribute('tabindex')) region.tabIndex = 0;
      if (!region.hasAttribute('role')) region.setAttribute('role', 'region');
      if (!region.hasAttribute('aria-label') && !region.hasAttribute('aria-labelledby')) {
        region.setAttribute('aria-label', region.querySelector('caption')?.textContent?.trim() || 'Scrollable data table');
      }
    });
  };
  const schedule = () => {
    if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; refresh(); });
  };
  const observer = new win.MutationObserver(schedule);
  observer.observe(doc.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['open']});
  refresh();
  return () => { observer.disconnect(); win.cancelAnimationFrame(frame); };
}
