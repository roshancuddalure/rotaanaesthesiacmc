/** Pagination for complete, locally filtered record collections. Keeps form state in the DOM. */
export function installListPagination(root: HTMLElement = document.body): () => void {
  const selector = 'table, .card-list, .member-card-list, .candidate-list, .assigned-list, .unit-editor-list, .registry-unit-list, .rb-list, .rr-cat__body, .rr-history, .mw-call-timeline, .mw-timeline, .mw-roster-list, .leave-day-person-list, .rota-slot-card-list, .rota-day-compact-list, .rota-short-list, .rota-distribution-list, [data-paginate-list]';
  type State = { page: number; size: number; bar: HTMLElement; rows: HTMLElement[] };
  const states = new WeakMap<HTMLElement, State>();
  const managed = new Set<HTMLElement>();
  let frame = 0;
  function refresh(host: HTMLElement, reset = false) {
    // Analysis tables have data-level pagination, shared with their mobile cards.
    if (host.querySelector('[data-table-paginator]') || host.closest('.panel, .mobile-section')?.querySelector('[data-table-paginator]')) {
      const previous = states.get(host);
      previous?.rows.forEach(row => row.removeAttribute('data-pagination-hidden'));
      previous?.bar.remove();
      states.delete(host);
      managed.delete(host);
      return;
    }
    const children = host instanceof HTMLTableElement ? [...host.tBodies].flatMap(body => [...body.children]) : [...host.children];
    // Temporarily remove our own hiding before reading external CSS filters.
    // This happens synchronously before paint and preserves the original nodes.
    children.forEach(row => row.removeAttribute('data-pagination-hidden'));
    const rows = children.filter((row): row is HTMLElement => row instanceof HTMLElement && (!host.matches('.mw-roster-list') || row.matches('article')) && !row.hidden && getComputedStyle(row).display !== 'none' && !row.matches('.paginator, .empty, .ds-empty, h1, h2, h3, h4, h5, h6') && !row.querySelector('td.empty, td .ds-empty'));
    let state = states.get(host);
    if (!state && rows.length <= 10) return;
    if (!state) {
      const bar = document.createElement('nav');
      bar.className = 'paginator list-paginator';
      const heading = host.getAttribute('aria-label') || host.querySelector('caption')?.textContent || host.closest('.panel, section')?.querySelector('h2, h3, h4')?.textContent || 'List';
      bar.setAttribute('aria-label', `${heading.trim()} pages`);
      const sizes = host.dataset.pageSize === '25' ? [10, 20, 25, 30, 50, 100] : [10, 20, 30, 50, 100];
      bar.innerHTML = `<label>Rows per page <select aria-label="Rows per page">${sizes.map(size => `<option>${size}</option>`).join('')}</select></label><div class="paginator-controls"><button type="button" data-list-first>First</button><button type="button" data-list-prev>Previous</button><span data-list-info aria-live="polite"></span><button type="button" data-list-next>Next</button><button type="button" data-list-last>Last</button></div><label class="paginator-jump">Go to page <input type="number" inputmode="numeric" min="1" step="1" value="1" aria-label="Go to page"></label>`;
      state = { page: 0, size: sizes.includes(Number(host.dataset.pageSize)) ? Number(host.dataset.pageSize) : 10, bar, rows: [] };
      (bar.querySelector("select") as HTMLSelectElement).value = String(state.size);
      states.set(host, state);
      managed.add(host);
      const current = state;
      bar.addEventListener('click', event => {
        const button = (event.target as Element).closest('button');
        if (!button || button.disabled) return;
        if (button.hasAttribute('data-list-first')) current.page = 0;
        else if (button.hasAttribute('data-list-last')) current.page = Math.max(0, Math.ceil(current.rows.length / current.size) - 1);
        else current.page += button.hasAttribute('data-list-prev') ? -1 : 1;
        refresh(host);
      });
      const jump = bar.querySelector<HTMLInputElement>('[aria-label="Go to page"]')!;
      const go = () => {
        const page = Number(jump.value);
        if (!Number.isInteger(page) || page < 1 || page > Math.max(1, Math.ceil(current.rows.length / current.size))) {
          jump.value = String(current.page + 1);
          return;
        }
        current.page = page - 1;
        refresh(host);
      };
      jump.addEventListener('change', go);
      jump.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); go(); } });
      bar.querySelector('select')!.addEventListener('change', event => {
        const size = Number((event.target as HTMLSelectElement).value);
        if (!sizes.includes(size)) return;
        current.size = size;
        current.page = 0;
        refresh(host);
      });
    }
    if (reset || rows.length !== state.rows.length || rows.some((row, index) => row !== state!.rows[index])) state.page = 0;
    state.rows = rows;
    state.page = Math.max(0, Math.min(state.page, Math.ceil(rows.length / state.size) - 1));
    rows.forEach((row, index) => {
      row.toggleAttribute('data-pagination-hidden', index < state!.page * state!.size || index >= (state!.page + 1) * state!.size);
    });
    const text = `${rows.length ? state.page * state.size + 1 : 0}–${Math.min((state.page + 1) * state.size, rows.length)} of ${rows.length} · Page ${state.page + 1} of ${Math.max(1, Math.ceil(rows.length / state.size))}`;
    const info = state.bar.querySelector('[data-list-info]')!;
    if (info.textContent !== text) info.textContent = text;
    state.bar.querySelector<HTMLButtonElement>('[data-list-prev]')!.disabled = state.page === 0;
    state.bar.querySelector<HTMLButtonElement>('[data-list-next]')!.disabled = (state.page + 1) * state.size >= rows.length;
    state.bar.querySelector<HTMLButtonElement>('[data-list-first]')!.disabled = state.page === 0;
    state.bar.querySelector<HTMLButtonElement>('[data-list-last]')!.disabled = (state.page + 1) * state.size >= rows.length;
    const jump = state.bar.querySelector<HTMLInputElement>('[aria-label="Go to page"]')!;
    jump.max = String(Math.max(1, Math.ceil(rows.length / state.size)));
    if (document.activeElement !== jump) jump.value = String(state.page + 1);
    state.bar.hidden = host.hidden || !host.getClientRects().length;
    // Paging stays outside a horizontally scrolling table, so its controls do
    // not disappear off-screen with the right-hand columns.
    const parent = host.parentElement;
    const anchor = host instanceof HTMLTableElement && parent?.matches('.table-scroll, .table-panel')
      && parent.querySelectorAll(':scope > table').length === 1 ? parent : host;
    if (anchor.nextElementSibling !== state.bar) anchor.after(state.bar);
  }
  function scan() {
    managed.forEach(host => { if (!host.isConnected) { states.get(host)?.bar.remove(); managed.delete(host); } });
    root.querySelectorAll<HTMLElement>(selector).forEach(host => refresh(host));
  }
  const observer = new MutationObserver(records => {
    if (records.some(record => !(record.target as Element).closest?.('.list-paginator')) && !frame) {
      frame = requestAnimationFrame(() => { frame = 0; scan(); });
    }
  });
  observer.observe(root, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden', 'style', 'class', 'open'] });
  window.addEventListener('resize', scan);
  scan();
  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    window.removeEventListener('resize', scan);
    managed.forEach(host => {
      const state = states.get(host)!;
      state.rows.forEach(row => row.removeAttribute('data-pagination-hidden'));
      state.bar.remove();
    });
  };
}
