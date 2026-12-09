// Minimal background worker: stores settings defaults. No remote code, no tracking.
chrome.runtime.onInstalled.addListener(async () => {
  const { apiBase } = await chrome.storage.sync.get('apiBase');
  if (!apiBase) await chrome.storage.sync.set({ apiBase: 'http://localhost:5000', appBase: 'http://localhost:5173' });
});
