try {
  const sess = JSON.parse(localStorage.getItem('zera:session') || localStorage.getItem('moneta:session'));
  const uid = sess?.user?.id || sess?.userId;
  const key = uid ? `zera:data:${uid}` : 'zera:data';
  const s = JSON.parse(localStorage.getItem(key))?.settings;
  if (s?.theme) {
    document.documentElement.dataset.theme = s.theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', s.theme === 'dark' ? '#141415' : '#f7f4ee');
  }
  if (s?.privacy) document.documentElement.classList.add('privacy');
  const ap = JSON.parse(localStorage.getItem('zera:appearance'));
  if (ap?.v === 2 && ap?.vars) {
    for (const [k, v] of Object.entries(ap.vars)) {
      document.documentElement.style.setProperty(k, v);
    }
  }
  if (ap?.v === 2 && ap?.favicon) {
    document.querySelector('link[rel="icon"]')?.setAttribute('href', ap.favicon);
  }
  if (localStorage.getItem('zera:sidebar-collapsed') === '1') {
    document.documentElement.classList.add('sidebar-collapsed');
  }
} catch (e) { /* ignora */ }
