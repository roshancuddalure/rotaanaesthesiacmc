/** Keep the already focused editor field reachable after viewport changes.
 * Never chooses a different field or alters a draft. Resizing also occurs with
 * browser chrome and zoom, so this does not infer a virtual keyboard.
 */
export function installViewportFieldVisibility() {
  let frame = 0;
  const reveal = () => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      if (!(active instanceof HTMLElement) || !active.matches('input, select, textarea')
        || active.closest('[hidden], [inert]') || !active.closest('dialog[open], [role="dialog"][aria-modal="true"]')) return;
      active.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
    });
  };
  window.addEventListener('resize', reveal);
  window.visualViewport?.addEventListener('resize', reveal);
}
