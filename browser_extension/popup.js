// Toolbar menu: feature switches and daily-target colors. Saves to chrome.storage.sync;
// open VMS tabs pick up each change immediately (vms-enhance.js listens for it).

(async function () {
  const S = globalThis.VCT_SETTINGS;
  let settings = await S.load();
  const $ = (id) => document.getElementById(id);

  // ----- feature switches, grouped
  const host = $('features');
  let group;
  for (const f of S.FEATURES) {
    if (f.group !== group) {
      group = f.group;
      const fs = document.createElement('fieldset');
      const h = Object.assign(document.createElement('h2'), { textContent: group });
      fs.append(h);
      host.append(fs);
    }
    const label = Object.assign(document.createElement('label'), { className: 'row' });
    const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: settings.features[f.key] });
    box.addEventListener('change', async () => {
      settings.features[f.key] = box.checked;
      await S.save({ features: settings.features });
    });
    const text = document.createElement('span');
    text.append(f.label);
    if (f.hint) text.append(Object.assign(document.createElement('small'), { textContent: f.hint }));
    label.append(box, text);
    host.lastElementChild.append(label);
  }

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
    // Keeps pinned events; resets switches and colors.
    await S.save({ features: S.DEFAULTS.features, colorMode: S.DEFAULTS.colorMode, colors: S.DEFAULTS.colors });
    location.reload();
  });

  paintColors();
})();
