(function () {
  const { escapeHtml, renderBadge, renderStepper, renderTimeline, renderChecklist, renderItemsTable, showToast } = UI;

  let lastTrackCode = '';
  let lastTrackData = null;

  function renderPublicHeader(activeRoute, user) {
    const navButtons = user
      ? `
        <button type="button" class="nav-link-btn ${activeRoute === '/' ? 'active' : ''}" data-nav="/">${escapeHtml(I18n.t('nav.home'))}</button>
        <button type="button" class="nav-link-btn ${activeRoute === '/track' ? 'active' : ''}" data-nav="/track">${escapeHtml(I18n.t('nav.track'))}</button>
        <button type="button" class="btn btn-accent btn-sm" data-nav="/panel">${escapeHtml(I18n.t('nav.panel'))}</button>
      `
      : `
        <button type="button" class="nav-link-btn ${activeRoute === '/' ? 'active' : ''}" data-nav="/">${escapeHtml(I18n.t('nav.home'))}</button>
        <button type="button" class="nav-link-btn ${activeRoute === '/track' ? 'active' : ''}" data-nav="/track">${escapeHtml(I18n.t('nav.track'))}</button>
        <button type="button" class="nav-link-btn ${activeRoute === '/login' ? 'active' : ''}" data-nav="/login">${escapeHtml(I18n.t('nav.login'))}</button>
        <button type="button" class="btn btn-accent btn-sm" data-nav="/register">${escapeHtml(I18n.t('nav.register'))}</button>
      `;

    return `
      <header class="public-header">
        <div class="public-header-inner">
          <div class="brand-mark" data-nav="/">
            <span class="brand-icon">F</span>
            <span>${escapeHtml(I18n.t('app.brand'))}</span>
          </div>
          <div class="public-nav">
            ${navButtons}
            ${I18n.renderLanguageSelector()}
          </div>
        </div>
      </header>
    `;
  }

  function renderTrackingResultCard(data) {
    if (!data) return '';
    const { tracking, history, items } = data;
    return `
      <div class="card">
        <div class="card-header">
          <h3 class="card-title">${escapeHtml(I18n.t('public.trackResultTitle'))}: ${escapeHtml(tracking.tracking_number)}</h3>
          <div>${renderBadge('statuses', tracking.service_status)}</div>
        </div>

        <h4 style="margin:0 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('public.progressTitle'))}</h4>
        ${renderStepper(tracking.service_status, tracking.approval_status)}

        <div class="detail-grid">
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.device'))}</div>
            <div class="detail-value">${escapeHtml(`${tracking.brand} ${tracking.model} (${I18n.t(`deviceTypes.${tracking.device_type}`)})`)}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.approvalStatus'))}</div>
            <div class="detail-value">${renderBadge('approvals', tracking.approval_status)}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.assignedTechnician'))}</div>
            <div class="detail-value">${escapeHtml(tracking.technician_name || I18n.t('public.notAssigned'))}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.estimatedFee'))}</div>
            <div class="detail-value">${escapeHtml(I18n.formatCurrency(tracking.estimated_fee))}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.finalFee'))}</div>
            <div class="detail-value">${escapeHtml(tracking.final_fee > 0 ? I18n.formatCurrency(tracking.final_fee) : '—')}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.paymentStatus'))}</div>
            <div class="detail-value">${renderBadge('paymentStatuses', tracking.payment_status)} (${escapeHtml(I18n.formatCurrency(tracking.paid_amount || 0))})</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.remainingBalance'))}</div>
            <div class="detail-value">${escapeHtml(I18n.formatCurrency(tracking.remaining_amount ?? 0))}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('checklist.estimatedDelivery'))}</div>
            <div class="detail-value">${escapeHtml(tracking.estimated_delivery || '—')}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('checklist.warrantyMonths'))}</div>
            <div class="detail-value">${escapeHtml(I18n.t('checklist.warrantyValue', { months: tracking.warranty_months ?? 3 }))}</div>
          </div>
        </div>

        ${tracking.approval_status === 'rejected' && tracking.rejection_reason ? `
          <div class="alert alert-error">
            <strong>${escapeHtml(I18n.t('public.rejectionReason'))}:</strong> ${escapeHtml(tracking.rejection_reason)}
          </div>
        ` : ''}

        ${items && items.length ? `
          <h4 style="margin:14px 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('items.title'))}</h4>
          ${renderItemsTable(items, false)}
        ` : ''}

        <h4 style="margin:14px 0 6px;color:var(--navy-900);">${escapeHtml(I18n.t('checklist.title'))}</h4>
        ${renderChecklist(tracking.checklist)}

        <h4 style="margin:14px 0 10px;color:var(--navy-900);">${escapeHtml(I18n.t('public.historyTitle'))}</h4>
        ${renderTimeline(history)}
      </div>
    `;
  }

  function renderTrackSearchBox() {
    return `
      <div class="track-box-card">
        <h2>${escapeHtml(I18n.t('public.trackCardTitle'))}</h2>
        <form data-track-form class="track-form-row">
          <input
            type="text"
            class="form-control"
            name="tracking_number"
            value="${escapeHtml(lastTrackCode)}"
            placeholder="${escapeHtml(I18n.t('public.trackPlaceholder'))}"
            required
          />
          <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('public.trackButton'))}</button>
        </form>
        <div class="hint-text">${escapeHtml(I18n.t('public.sampleCodeHint'))}</div>
        <div class="sample-chips">
          <button type="button" class="chip-btn" data-sample-code="FXP-2026-1001">FXP-2026-1001</button>
          <button type="button" class="chip-btn" data-sample-code="FXP-2026-1002">FXP-2026-1002</button>
          <button type="button" class="chip-btn" data-sample-code="FXP-2026-1003">FXP-2026-1003</button>
        </div>
        <div data-track-error></div>
      </div>
    `;
  }

  function bindTrackForm(container, onResult) {
    const form = container.querySelector('[data-track-form]');
    if (!form) return;

    const runLookup = async (code) => {
      lastTrackCode = code;
      const errBox = container.querySelector('[data-track-error]');
      if (errBox) errBox.innerHTML = '';
      try {
        const data = await Api.get(`/api/public/track/${encodeURIComponent(code)}`);
        lastTrackData = data;
        if (typeof onResult === 'function') onResult(data);
      } catch (err) {
        lastTrackData = null;
        if (typeof onResult === 'function') onResult(null);
        if (errBox) {
          errBox.innerHTML = `<div class="alert alert-error" style="margin-top:12px;margin-bottom:0;">${escapeHtml(err.message)}</div>`;
        }
      }
    };

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runLookup(form.tracking_number.value.trim().toUpperCase());
    });

    container.querySelectorAll('[data-sample-code]').forEach((chip) => {
      chip.addEventListener('click', () => {
        const code = chip.getAttribute('data-sample-code');
        form.tracking_number.value = code;
        runLookup(code);
      });
    });

    const urlCode = new URLSearchParams(window.location.search).get('code');
    if (urlCode && urlCode.trim().toUpperCase() !== lastTrackCode) {
      const normalized = urlCode.trim().toUpperCase();
      form.tracking_number.value = normalized;
      runLookup(normalized);
    }
  }

  function renderHome(user, showOnlyTrack = false) {
    const root = document.getElementById('app');
    const ctaTarget = user
      ? (user.role === 'customer' ? '/customer/new-request' : '/panel')
      : '/register';

    const heroSection = showOnlyTrack
      ? `<div style="margin-bottom:20px;">${renderTrackSearchBox()}</div>`
      : `
        <div class="hero-grid">
          <div class="hero-card">
            <h1>${escapeHtml(I18n.t('public.heroTitle'))}</h1>
            <p>${escapeHtml(I18n.t('public.heroSubtitle'))}</p>
            <div class="hero-actions">
              <button type="button" class="btn btn-accent" data-nav="${ctaTarget}">${escapeHtml(I18n.t('public.createRequestCta'))}</button>
              <button type="button" class="btn btn-outline" data-nav="${user ? '/panel' : '/login'}">${escapeHtml(user ? I18n.t('nav.panel') : I18n.t('public.loginCta'))}</button>
            </div>
          </div>
          ${renderTrackSearchBox()}
        </div>

        <div class="features-grid">
          <div class="feature-card">
            <h3>${escapeHtml(I18n.t('public.feature1Title'))}</h3>
            <p>${escapeHtml(I18n.t('public.feature1Desc'))}</p>
          </div>
          <div class="feature-card">
            <h3>${escapeHtml(I18n.t('public.feature2Title'))}</h3>
            <p>${escapeHtml(I18n.t('public.feature2Desc'))}</p>
          </div>
          <div class="feature-card">
            <h3>${escapeHtml(I18n.t('public.feature3Title'))}</h3>
            <p>${escapeHtml(I18n.t('public.feature3Desc'))}</p>
          </div>
        </div>
      `;

    const settings = window.App.getSettings ? window.App.getSettings() : {};
    const contactBanner = settings.company_name ? `
      <div class="contact-banner" style="margin-top:20px;">
        <h3 style="margin:0;color:var(--navy-900);font-size:16px;">${escapeHtml(I18n.t('public.contactTitle'))}</h3>
        <div class="contact-banner-grid">
          <div><div class="detail-label">${escapeHtml(I18n.t('admin.settings.companyName'))}</div><div class="detail-value">${escapeHtml(settings.company_name)}</div></div>
          <div><div class="detail-label">${escapeHtml(I18n.t('admin.settings.supportPhone'))}</div><div class="detail-value">${escapeHtml(settings.support_phone || '—')}</div></div>
          <div><div class="detail-label">${escapeHtml(I18n.t('admin.settings.supportEmail'))}</div><div class="detail-value">${escapeHtml(settings.support_email || '—')}</div></div>
          <div><div class="detail-label">${escapeHtml(I18n.t('public.workingHoursLabel'))}</div><div class="detail-value">${escapeHtml(settings.working_hours || '—')}</div></div>
          <div><div class="detail-label">${escapeHtml(I18n.t('admin.settings.address'))}</div><div class="detail-value">${escapeHtml(settings.address || '—')}</div></div>
        </div>
      </div>
    ` : '';

    root.innerHTML = `
      ${renderPublicHeader(showOnlyTrack ? '/track' : '/', user)}
      <div class="public-container">
        ${heroSection}
        <div id="track-result-slot">${renderTrackingResultCard(lastTrackData)}</div>
        ${contactBanner}
      </div>
    `;

    bindTrackForm(root, (data) => {
      const slot = document.getElementById('track-result-slot');
      if (slot) slot.innerHTML = renderTrackingResultCard(data);
    });
  }

  function renderLogin(user) {
    const root = document.getElementById('app');
    root.innerHTML = `
      ${renderPublicHeader('/login', user)}
      <div class="auth-wrapper">
        <div class="auth-card">
          <h1>${escapeHtml(I18n.t('auth.loginTitle'))}</h1>
          <p class="auth-subtitle">${escapeHtml(I18n.t('auth.loginSubtitle'))}</p>
          <div id="auth-error"></div>
          <form data-login-form>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('auth.email'))}</label>
              <input type="email" name="email" class="form-control" required />
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('auth.password'))}</label>
              <input type="password" name="password" class="form-control" required />
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">${escapeHtml(I18n.t('nav.login'))}</button>
          </form>

          <p style="margin-top:16px;text-align:center;">
            ${escapeHtml(I18n.t('auth.noAccount'))}
            <a href="/register" data-nav="/register">${escapeHtml(I18n.t('nav.register'))}</a>
          </p>

          <div class="demo-box">
            <div class="demo-box-title">${escapeHtml(I18n.t('auth.demoTitle'))}</div>
            <div class="hint-text" style="margin-top:0;">${escapeHtml(I18n.t('auth.demoHint'))}</div>
            <div class="demo-btn-row">
              <button type="button" class="btn btn-outline btn-sm" data-fill="admin">${escapeHtml(I18n.t('auth.fillAdmin'))}</button>
              <button type="button" class="btn btn-outline btn-sm" data-fill="tech">${escapeHtml(I18n.t('auth.fillTech'))}</button>
              <button type="button" class="btn btn-outline btn-sm" data-fill="customer">${escapeHtml(I18n.t('auth.fillCustomer'))}</button>
            </div>
          </div>
        </div>
      </div>
    `;

    const form = root.querySelector('[data-login-form]');
    const demoAccounts = {
      admin: ['admin@fixpro.local', 'Admin123!'],
      tech: ['ahmet@fixpro.local', 'Tech123!'],
      customer: ['ali@example.com', 'Cust123!']
    };

    root.querySelectorAll('[data-fill]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const creds = demoAccounts[btn.getAttribute('data-fill')];
        if (creds) {
          form.email.value = creds[0];
          form.password.value = creds[1];
        }
      });
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('auth-error');
      errBox.innerHTML = '';
      try {
        const res = await Api.post('/api/auth/login', {
          email: form.email.value.trim(),
          password: form.password.value
        });
        window.App.setUser(res.user);
        window.App.navigate('/panel');
      } catch (err) {
        errBox.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      }
    });
  }

  function renderRegister(user) {
    const root = document.getElementById('app');
    root.innerHTML = `
      ${renderPublicHeader('/register', user)}
      <div class="auth-wrapper" style="max-width:560px;">
        <div class="auth-card">
          <h1>${escapeHtml(I18n.t('auth.registerTitle'))}</h1>
          <p class="auth-subtitle">${escapeHtml(I18n.t('auth.registerSubtitle'))}</p>
          <div id="register-error"></div>
          <form data-register-form>
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('auth.fullName'))}</label>
                <input type="text" name="full_name" class="form-control" required minlength="2" />
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('auth.phone'))}</label>
                <input type="text" name="phone" class="form-control" required minlength="6" />
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('auth.email'))}</label>
                <input type="email" name="email" class="form-control" required />
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('auth.password'))}</label>
                <input type="password" name="password" class="form-control" required minlength="6" />
              </div>
              <div class="form-group full">
                <label class="form-label">${escapeHtml(I18n.t('auth.companyName'))}</label>
                <input type="text" name="company_name" class="form-control" />
              </div>
              <div class="form-group full">
                <label class="form-label">${escapeHtml(I18n.t('auth.address'))}</label>
                <textarea name="address" class="form-control" rows="2"></textarea>
              </div>
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%;">${escapeHtml(I18n.t('nav.register'))}</button>
          </form>
          <p style="margin-top:16px;text-align:center;">
            ${escapeHtml(I18n.t('auth.hasAccount'))}
            <a href="/login" data-nav="/login">${escapeHtml(I18n.t('nav.login'))}</a>
          </p>
        </div>
      </div>
    `;

    const form = root.querySelector('[data-register-form]');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('register-error');
      errBox.innerHTML = '';
      try {
        const res = await Api.post('/api/auth/register', {
          full_name: form.full_name.value.trim(),
          phone: form.phone.value.trim(),
          email: form.email.value.trim(),
          password: form.password.value,
          company_name: form.company_name.value.trim(),
          address: form.address.value.trim(),
          preferred_lang: I18n.getLang()
        });
        window.App.setUser(res.user);
        showToast(I18n.t('app.createdSuccess'), 'success');
        window.App.navigate('/panel');
      } catch (err) {
        errBox.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      }
    });
  }

  window.PublicViews = {
    renderHome,
    renderLogin,
    renderRegister,
    renderTrackSearchBox,
    renderTrackingResultCard,
    bindTrackForm
  };
})();
