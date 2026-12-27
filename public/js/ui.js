(function () {
  const SERVICE_STEPS = ['waiting', 'inspecting', 'waiting_parts', 'repairing', 'completed', 'delivered'];
  const DEVICE_TYPES = ['laptop', 'desktop', 'smartphone', 'tablet', 'monitor', 'printer', 'console', 'other'];
  const PRIORITIES = ['low', 'normal', 'high', 'urgent'];
  const PAYMENT_STATUSES = ['unpaid', 'partial', 'paid'];
  const PAYMENT_METHODS = ['cash', 'card', 'bank_transfer', 'online'];
  const CHECKLIST_KEYS = ['screen_display', 'battery_power', 'ports_connectivity', 'thermal_stress', 'cleaning_assembly'];

  function escapeHtml(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function showToast(message, type = 'info') {
    const root = document.getElementById('toast-root');
    if (!root) return;
    const el = document.createElement('div');
    el.className = `toast ${type}`;
    el.textContent = message;
    root.appendChild(el);
    setTimeout(() => {
      el.remove();
    }, 3500);
  }

  function closeModal() {
    const root = document.getElementById('modal-root');
    if (root) root.innerHTML = '';
  }

  function openModal(title, bodyHtml, onMount) {
    const root = document.getElementById('modal-root');
    if (!root) return;
    root.innerHTML = `
      <div class="modal-overlay" data-modal-backdrop>
        <div class="modal-box" role="dialog" aria-modal="true">
          <div class="modal-header">
            <h3 class="modal-title">${escapeHtml(title)}</h3>
            <button type="button" class="modal-close" data-modal-close>&times;</button>
          </div>
          <div class="modal-body">${bodyHtml}</div>
        </div>
      </div>
    `;
    root.querySelector('[data-modal-close]').addEventListener('click', closeModal);
    root.querySelector('[data-modal-backdrop]').addEventListener('click', (e) => {
      if (e.target.hasAttribute('data-modal-backdrop')) closeModal();
    });
    if (typeof onMount === 'function') {
      onMount(root.querySelector('.modal-body'));
    }
  }

  function renderBadge(group, key) {
    if (!key) return '—';
    const label = I18n.t(`${group}.${key}`);
    return `<span class="badge badge-${escapeHtml(key)}">${escapeHtml(label)}</span>`;
  }

  function renderStepper(currentStatus, approvalStatus) {
    if (approvalStatus === 'rejected') {
      return `<div class="alert alert-error">${escapeHtml(I18n.t('public.rejectedNotice'))}</div>`;
    }
    const idx = SERVICE_STEPS.indexOf(currentStatus);
    return `
      <div class="stepper">
        ${SERVICE_STEPS.map((step, i) => {
          let cls = '';
          if (i < idx) cls = 'done';
          else if (i === idx) cls = 'current';
          return `
            <div class="step-item ${cls}">
              <div class="step-num">${i + 1}</div>
              <div>${escapeHtml(I18n.t(`statuses.${step}`))}</div>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderTimeline(history) {
    if (!history || !history.length) {
      return `<p class="hint-text">${escapeHtml(I18n.t('app.noData'))}</p>`;
    }
    return `
      <div class="timeline">
        ${history.map((item) => `
          <div class="timeline-item">
            <div>
              ${renderBadge('statuses', item.new_status)}
              <span class="timeline-meta"> · ${escapeHtml(I18n.formatDate(item.created_at))}${item.changed_by_name ? ` · ${escapeHtml(item.changed_by_name)}` : ''}</span>
            </div>
            ${item.note ? `<div class="timeline-note">${escapeHtml(item.note)}</div>` : ''}
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderPhotoGallery(photos) {
    if (!photos || !photos.length) {
      return `<p class="hint-text">${escapeHtml(I18n.t('technician.noPhotos'))}</p>`;
    }
    return `
      <div class="photo-grid">
        ${photos.map((file) => `
          <img
            src="/api/attachments/${encodeURIComponent(file)}"
            alt="Photo"
            class="photo-thumb"
            data-preview-img="/api/attachments/${encodeURIComponent(file)}"
          />
        `).join('')}
      </div>
    `;
  }

  function bindPhotoPreviews(container) {
    container.querySelectorAll('[data-preview-img]').forEach((img) => {
      img.addEventListener('click', () => {
        const src = img.getAttribute('data-preview-img');
        openModal(I18n.t('technician.uploadedPhotos'), `
          <div style="text-align:center;">
            <img src="${escapeHtml(src)}" style="max-width:100%;max-height:70vh;border-radius:6px;" />
          </div>
        `);
      });
    });
  }

  const ICON_PATHS = {
    overview: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    requests: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="M9 12h6M9 16h4"/>',
    'new-request': '<circle cx="12" cy="12" r="9"/><path d="M12 8v8M8 12h8"/>',
    customers: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
    technicians: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    assignments: '<path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="8.5" cy="7" r="4"/><polyline points="17 11 19 13 23 9"/>',
    devices: '<rect x="2" y="3" width="20" height="14" rx="2"/><line x1="8" y1="21" x2="16" y2="21"/><line x1="12" y1="17" x2="12" y2="21"/>',
    inventory: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/>',
    payments: '<rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/>',
    reports: '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    jobs: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m9 14 2 2 4-4"/>',
    completed: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/>',
    track: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    profile: '<path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/>'
  };

  function getMenuIcon(id) {
    const inner = ICON_PATHS[id] || ICON_PATHS.requests;
    return `<svg class="sidebar-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
  }

  function debounce(fn, delay = 250) {
    let timer;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), delay);
    };
  }

  function formatPaymentMethodLabel(p) {
    const base = I18n.t(`paymentMethods.${p.payment_method}`);
    if (p.card_last4) {
      return `${base} (${escapeHtml(p.card_brand || 'Card')} •••• ${escapeHtml(p.card_last4)})`;
    }
    return escapeHtml(base);
  }

  function openPrintableSlip(req) {
    const effectiveFee = req.effective_fee ?? (req.final_fee > 0 ? req.final_fee : req.estimated_fee);
    const remaining = req.remaining_amount ?? Math.max(0, effectiveFee - (req.paid_amount || 0));
    const win = window.open('', '_blank', 'width=820,height=720');
    if (!win) return;
    win.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>${escapeHtml(req.tracking_number)} - ${escapeHtml(I18n.t('app.brand'))}</title>
        <style>
          body { font-family: Arial, sans-serif; color: #0f172a; margin: 28px; font-size: 13.5px; }
          .head { display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #0f2342; padding-bottom: 12px; margin-bottom: 18px; }
          .brand { font-size: 22px; font-weight: 800; color: #0f2342; }
          .sub { color: #52627a; font-size: 12px; }
          .slip-title { font-size: 15px; font-weight: 700; text-align: center; background: #f4f6fa; padding: 8px; border: 1px solid #cbd5e1; margin-bottom: 16px; }
          .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; margin-bottom: 16px; }
          .box { border: 1px solid #cbd5e1; border-radius: 4px; padding: 10px 12px; }
          .lbl { font-size: 11px; color: #64748b; text-transform: uppercase; font-weight: 700; margin-bottom: 3px; }
          .val { font-weight: 600; }
          .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 28px; margin-top: 40px; }
          .sig-line { border-top: 1px solid #334155; padding-top: 6px; text-align: center; font-size: 12px; color: #475569; }
          @media print { .no-print { display: none; } }
        </style>
      </head>
      <body>
        <div class="head">
          <div>
            <div class="brand">${escapeHtml(I18n.t('app.brand'))}</div>
            <div class="sub">${escapeHtml(I18n.t('app.tagline'))}</div>
          </div>
          <div style="display:flex;align-items:center;gap:14px;">
            <div style="text-align:right;">
              <div><strong>${escapeHtml(I18n.t('public.trackingNumber'))}:</strong> ${escapeHtml(req.tracking_number)}</div>
              <div class="sub">${escapeHtml(I18n.formatDate(req.created_at))}</div>
            </div>
            <img src="/api/public/qr/${encodeURIComponent(req.tracking_number)}" alt="QR" style="width:74px;height:74px;border:1px solid #cbd5e1;padding:3px;border-radius:4px;" />
          </div>
        </div>
        <div class="slip-title">${escapeHtml(I18n.t('slip.title'))}</div>
        <div class="grid">
          <div class="box">
            <div class="lbl">${escapeHtml(I18n.t('admin.customer'))}</div>
            <div class="val">${escapeHtml(req.customer_name || '')}</div>
            <div>${escapeHtml(req.customer_phone || '')}</div>
            <div>${escapeHtml(req.customer_email || '')}</div>
          </div>
          <div class="box">
            <div class="lbl">${escapeHtml(I18n.t('public.device'))}</div>
            <div class="val">${escapeHtml(`${req.brand} ${req.model}`)}</div>
            <div>${escapeHtml(I18n.t(`deviceTypes.${req.device_type}`))}</div>
            <div>${escapeHtml(I18n.t('admin.serialNumber'))}: ${escapeHtml(req.serial_number || '—')}</div>
          </div>
        </div>
        <div class="box" style="margin-bottom:14px;">
          <div class="lbl">${escapeHtml(I18n.t('technician.issueDescription'))}</div>
          <div>${escapeHtml(req.issue_description)}</div>
        </div>
        <div class="grid" style="grid-template-columns: repeat(4, 1fr);">
          <div class="box"><div class="lbl">${escapeHtml(I18n.t('admin.status'))}</div><div class="val">${escapeHtml(I18n.t(`statuses.${req.service_status}`))}</div></div>
          <div class="box"><div class="lbl">${escapeHtml(I18n.t('payment.totalFee'))}</div><div class="val">${escapeHtml(I18n.formatCurrency(effectiveFee))}</div></div>
          <div class="box"><div class="lbl">${escapeHtml(I18n.t('payment.paidSoFar'))}</div><div class="val">${escapeHtml(I18n.formatCurrency(req.paid_amount || 0))}</div></div>
          <div class="box"><div class="lbl">${escapeHtml(I18n.t('payment.remainingToPay'))}</div><div class="val">${escapeHtml(I18n.formatCurrency(remaining))}</div></div>
        </div>
        <p class="sub">${escapeHtml(I18n.t('slip.receivedNotice'))}</p>
        <div class="sigs">
          <div class="sig-line">${escapeHtml(I18n.t('slip.customerSignature'))}</div>
          <div class="sig-line">${escapeHtml(I18n.t('slip.technicianSignature'))}</div>
        </div>
        <div class="no-print" style="margin-top:20px;text-align:right;">
          <button onclick="window.print()" style="padding:8px 16px;background:#0f2342;color:#fff;border:none;border-radius:5px;cursor:pointer;">${escapeHtml(I18n.t('slip.printBtn'))}</button>
        </div>
      </body>
      </html>
    `);
    win.document.close();
  }

  function openQrLabelModal(req) {
    const qrSrc = `/api/public/qr/${encodeURIComponent(req.tracking_number)}`;
    openModal(`${I18n.t('qr.printLabel')} — ${req.tracking_number}`, `
      <div style="border:2px dashed var(--navy-900);border-radius:8px;padding:18px;max-width:380px;margin:0 auto;text-align:center;background:#fff;">
        <div style="font-size:12px;font-weight:700;color:var(--text-light);letter-spacing:0.6px;">${escapeHtml(I18n.t('qr.labelTitle'))}</div>
        <div style="font-size:20px;font-weight:800;color:var(--navy-900);margin:4px 0;">${escapeHtml(req.tracking_number)}</div>
        <img src="${qrSrc}" alt="QR" style="width:150px;height:150px;margin:8px auto;display:block;" />
        <div style="font-weight:700;color:var(--navy-900);">${escapeHtml(`${req.brand} ${req.model}`)}</div>
        <div class="hint-text" style="margin-top:4px;">${escapeHtml(req.customer_name || '')}</div>
        <div class="hint-text" style="margin-top:6px;">${escapeHtml(I18n.t('qr.scanHint'))}</div>
      </div>
      <div style="text-align:center;margin-top:14px;">
        <button type="button" class="btn btn-primary btn-sm" data-print-qr-now>${escapeHtml(I18n.t('qr.printLabel'))}</button>
      </div>
    `, (mb) => {
      mb.querySelector('[data-print-qr-now]')?.addEventListener('click', () => {
        const w = window.open('', '_blank', 'width=420,height=480');
        if (!w) return;
        w.document.write(`
          <!DOCTYPE html><html><body style="font-family:Arial,sans-serif;text-align:center;padding:24px;">
            <div style="border:2px solid #0f2342;padding:16px;border-radius:6px;">
              <div style="font-size:11px;font-weight:700;color:#64748b;">${escapeHtml(I18n.t('qr.labelTitle'))}</div>
              <div style="font-size:20px;font-weight:800;margin:4px 0;">${escapeHtml(req.tracking_number)}</div>
              <img src="${qrSrc}" style="width:150px;height:150px;margin:8px auto;" />
              <div style="font-weight:700;">${escapeHtml(`${req.brand} ${req.model}`)}</div>
              <div style="font-size:12px;color:#475569;margin-top:4px;">${escapeHtml(req.customer_name || '')}</div>
            </div>
            <script>window.onload=function(){window.print();}</script>
          </body></html>
        `);
        w.document.close();
      });
    });
  }

  function renderChecklist(checklist) {
    const map = checklist || {};
    return `
      <div class="checklist-grid">
        ${CHECKLIST_KEYS.map((k) => {
          const ok = Boolean(map[k]);
          return `
            <div class="checklist-pill ${ok ? 'checked' : ''}">
              <span>${ok ? '&#10003;' : '&#9675;'}</span>
              <span>${escapeHtml(I18n.t(`checklist.${k}`))}</span>
            </div>
          `;
        }).join('')}
      </div>
    `;
  }

  function renderItemsTable(items, canDelete = false) {
    if (!items || !items.length) {
      return `<p class="hint-text">${escapeHtml(I18n.t('items.empty'))}</p>`;
    }
    const total = items.reduce((s, it) => s + Number(it.quantity) * Number(it.unit_price), 0);
    return `
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>${escapeHtml(I18n.t('items.type'))}</th>
              <th>${escapeHtml(I18n.t('items.description'))}</th>
              <th>${escapeHtml(I18n.t('items.quantity'))}</th>
              <th>${escapeHtml(I18n.t('items.unitPrice'))}</th>
              <th>${escapeHtml(I18n.t('items.subtotal'))}</th>
              ${canDelete ? `<th>${escapeHtml(I18n.t('app.actions'))}</th>` : ''}
            </tr>
          </thead>
          <tbody>
            ${items.map((it) => `
              <tr>
                <td><span class="badge ${it.item_type === 'part' ? 'badge-inspecting' : 'badge-normal'}">${escapeHtml(I18n.t(`items.${it.item_type}`))}</span></td>
                <td>${escapeHtml(it.description)}</td>
                <td>${it.quantity}</td>
                <td>${escapeHtml(I18n.formatCurrency(it.unit_price))}</td>
                <td><strong>${escapeHtml(I18n.formatCurrency(Number(it.quantity) * Number(it.unit_price)))}</strong></td>
                ${canDelete ? `<td><button type="button" class="btn btn-danger btn-sm" data-del-item="${it.id}">${escapeHtml(I18n.t('app.delete'))}</button></td>` : ''}
              </tr>
            `).join('')}
            <tr>
              <td colspan="${canDelete ? 4 : 4}" style="text-align:right;"><strong>${escapeHtml(I18n.t('payment.totalFee'))}:</strong></td>
              <td colspan="${canDelete ? 2 : 1}"><strong>${escapeHtml(I18n.formatCurrency(total))}</strong></td>
            </tr>
          </tbody>
        </table>
      </div>
    `;
  }

  function renderMessagesThread(messages, currentRole) {
    const listHtml = messages && messages.length
      ? messages.map((m) => `
          <div class="msg-bubble ${m.sender_role === currentRole ? 'mine' : ''}">
            <div class="msg-meta">${escapeHtml(m.sender_name)} (${escapeHtml(I18n.t(`roles.${m.sender_role}`))}) · ${escapeHtml(I18n.formatDate(m.created_at))}</div>
            <div>${escapeHtml(m.message)}</div>
          </div>
        `).join('')
      : `<p class="hint-text">${escapeHtml(I18n.t('messages.empty'))}</p>`;

    return `
      <div class="msg-list">${listHtml}</div>
      <form data-msg-form style="display:flex;gap:8px;">
        <input type="text" name="message" class="form-control" placeholder="${escapeHtml(I18n.t('messages.placeholder'))}" required minlength="2" />
        <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(I18n.t('messages.sendBtn'))}</button>
      </form>
    `;
  }

  function renderStars(rating) {
    const r = Number(rating || 0);
    if (!r) return '—';
    return `<span class="stars-display">${'★'.repeat(r)}${'☆'.repeat(5 - r)}</span>`;
  }

  function renderPriorRecordsAlert(priorRecords) {
    if (!priorRecords || !priorRecords.length) return '';
    return `
      <div class="alert alert-warning">
        <strong>${escapeHtml(I18n.t('serialHistory.title'))}:</strong> ${escapeHtml(I18n.t('serialHistory.desc'))}
        <ul style="margin:6px 0 0 18px;padding:0;">
          ${priorRecords.map((pr) => `
            <li><strong>${escapeHtml(pr.tracking_number)}</strong> — ${escapeHtml(I18n.t(`statuses.${pr.service_status}`))} (${escapeHtml(I18n.formatDate(pr.updated_at, false))} · ${escapeHtml(I18n.t('checklist.warrantyValue', { months: pr.warranty_months ?? 3 }))})</li>
          `).join('')}
        </ul>
      </div>
    `;
  }

  function renderPanelShell({ role, menuItems, activeSection, title, user, contentHtml }) {
    const menuHtml = menuItems.map((item) => `
      <button type="button" class="sidebar-item ${item.id === activeSection ? 'active' : ''}" data-section="${escapeHtml(item.id)}">
        <span class="sidebar-item-left">
          ${getMenuIcon(item.id)}
          <span>${escapeHtml(item.label)}</span>
        </span>
        ${item.badge > 0 ? `<span class="sidebar-badge">${item.badge}</span>` : ''}
      </button>
    `).join('');

    return `
      <div class="panel-layout">
        <div class="sidebar-backdrop" data-sidebar-backdrop></div>
        <aside class="sidebar" data-sidebar>
          <div class="sidebar-header">
            <div class="brand-mark" data-nav="/">
              <span class="brand-icon">F</span>
              <span>${escapeHtml(I18n.t('app.brand'))}</span>
            </div>
            <div class="sidebar-role-badge">${escapeHtml(I18n.t(`roles.${role}`))}</div>
          </div>
          <nav class="sidebar-nav">${menuHtml}</nav>
          <div class="sidebar-footer">
            <div class="sidebar-user-name">${escapeHtml(user.full_name)}</div>
            <div class="sidebar-user-email">${escapeHtml(user.email)}</div>
            <button type="button" class="btn btn-outline btn-sm" style="width:100%;" data-logout>
              ${escapeHtml(I18n.t('app.logout'))}
            </button>
          </div>
        </aside>
        <div class="panel-main">
          <header class="topbar">
            <div class="topbar-left">
              <button type="button" class="mobile-menu-btn" data-menu-toggle>${escapeHtml(I18n.t('app.menu'))}</button>
              <h1 class="topbar-title">${escapeHtml(title)}</h1>
            </div>
            <div class="topbar-right">
              <div class="notif-wrap">
                <button type="button" class="notif-btn" data-notif-toggle aria-label="${escapeHtml(I18n.t('notif.title'))}">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
                  <span class="notif-count" data-notif-count style="display:none;">0</span>
                </button>
                <div class="notif-dropdown" data-notif-dropdown>
                  <div class="notif-head">
                    <span>${escapeHtml(I18n.t('notif.title'))}</span>
                    <button type="button" class="btn btn-outline btn-sm" data-notif-read-all>${escapeHtml(I18n.t('notif.markAllRead'))}</button>
                  </div>
                  <div class="notif-list" data-notif-list></div>
                </div>
              </div>
              ${I18n.renderLanguageSelector()}
            </div>
          </header>
          <main class="panel-content">${contentHtml}</main>
        </div>
      </div>
    `;
  }

  function bindPanelShellEvents(onSectionChange) {
    const sidebar = document.querySelector('[data-sidebar]');
    const backdrop = document.querySelector('[data-sidebar-backdrop]');
    const toggleBtn = document.querySelector('[data-menu-toggle]');

    const closeDrawer = () => {
      sidebar && sidebar.classList.remove('open');
      backdrop && backdrop.classList.remove('open');
    };

    toggleBtn && toggleBtn.addEventListener('click', () => {
      sidebar && sidebar.classList.toggle('open');
      backdrop && backdrop.classList.toggle('open');
    });
    backdrop && backdrop.addEventListener('click', closeDrawer);

    document.querySelectorAll('[data-section]').forEach((btn) => {
      btn.addEventListener('click', () => {
        closeDrawer();
        onSectionChange(btn.getAttribute('data-section'));
      });
    });

    const logoutBtn = document.querySelector('[data-logout]');
    logoutBtn && logoutBtn.addEventListener('click', async () => {
      await Api.post('/api/auth/logout', {});
      window.App.setUser(null);
      window.App.navigate('/');
    });

    const notifBtn = document.querySelector('[data-notif-toggle]');
    const notifDropdown = document.querySelector('[data-notif-dropdown]');
    const notifCount = document.querySelector('[data-notif-count]');
    const notifList = document.querySelector('[data-notif-list]');

    const loadNotifs = async () => {
      try {
        const { notifications, unreadCount } = await Api.get('/api/auth/notifications');
        if (notifCount) {
          notifCount.textContent = String(unreadCount);
          notifCount.style.display = unreadCount > 0 ? 'inline-block' : 'none';
        }
        if (notifList) {
          notifList.innerHTML = notifications.length
            ? notifications.map((n) => `
                <div class="notif-item ${n.is_read ? '' : 'unread'}">
                  <div>${escapeHtml(I18n.t(n.message_key, n.meta))}</div>
                  <div class="hint-text" style="margin-top:2px;">${escapeHtml(I18n.formatDate(n.created_at))}</div>
                </div>
              `).join('')
            : `<div class="notif-item hint-text">${escapeHtml(I18n.t('notif.empty'))}</div>`;
        }
      } catch {
        // ignore notification errors
      }
    };

    if (notifBtn && notifDropdown) {
      loadNotifs();
      notifBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        notifDropdown.classList.toggle('open');
      });
      document.querySelector('[data-notif-read-all]')?.addEventListener('click', async () => {
        await Api.put('/api/auth/notifications/read-all', {});
        loadNotifs();
      });
      document.addEventListener('click', (e) => {
        if (!e.target.closest('.notif-wrap')) notifDropdown.classList.remove('open');
      }, { once: true });
    }
  }

  window.UI = {
    SERVICE_STEPS,
    DEVICE_TYPES,
    PRIORITIES,
    PAYMENT_STATUSES,
    PAYMENT_METHODS,
    CHECKLIST_KEYS,
    escapeHtml,
    showToast,
    openModal,
    closeModal,
    renderBadge,
    renderStepper,
    renderTimeline,
    renderPhotoGallery,
    bindPhotoPreviews,
    debounce,
    formatPaymentMethodLabel,
    openPrintableSlip,
    openQrLabelModal,
    renderChecklist,
    renderItemsTable,
    renderMessagesThread,
    renderStars,
    renderPriorRecordsAlert,
    renderPanelShell,
    bindPanelShellEvents
  };
})();
