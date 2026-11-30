import './table-readability.css';

/** Retain real controls and text while giving data tables readable columns. */
export function installTableReadability(doc: Document = document): () => void {
  const win = doc.defaultView;
  if (!win) return () => {};
  let frame = 0;
  const unitToken = /\bunit[\s\u00a0]*\d+[a-z]?\b/gi;
  const columnKind = (text: string) => {
    const label = text.trim().toLowerCase().replace(/\s+/g, ' ');
    if (/^(date|day|from|until|starts?|ends?|effective (from|until))$/.test(label)) return 'date';
    if (/\bunit\b/.test(label) && !/count|total|number|minimum/.test(label)) return 'unit';
    if (/^(member|person|name|doctor|previous member|proposed member|available member)$/.test(label)) return 'person';
    if (/^(duty|duty type|duty call pool|call level|dated call level)$/.test(label)) return 'duty';
    if (/reason|message|warning|description|explanation|note/.test(label)) return 'description';
    if (/^(status|safety|state)$/.test(label)) return 'status';
    if (/^(action|actions|tools)$/.test(label)) return 'actions';
    return '';
  };
  const scan = () => {
    doc.querySelectorAll<HTMLTableElement>('table').forEach(table => {
      table.classList.add('table-readable');
      // Horizontal scrolling belongs to the table, never to the whole page.
      if (!table.parentElement?.matches('.table-scroll, .table-panel, .table-readable-scroll')) {
        const region = doc.createElement('div');
        region.className = 'table-scroll table-readable-scroll';
        table.before(region);
        region.append(table);
      }
      const region = table.parentElement!;
      if (!region.hasAttribute('tabindex')) region.tabIndex = 0;
      if (!region.hasAttribute('role')) region.setAttribute('role', 'region');
      if (!region.hasAttribute('aria-label') && !region.hasAttribute('aria-labelledby')) {
        region.setAttribute('aria-label', `${table.getAttribute('aria-label') || table.caption?.textContent?.trim() || region.querySelector('h3')?.textContent?.trim() || 'Data table'} (scrollable)`);
      }
      const headings = table.tHead?.rows[table.tHead.rows.length - 1];
      const kinds: string[] = [];
      if (headings) {
        for (const cell of headings.cells) {
          const kind = cell.colSpan === 1 ? columnKind(cell.textContent ?? '') : '';
          for (let i = 0; i < cell.colSpan; i++) kinds.push(kind);
        }
      }
      for (const section of [table.tHead, ...table.tBodies, table.tFoot]) {
        if (!section) continue;
        for (const row of section.rows) {
          let column = 0;
          for (const cell of row.cells) {
            const kind = cell.colSpan === 1 ? kinds[column] : '';
            if (kind) cell.dataset.tableColumn = kind;
            else delete cell.dataset.tableColumn;
            column += cell.colSpan;
          }
        }
      }
      // Keep meaningful short labels together without modifying their value.
      const walker = doc.createTreeWalker(table, NodeFilter.SHOW_TEXT);
      const nodes: Text[] = [];
      while (walker.nextNode()) nodes.push(walker.currentNode as Text);
      for (const node of nodes) {
        if (!node.parentElement?.closest('th, td') || node.parentElement.closest('.table-unit-token, pre, code, script, style, textarea, select, [contenteditable]')) continue;
        const text = node.data;
        const matches = [...text.matchAll(unitToken)];
        if (!matches.length) continue;
        const fragment = doc.createDocumentFragment();
        let start = 0;
        for (const match of matches) {
          fragment.append(doc.createTextNode(text.slice(start, match.index)));
          const token = doc.createElement('span');
          token.className = 'table-unit-token';
          token.textContent = match[0];
          fragment.append(token);
          start = match.index! + match[0].length;
        }
        fragment.append(doc.createTextNode(text.slice(start)));
        node.replaceWith(fragment);
      }
    });
  };
  const schedule = () => { if (!frame) frame = win.requestAnimationFrame(() => { frame = 0; scan(); }); };
  const observer = new win.MutationObserver(schedule);
  observer.observe(doc.body, {childList: true, characterData: true, subtree: true});
  scan();
  return () => { observer.disconnect(); win.cancelAnimationFrame(frame); };
}
