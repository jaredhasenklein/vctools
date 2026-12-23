// Toolbar menu: feature switches and daily-target colors. Saves to chrome.storage.sync;
// open VMS tabs pick up each change immediately (vms-enhance.js listens for it).

(async function () {
  const S = globalThis.VCT_SETTINGS;
  let settings = await S.load();
  const $ = (id) => document.getElementById(id);
  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    n.append(...kids);
    return n;
  };

  // ----- feature switches: one per category, individual ones under "Advanced toggles"
  const host = $('features');
  const categories = el('div', { className: 'categories' });
  const advanced = el('details', { className: 'advanced' }, el('summary', { textContent: 'Advanced toggles' }));
  const groupBoxes = {};
  const featureBoxes = {};

  for (const group of S.GROUPS) {
    const keys = S.FEATURES.filter((f) => f.group === group).map((f) => f.key);
    const box = el('input', { type: 'checkbox', className: 'switch' });
    box.addEventListener('change', async () => {
      for (const k of keys) settings.features[k] = box.checked;
      paintSwitches();
      await S.save({ features: settings.features });
    });
    groupBoxes[group] = { box, keys };
    categories.append(el('label', { className: 'category' }, el('span', { textContent: group }), box));

    const fs = el('fieldset', {}, el('h2', { textContent: group }));
    for (const f of S.FEATURES.filter((x) => x.group === group)) {
      const fb = el('input', { type: 'checkbox' });
      fb.addEventListener('change', async () => {
        settings.features[f.key] = fb.checked;
        paintSwitches();
        await S.save({ features: settings.features });
      });
      featureBoxes[f.key] = fb;
      const text = el('span', {}, f.label);
      if (f.hint) text.append(el('small', { textContent: f.hint }));
      fs.append(el('label', { className: 'row' }, fb, text));
    }
    advanced.append(fs);
  }
  host.append(categories, advanced);

  function paintSwitches() {
    for (const [k, fb] of Object.entries(featureBoxes)) fb.checked = settings.features[k];
    for (const { box, keys } of Object.values(groupBoxes)) {
      const on = keys.filter((k) => settings.features[k]).length;
      box.checked = on === keys.length;
      box.indeterminate = on > 0 && on < keys.length; // some, not all
    }
  }
  paintSwitches();

  // ----- colors
  const modes = [...document.querySelectorAll('input[name="colorMode"]')];
  function paintColors() {
    for (const r of modes) r.checked = r.value === settings.colorMode;
    $('swatches').hidden = settings.colorMode !== 'custom';
    for (const k of ['met', 'notMet']) {
      const v = settings.colors[k];
      $(`${k}-color`).value = v.toLowerCase();
      const hex = $(`${k}-hex`);
      if (document.activeElement !== hex) hex.value = v.toUpperCase();
      hex.removeAttribute('aria-invalid');
      const p = $(`preview-${k}`);
      p.style.background = v;
      p.style.color = S.textOn(v);
    }
  }
  const saveColors = () => S.save({ colors: settings.colors });

  for (const r of modes) {
    r.addEventListener('change', async () => {
      settings.colorMode = r.value;
      paintColors();
      await S.save({ colorMode: settings.colorMode });
    });
  }
  for (const k of ['met', 'notMet']) {
    $(`${k}-color`).addEventListener('input', (e) => {
      settings.colors[k] = e.target.value;
      paintColors();
    });
    $(`${k}-color`).addEventListener('change', saveColors);
    $(`${k}-hex`).addEventListener('input', (e) => {
      let v = e.target.value.trim();
      if (v && !v.startsWith('#')) v = `#${v}`;
      if (!S.HEX.test(v)) { e.target.setAttribute('aria-invalid', 'true'); return; }
      settings.colors[k] = v;
      paintColors();
      saveColors();
    });
    $(`${k}-hex`).addEventListener('blur', paintColors);
  }
  $('reset-colors').addEventListener('click', async () => {
    settings.colors = { ...S.DEFAULT_COLORS };
    paintColors();
    await saveColors();
  });
  $('reset-all').addEventListener('click', async () => {
    // Keeps pinned events, event groups, and favorite roles; resets switches, colors, and the resources card.
    await S.save({ features: S.DEFAULTS.features, colorMode: S.DEFAULTS.colorMode, colors: S.DEFAULTS.colors, resourcesDismissed: false });
    location.reload();
  });

  paintColors();
})();
