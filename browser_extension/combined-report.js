// Combines one VMS report from several events into one set of rows (used by multi-event.js).
//
// Reports hold volunteers' personal data. The rows are only ever returned to the caller:
// nothing here stores them, logs them, or sends them anywhere. Each export is the same
// request VMS's own Export button makes.

(function () {
  const { parseCsv, rowsToCopy } = globalThis.VCT_COMMON;
  const tidy = (s) => (s || '').replace(/\s+/g, ' ').trim();

  /** One event's report as CSV text, or null. */
  async function exportOne(eventId, reportId) {
    const url = `/VMS/Reports/ReportViewer.aspx?EventID=${encodeURIComponent(eventId)}&ReportID=${encodeURIComponent(reportId)}&Auto=1`;
    try {
      const page = await fetch(url, { credentials: 'include' });
      const form = page.ok && new DOMParser().parseFromString(await page.text(), 'text/html').getElementById('Form1');
      if (!form) return null;
      const body = new FormData(form);
      body.append('ctl00$MainContent$btnExport', 'Export');
      const res = await fetch(url, { method: 'POST', body, credentials: 'include' });
      // Anything but a CSV is a VMS page, such as an error or a sign-in.
      if (!res.ok || !/csv/i.test(res.headers.get('content-type') || '')) return null;
      return new TextDecoder('utf-8').decode(await res.arrayBuffer());
    } catch {
      return null;
    }
  }

  /** CSV text -> { preamble, event, header, rows }, or null if it doesn't look like a VMS report. */
  function readExport(csv) {
    const all = parseCsv(csv.replace(/^\uFEFF/, ''));
    const line = (r) => r.join(',').trim();
    const event = all.find((r) => /^Event:/i.test(r[0]));
    // The column headers follow the personal data warning; without one, they're the first wide row.
    const warningEnd = all.findLastIndex((r, i) => i < 40 && /^(WARNING|\d\.\))/i.test(r[0]));
    const head = all.findIndex((r, i) => i > Math.max(warningEnd, 0) && r.filter((c) => c.trim()).length >= 3);
    if (!event || head < 0) return null;
    return {
      preamble: all.slice(0, head).map(line),
      event: tidy(line(event).replace(/^Event:/i, '')),
      header: all[head].map(tidy),
      rows: all.slice(head + 1).filter((r) => r.some((c) => c.trim())),
    };
  }

  /**
   * The report from each event, one at a time, because VMS may keep the current report in the user's
   * session. Each file must name the event that was asked for, so rows never land under the wrong one.
   * Resolves to { rows, count, events: [{ ev, count, error }] }; rows start with VMS's own preamble.
   */
  async function getCombined(events, reportId, { onProgress = () => {}, stopped = () => false } = {}) {
    const results = [];
    const files = [];
    for (const ev of events) {
      if (stopped()) return { rows: [], count: 0, events: [] };
      const csv = await exportOne(ev.id, reportId);
      const file = csv && readExport(csv);
      const error = !csv ? 'Couldn’t get this event’s report'
        : !file ? 'VMS sent a report in an unexpected format'
          : file.event !== tidy(ev.title) ? 'Left out: VMS sent a different event’s report' : '';
      if (!error) files.push(file);
      results.push({ ev, count: error ? 0 : file.rows.length, error });
      onProgress(results.length);
    }
    if (!files.length) return { rows: [], count: 0, events: results };

    // Match columns by name, since FIRST can add or move them.
    const columns = [...new Set(files.flatMap((f) => f.header))];
    const data = files.flatMap((f) => {
      const at = columns.map((c) => f.header.indexOf(c));
      return f.rows.map((r) => [f.event, ...at.map((i) => (i >= 0 ? r[i] ?? '' : ''))]);
    });
    return { rows: [...preamble(files), ['Event', ...columns], ...data], count: data.length, events: results };
  }

  /** VMS's preamble with the one-event lines replaced, keeping its personal data warning. */
  function preamble(files) {
    const lines = files[0].preamble;
    const pick = (label) => lines.find((l) => l.toLowerCase().startsWith(label)) || '';
    const program = (f) => f.event.match(/- (FRC|FTC|FLL)$/i)?.[1] || '';
    const programs = [...new Set(files.map(program))];
    const warning = lines.findIndex((l) => /^WARNING/i.test(l));
    return [
      pick('report:'), pick('date:'), '',
      `Event: ${files.length} event${files.length === 1 ? '' : 's'} combined${programs.length === 1 && programs[0] ? ` - ${programs[0]}` : ''}`,
      pick('season:'), '',
      ...(warning >= 0 ? lines.slice(warning) : ['']),
    ].map((l) => [l]);
  }

  /** CSV text, marked as UTF-8 so Excel shows accented names correctly. */
  function toCsv(rows) {
    const cell = (c) => (/[",\r\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
    return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
  }

  globalThis.VCT_REPORTS = { getCombined, readExport, toCsv, toCopy: rowsToCopy };
})();
