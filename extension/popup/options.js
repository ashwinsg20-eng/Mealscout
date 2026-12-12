const $ = (id) => document.getElementById(id);
const s = await chrome.storage.sync.get(['apiBase', 'appBase']);
$('api').value = s.apiBase || 'http://localhost:5000';
$('app').value = s.appBase || 'http://localhost:5173';
$('save').addEventListener('click', async () => {
  const valid = (u) => { try { return ['http:', 'https:'].includes(new URL(u).protocol); } catch { return false; } };
  const api = $('api').value.trim().replace(/\/$/, '');
  const app = $('app').value.trim().replace(/\/$/, '');
  if (!valid(api) || !valid(app)) return ($('msg').textContent = 'Enter valid http(s) URLs.');
  if (!api.startsWith('http://localhost')) {
    const ok = await chrome.permissions.request({ origins: [new URL(api).origin + '/*'] });
    if (!ok) return ($('msg').textContent = 'Permission for that host was not granted.');
  }
  await chrome.storage.sync.set({ apiBase: api, appBase: app });
  $('msg').textContent = 'Saved.';
});
