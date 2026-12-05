// Klik ikon extension membuka side panel. Tidak ada logika lain di sini.
chrome.sidePanel
  .setPanelBehavior({ openPanelOnActionClick: true })
  .catch((e) => console.error(e));
