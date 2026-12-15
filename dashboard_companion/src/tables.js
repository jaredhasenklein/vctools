// Tables: let columns size to their contents.
//
// FIRST's tables use fixed layouts with preset column widths, so short values
// (dates, numbers) wrap while long ones get cramped. CSS switches tables to
// automatic layout (companion.css); this script keeps short columns on one
// line so dates and numbers don't break mid-value.
DC.feature({ name: 'tables' }, async (s) => {
  if (!s.enabled || !s.layout) return;

  const SHORT = 28; // characters; longer cells may wrap

  function tune(table) {
    const rows = [...table.rows];
    if (rows.length < 2) return;
    const cols = Math.max(...rows.map((r) => r.cells.length));
    for (let i = 0; i < cols; i++) {
      const cells = rows.map((r) => r.cells[i]).filter(Boolean);
      const longest = Math.max(0, ...cells.map((c) => c.textContent.trim().length));
      const short = longest <= SHORT;
      for (const c of cells) c.classList.toggle('dc-nowrap', short);
    }
  }

  const debounce = (fn, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(fn, ms); }; };
  const run = debounce(() => document.querySelectorAll('table').forEach(tune), 200);
  run();
  new MutationObserver(run).observe(document.body, { childList: true, subtree: true });
});
