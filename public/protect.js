// Front-end deterrent: no right-click menu, no view-source / save / dev-tools shortcuts, no image dragging.
// (Real protection is on the server; this just stops casual copying.)
(() => {
  const editable = (el) => el && (el.closest('input, textarea, select, [contenteditable="true"]'));
  document.addEventListener('contextmenu', (e) => { if (!editable(e.target)) e.preventDefault(); });
  document.addEventListener('dragstart', (e) => { if (e.target && e.target.tagName === 'IMG') e.preventDefault(); });
  document.addEventListener('keydown', (e) => {
    const k = (e.key || '').toLowerCase(), c = e.ctrlKey || e.metaKey;
    if (k === 'f12' || (c && e.shiftKey && ['i', 'j', 'c', 'k'].includes(k)) || (c && ['u', 's'].includes(k)) || (e.metaKey && e.altKey && ['i', 'j', 'c', 'u'].includes(k))) { e.preventDefault(); e.stopPropagation(); }
  }, true);
  try {
    console.log('%c⚠ Stop!', 'color:#dc2626;font-size:34px;font-weight:800');
    console.log('%cThis is a private, protected system of Yash InfoTech Pvt. Ltd. Copying its code or data is prohibited and every access is logged.', 'font-size:14px;color:#0B1F4B');
  } catch { /* no console */ }
})();
