const ACCENTS = { rosepine: '#c4a7e7', catppuccin: '#cba6f7', tokyonight: '#7aa2f7' };

async function sync() {
  const { snapMode, theme } = await chrome.storage.local.get({ snapMode: false, theme: 'rosepine' });
  chrome.action.setIcon({ path: { 32: `icons/${theme}-32.png`, 128: `icons/${theme}-128.png` } });
  chrome.action.setBadgeText({ text: snapMode ? 'ON' : '' });
  chrome.action.setBadgeBackgroundColor({ color: ACCENTS[theme] });
}
chrome.storage.onChanged.addListener(c => (c.snapMode || c.theme) && sync());
chrome.runtime.onStartup.addListener(sync);
chrome.runtime.onInstalled.addListener(sync);
chrome.commands.onCommand.addListener(async cmd => {
  if (cmd !== 'toggle-snap') return;
  const { snapMode = false } = await chrome.storage.local.get('snapMode');
  chrome.storage.local.set({ snapMode: !snapMode });
});
