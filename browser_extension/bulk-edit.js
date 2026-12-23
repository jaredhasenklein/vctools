// Saves changes to many VMS roles, for the multi-event view (multi-event.js).
// This is the only extension code that changes anything in VMS. It uses the same calls as
// VMS's own pages, and never touches volunteers or assignments.
//
// VMS can answer "success" without making the change that was meant, so its answer isn't
// trusted: each event is read just before (to skip anything someone else changed) and
// again after (to see what was really saved).

(function () {
  const { fetchText, readEvent, roleKey, customRoles } = globalThis.VCT_COMMON;

  /** POST to one of VMS's page services. Resolves to its `d` value, or undefined if the call failed. */
  async function post(path, body) {
    try {
      const res = await fetch(path, {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'X-Requested-With': 'XMLHttpRequest' },
        body: JSON.stringify(body),
      });
      return res.ok ? (await res.json()).d : undefined;
    } catch {
      return undefined; // offline, or VMS sent a sign-in page
    }
  }

  /** Custom roles are saved whole, so start from what VMS has now and change only this. */
  async function saveCustomOpen(ev, role, value) {
    const now = (await customRoles(ev.id))?.find((c) => String(c.ID) === role.id);
    if (!now) return false;
    const { ID, Name, Description, TargetNumberPeople } = now;
    // IsHidden is true when volunteers can apply: see customRoles in vms-common.js.
    return await post('/VMS/Services/CustomRoleService.asmx/UpdateCustomRole', { ID, Name, Description, TargetNumberPeople, eventID: Number(ev.id), IsHidden: value }) !== undefined;
  }

  const FIELDS = {
    // The role page's "Role Target" box.
    target: {
      read: (role) => role.target,
      save: async (ev, role, value) => (await post('/VMS/Services/VolunteerService.asmx/UpdateTarget', { eventID: Number(ev.id), roleID: Number(role.id), isCustom: role.custom, target: String(value) }))?.Status === 0,
    },
    // The role page's "Allow volunteers to apply for this role" switch, or for custom roles, Manage Custom Roles.
    open: {
      read: (role) => role.open,
      save: async (ev, role, value) => (role.custom ? saveCustomOpen(ev, role, value) : await post('/VMS/Roles/RoleDetails.aspx/SetVIMSVisibility', { Value: value, EventID: Number(ev.id), RoleID: Number(role.id) }) === true),
    },
  };

  function byEvent(changes) {
    const groups = new Map();
    for (const c of changes) groups.set(c.ev.id, [...(groups.get(c.ev.id) || []), c]);
    return [...groups.values()];
  }
  const NOT_TRIED = { state: 'failed', note: 'Not tried, because an earlier change failed' };

  /**
   * Make changes one at a time: [{ ev, key, name, field: 'target' | 'open', from, to }].
   * Resolves to the same list with `state` ('saved', 'skipped', 'failed') and `note` on each.
   * Stops at the first event where something fails; the rest are marked as not tried.
   */
  async function saveChanges(changes, onProgress = () => {}) {
    const results = [];
    let done = 0;
    let failed = false;
    for (const group of byEvent(changes)) {
      if (failed) {
        results.push(...group.map((c) => ({ ...c, ...NOT_TRIED })));
        continue;
      }
      const { ev } = group[0];
      const before = await readEvent(ev.id, { fresh: true });
      const sent = [];
      for (const c of group) {
        const role = before?.roles.find((r) => roleKey(r) === c.key);
        const now = role && FIELDS[c.field].read(role);
        const skip = !before ? 'Couldn’t open this event'
          : !role ? 'The role is no longer at this event'
            : now === c.to ? 'Already set'
              : now !== c.from ? 'Changed in VMS since you loaded it' : '';
        if (skip) results.push({ ...c, state: before ? 'skipped' : 'failed', note: skip });
        else if (failed) results.push({ ...c, ...NOT_TRIED });
        else {
          sent.push(c);
          failed = !await FIELDS[c.field].save(ev, role, c.to);
        }
        onProgress(++done, changes.length);
      }
      if (!before) failed = true;
      if (!sent.length) continue;
      const after = await readEvent(ev.id, { fresh: true });
      for (const c of sent) {
        const role = after?.roles.find((r) => roleKey(r) === c.key);
        const ok = role && FIELDS[c.field].read(role) === c.to;
        results.push({ ...c, state: ok ? 'saved' : 'failed', note: ok ? '' : after ? 'VMS didn’t save it' : 'Couldn’t confirm. Check this role in VMS' });
        if (!ok) failed = true;
      }
    }
    return results;
  }

  /**
   * Clone custom roles from one event to another. Resolves to '' or why it didn't work.
   * VMS copies from whichever event page was opened last in this sign-in, whatever the request says, so the
   * source event's page has to be loaded right before. Its list of events to clone into shows whether that took.
   */
  async function clone(sourceEventId, eventId, roleIds) {
    const page = '/VMS/Events/ManageCustomRoles.aspx';
    const html = await fetchText(`${page}?ID=${encodeURIComponent(sourceEventId)}`);
    const program = html?.match(/ProgramCode:\s*"(\w+)"/)?.[1];
    const offered = program && await post(`${page}/GetEvents`, { ProgramCode: program });
    if (!Array.isArray(offered)) return 'Couldn’t open Manage Custom Roles';
    if (!offered.some((e) => String(e.ID) === eventId)) return 'VMS doesn’t offer this event to copy into';
    const answer = await post(`${page}/CloneRoles`, { Events: [eventId], Roles: roleIds });
    return answer?.Success ? '' : `VMS said: ${String(answer?.Message || 'no reason given').slice(0, 200)}`;
  }

  /**
   * Copy custom roles into other events with VMS's own Clone (Manage Custom Roles):
   * [{ ev, key, name, field: 'copy', sourceId, sourceEventId }]. Same results as saveChanges.
   * An event that already has a custom role of that name is skipped, so none are doubled.
   */
  async function copyRoles(copies, onProgress = () => {}) {
    const results = [];
    let done = 0;
    let failed = false;
    for (const group of byEvent(copies)) {
      if (failed) {
        results.push(...group.map((c) => ({ ...c, ...NOT_TRIED })));
        continue;
      }
      const { ev } = group[0];
      const before = await readEvent(ev.id, { fresh: true });
      const has = (read, c) => read.roles.some((r) => roleKey(r) === c.key);
      const sent = before ? group.filter((c) => !has(before, c)) : [];
      for (const c of group) {
        if (!sent.includes(c)) results.push({ ...c, state: before ? 'skipped' : 'failed', note: before ? 'Already at this event' : 'Couldn’t open this event' });
      }
      if (!before) failed = true;
      if (sent.length) {
        const problem = await clone(sent[0].sourceEventId, ev.id, sent.map((c) => c.sourceId));
        const after = await readEvent(ev.id, { fresh: true });
        for (const c of sent) {
          const ok = !!after && has(after, c);
          results.push({ ...c, state: ok ? 'saved' : 'failed', note: ok ? '' : after ? problem || 'VMS didn’t copy it' : 'Couldn’t confirm. Check this event in VMS' });
          if (!ok) failed = true;
        }
      }
      done += group.length;
      onProgress(done, copies.length);
    }
    return results;
  }

  globalThis.VCT_BULK = { saveChanges, copyRoles };
})();
