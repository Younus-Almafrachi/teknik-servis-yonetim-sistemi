(function () {
  let currentUser = null;
  let appSettings = {};

  function defaultPanelPath(user) {
    if (!user) return '/login';
    if (user.role === 'admin') return '/admin/overview';
    if (user.role === 'technician') return '/technician/jobs';
    return '/customer/requests';
  }

  function setUser(user) {
    currentUser = user;
  }

  function getSettings() {
    return appSettings;
  }

  function setSettings(settings) {
    appSettings = settings || {};
  }

  function navigate(path, replace = false) {
    const target = path === '/panel' ? defaultPanelPath(currentUser) : path;
    if (window.location.pathname !== target) {
      if (replace) window.history.replaceState({}, '', target);
      else window.history.pushState({}, '', target);
    }
    renderRoute();
  }

  async function renderRoute() {
    const path = window.location.pathname || '/';
    UI.closeModal();

    if (path === '/' || path === '') {
      PublicViews.renderHome(currentUser, false);
      return;
    }
    if (path === '/track') {
      PublicViews.renderHome(currentUser, true);
      return;
    }
    if (path === '/login') {
      if (currentUser) {
        navigate(defaultPanelPath(currentUser), true);
        return;
      }
      PublicViews.renderLogin(currentUser);
      return;
    }
    if (path === '/register') {
      if (currentUser) {
        navigate(defaultPanelPath(currentUser), true);
        return;
      }
      PublicViews.renderRegister(currentUser);
      return;
    }
    if (path === '/panel') {
      navigate(defaultPanelPath(currentUser), true);
      return;
    }

    if (path.startsWith('/admin')) {
      if (!currentUser) {
        navigate('/login', true);
        return;
      }
      if (currentUser.role !== 'admin') {
        UI.showToast(I18n.t('errors.FORBIDDEN'), 'error');
        navigate(defaultPanelPath(currentUser), true);
        return;
      }
      const section = path.split('/')[2] || 'overview';
      await AdminViews.render(section, currentUser);
      return;
    }

    if (path.startsWith('/technician')) {
      if (!currentUser) {
        navigate('/login', true);
        return;
      }
      if (currentUser.role !== 'technician') {
        UI.showToast(I18n.t('errors.FORBIDDEN'), 'error');
        navigate(defaultPanelPath(currentUser), true);
        return;
      }
      const section = path.split('/')[2] || 'jobs';
      await TechnicianViews.render(section, currentUser);
      return;
    }

    if (path.startsWith('/customer')) {
      if (!currentUser) {
        navigate('/login', true);
        return;
      }
      if (currentUser.role !== 'customer') {
        UI.showToast(I18n.t('errors.FORBIDDEN'), 'error');
        navigate(defaultPanelPath(currentUser), true);
        return;
      }
      const section = path.split('/')[2] || 'requests';
      await CustomerViews.render(section, currentUser);
      return;
    }

    PublicViews.renderHome(currentUser, false);
  }

  document.addEventListener('click', (e) => {
    const navEl = e.target.closest('[data-nav]');
    if (navEl) {
      e.preventDefault();
      navigate(navEl.getAttribute('data-nav'));
    }
  });

  document.addEventListener('change', async (e) => {
    const langSel = e.target.closest('[data-lang-switcher]');
    if (langSel) {
      await I18n.setLang(langSel.value);
      await renderRoute();
    }
  });

  window.addEventListener('popstate', () => {
    renderRoute();
  });

  async function init() {
    await I18n.loadLang(I18n.getLang());
    try {
      const [settingsRes, meRes] = await Promise.all([
        Api.get('/api/public/settings').catch(() => ({ settings: {} })),
        Api.get('/api/auth/me').catch(() => ({ user: null }))
      ]);
      appSettings = settingsRes.settings || {};
      if (appSettings.currency) {
        I18n.setCurrency(appSettings.currency);
      }
      currentUser = meRes.user || null;
    } catch {
      currentUser = null;
    }
    await renderRoute();
  }

  window.App = {
    setUser,
    getSettings,
    setSettings,
    navigate,
    renderRoute
  };

  init();
})();
