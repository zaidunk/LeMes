// Content script BACA-SAJA.
// Satu-satunya jalur permintaan ke LMS: HTTP GET ke daftar halaman yang diizinkan di bawah.
// Tidak ada POST, tidak ada halaman penilaian, dan URL ber-sesskey ditolak.
(() => {
  if (window.__lmsAsprakLoaded) return;
  window.__lmsAsprakLoaded = true;

  const ALLOWED = [
    { re: /^\/course\/view\.php$/ },
    { re: /^\/mod\/quiz\/report\.php$/, mode: /^(overview|responses)$/ },
    { re: /^\/mod\/quiz\/review\.php$/ },
    { re: /^\/mod\/assign\/view\.php$/, action: /^grading$/ },
  ];

  function check(path) {
    let u;
    try {
      u = new URL(path, location.origin);
    } catch {
      return null;
    }
    if (u.origin !== location.origin) return null;
    if (u.searchParams.has('sesskey')) return null;
    const rule = ALLOWED.find((a) => a.re.test(u.pathname));
    if (!rule) return null;
    if (rule.mode && !rule.mode.test(u.searchParams.get('mode') || '')) return null;
    if (rule.action && !rule.action.test(u.searchParams.get('action') || '')) return null;
    return u;
  }

  function courseContext() {
    const m = document.body.className.match(/(?:^|\s)course-(\d+)(?:\s|$)/);
    let courseId = m ? m[1] : null;
    if (!courseId && location.pathname === '/course/view.php') {
      courseId = new URLSearchParams(location.search).get('id');
    }
    return { courseId, path: location.pathname };
  }

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg && msg.type === 'ctx') {
      sendResponse(courseContext());
      return false;
    }
    if (msg && msg.type === 'fetch') {
      const u = check(msg.path);
      if (!u) {
        sendResponse({ ok: false, status: 0, error: 'URL tidak diizinkan (mode baca-saja)' });
        return false;
      }
      fetch(u.href, { method: 'GET', credentials: 'same-origin', redirect: 'follow' })
        .then(async (r) => {
          const text = await r.text();
          sendResponse({ ok: r.ok, status: r.status, finalPath: new URL(r.url).pathname, text });
        })
        .catch((e) => sendResponse({ ok: false, status: 0, error: String(e) }));
      return true;
    }
    return false;
  });
})();
