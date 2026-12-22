// Collects VMS express invitation links for many roles and events (used by multi-event.js).
//
// VMS shows one link per page, so 8 events by 45 roles would be 360 pages. Each link is
// .../landing-page/<event code>/<role code>, and a role's code is the same at every event,
// so one page per event and per role is enough to work out the rest. In case FIRST changes
// that, one worked-out link per event is checked against VMS; if any is wrong, every link
// is read from its own page instead.
//
// Read-only, and links are kept only while the multi-event view is open.

(function () {
  const { el, fetchText, inTurn } = globalThis.VCT_COMMON;

  const linkKey = (ev, row) => `${ev.id}|${row.key}`;

  /** The link on one role's express invitation page, or null. */
  async function readLink(ev, role) {
    const url = new URL('/VMS/ExpressInvite.aspx', location.origin);
    url.searchParams.set('EventId', ev.id);
    url.searchParams.set('RoleId', role.id);
    url.searchParams.set('IsCustom', role.custom ? 'True' : 'False');
    const html = await fetchText(url.href);
    return html?.match(/https:\/\/my\.firstinspires\.org\/[\w-]+\/landing-page\/[\w-]+\/[\w-]+/)?.[0] || null;
  }

  /** Links for the roles VMS offers one for: Map of linkKey -> URL. Any that can't be read are left out. */
  async function getLinks(events, rows, { onProgress = () => {}, stopped = () => false } = {}) {
    const pairs = events.flatMap((ev) => rows.filter((row) => row.cells[ev.id]?.express).map((row) => {
      const role = row.cells[ev.id];
      // A custom role gets a new ID at each event, so its code can't be reused at another.
      return { key: linkKey(ev, row), ev, role, roleId: role.custom ? `${ev.id}/${role.id}` : role.id };
    }));
    const links = new Map();
    let done = 0;
    let total = 0;
    const read = async (list) => {
      total += list.length;
      await inTurn(list, async (p) => {
        if (stopped()) return;
        const url = await readLink(p.ev, p.role);
        if (url) links.set(p.key, url);
        onProgress(++done, total);
      });
    };

    // Pages to read: first pairs that cover a new event and a new role together, then whatever is left uncovered.
    const seenEvents = new Set();
    const seenRoles = new Set();
    const toRead = [];
    const take = (p) => { toRead.push(p); seenEvents.add(p.ev.id); seenRoles.add(p.roleId); };
    for (const p of pairs) if (!seenEvents.has(p.ev.id) && !seenRoles.has(p.roleId)) take(p);
    for (const p of pairs) if (!seenEvents.has(p.ev.id) || !seenRoles.has(p.roleId)) take(p);
    const rest = pairs.filter((p) => !toRead.includes(p));
    const checks = events.map((ev) => rest.find((p) => p.ev === ev)).filter(Boolean);
    await read([...toRead, ...checks]);

    const eventCodes = new Map();
    const roleCodes = new Map();
    let base = '';
    for (const p of toRead) {
      const parts = links.get(p.key)?.split('/');
      if (!parts) continue;
      roleCodes.set(p.roleId, parts.pop());
      eventCodes.set(p.ev.id, parts.pop());
      base = parts.join('/');
    }
    const workOut = (p) => (eventCodes.has(p.ev.id) && roleCodes.has(p.roleId) ? `${base}/${eventCodes.get(p.ev.id)}/${roleCodes.get(p.roleId)}` : null);
    const holds = [...toRead, ...checks].every((p) => !links.has(p.key) || !workOut(p) || links.get(p.key) === workOut(p));
    if (holds) for (const p of rest) if (!links.has(p.key) && workOut(p)) links.set(p.key, workOut(p));
    await read(pairs.filter((p) => !links.has(p.key)));
    return links;
  }

  /** Roles down, events across: { text, html } for a spreadsheet. */
  function asTable(events, rows, links) {
    const cells = [['Role', ...events.map((ev) => ev.name)], ...rows.map((row) => [row.name, ...events.map((ev) => links.get(linkKey(ev, row)) || '')])];
    const table = el('table', {}, ...cells.map((r) => el('tr', {}, ...r.map((c) => el('td', { textContent: c })))));
    return { text: cells.map((r) => r.map((c) => c.replace(/\s+/g, ' ')).join('\t')).join('\n'), html: table.outerHTML };
  }

  /** Links under each event: { text, html } for an email or document. */
  function asList(events, rows, links) {
    const groups = events
      .map((ev) => ({ title: ev.start ? `${ev.name} (${ev.start})` : ev.name, items: rows.map((row) => ({ name: row.name, url: links.get(linkKey(ev, row)) })).filter((it) => it.url) }))
      .filter((g) => g.items.length);
    const box = el('div', {}, ...groups.flatMap((g) => [
      el('p', {}, el('strong', { textContent: g.title })),
      el('ul', {}, ...g.items.map((it) => el('li', {}, el('a', { href: it.url, textContent: it.name })))),
    ]));
    return { text: groups.map((g) => [g.title, ...g.items.map((it) => `${it.name}: ${it.url}`)].join('\n')).join('\n\n'), html: box.innerHTML };
  }

  /** Copy { text, html? }. Resolves to whether it worked. */
  async function copy({ text, html }) {
    try {
      if (html && navigator.clipboard.write && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/plain': new Blob([text], { type: 'text/plain' }),
          'text/html': new Blob([html], { type: 'text/html' }),
        })]);
      } else await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return false;
    }
  }

  globalThis.VCT_EXPRESS = { linkKey, getLinks, asTable, asList, copy };
})();
