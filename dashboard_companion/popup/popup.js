// Popup: one checkbox per setting, with its help text (from DC.SETTINGS_INFO).
(async () => {
  const s = await DC.getSettings();
  const box = document.getElementById('settings');
  box.append(DC.el('p', { class: 'warning', text: DC.SETTINGS_WARNING }));
  for (const { key, label, help } of DC.SETTINGS_INFO) {
    const input = DC.el('input', {
      type: 'checkbox', id: 'set-' + key, 'aria-describedby': 'help-' + key,
      on: { change: (e) => chrome.storage.sync.set({ [key]: e.target.checked }) }
    });
    input.checked = !!s[key];
    box.append(DC.el('div', { class: 'row' }, [
      DC.el('label', { for: 'set-' + key }, [input, ' ' + label]),
      DC.el('div', { class: 'help', id: 'help-' + key, text: help })
    ]));
  }
})();
