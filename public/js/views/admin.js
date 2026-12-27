(function () {
  const {
    SERVICE_STEPS,
    DEVICE_TYPES,
    PRIORITIES,
    PAYMENT_STATUSES,
    PAYMENT_METHODS,
    CHECKLIST_KEYS,
    escapeHtml,
    renderBadge,
    renderStepper,
    renderTimeline,
    renderPhotoGallery,
    bindPhotoPreviews,
    debounce,
    formatPaymentMethodLabel,
    openPrintableSlip,
    openQrLabelModal,
    renderItemsTable,
    renderMessagesThread,
    renderStars,
    renderPriorRecordsAlert,
    openModal,
    closeModal,
    showToast,
    renderPanelShell,
    bindPanelShellEvents
  } = UI;

  const reqFilters = { search: '', approval: '', status: '' };
  const custFilters = { search: '' };
  const devFilters = { search: '', type: '' };

  function bindLiveSearch(container, selector, currentVal, onUpdate) {
    const el = container.querySelector(selector);
    if (!el) return;
    if (document.activeElement !== el && el.dataset.refocus === '1') {
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    }
    const trigger = debounce(() => {
      const next = el.value.trim();
      if (next !== currentVal) {
        onUpdate(next);
      }
    }, 260);
    el.addEventListener('input', trigger);
  }

  function getMenuItems(badges = {}) {
    return [
      { id: 'overview', label: I18n.t('admin.menu.overview') },
      { id: 'requests', label: I18n.t('admin.menu.requests'), badge: badges.pendingRequests || 0 },
      { id: 'customers', label: I18n.t('admin.menu.customers') },
      { id: 'technicians', label: I18n.t('admin.menu.technicians') },
      { id: 'assignments', label: I18n.t('admin.menu.assignments'), badge: badges.unassignedJobs || 0 },
      { id: 'devices', label: I18n.t('admin.menu.devices') },
      { id: 'inventory', label: I18n.t('admin.menu.inventory'), badge: badges.lowStockParts || 0 },
      { id: 'payments', label: I18n.t('admin.menu.payments') },
      { id: 'reports', label: I18n.t('admin.menu.reports') },
      { id: 'settings', label: I18n.t('admin.menu.settings') }
    ];
  }

  async function openRequestModal(requestId, onRefresh) {
    try {
      const [{ request, history, items, messages, priorRecords, parts }, { technicians }] = await Promise.all([
        Api.get(`/api/admin/requests/${requestId}`),
        Api.get('/api/admin/technicians')
      ]);
      const activeTechs = technicians.filter((t) => t.status === 'active' && t.is_active);
      const cl = request.checklist || {};

      openModal(`${I18n.t('admin.requestDetail')} — ${request.tracking_number}`, `
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" data-qr-label>${escapeHtml(I18n.t('qr.printLabel'))}</button>
          <button type="button" class="btn btn-outline btn-sm" data-print-slip>${escapeHtml(I18n.t('slip.printBtn'))}</button>
        </div>
        ${renderPriorRecordsAlert(priorRecords)}
        ${renderStepper(request.service_status, request.approval_status)}

        <div class="detail-grid">
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('admin.customer'))}</div>
            <div class="detail-value">${escapeHtml(request.customer_name)}</div>
            <div class="hint-text" style="margin-top:2px;">${escapeHtml(request.customer_phone || '')} · ${escapeHtml(request.customer_email || '')}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.device'))}</div>
            <div class="detail-value">${escapeHtml(`${request.brand} ${request.model}`)}</div>
            <div class="hint-text" style="margin-top:2px;">${escapeHtml(I18n.t(`deviceTypes.${request.device_type}`))} · ${escapeHtml(request.serial_number || '—')}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.approvalStatus'))}</div>
            <div class="detail-value">${renderBadge('approvals', request.approval_status)}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('quote.title'))}</div>
            <div class="detail-value">${renderBadge('quote', request.quote_approval || 'none')}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.paymentStatus'))}</div>
            <div class="detail-value">${renderBadge('paymentStatuses', request.payment_status)} (${escapeHtml(I18n.formatCurrency(request.paid_amount))})</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('payment.remainingToPay'))}</div>
            <div class="detail-value">${escapeHtml(I18n.formatCurrency(request.remaining_amount ?? 0))}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('delivery.method'))}</div>
            <div class="detail-value">${escapeHtml(I18n.t(`delivery.${request.delivery_method || 'dropoff'}`))}</div>
            ${request.delivery_method === 'cargo' && (request.cargo_company || request.cargo_tracking_no)
              ? `<div class="hint-text" style="margin-top:2px;">${escapeHtml(`${request.cargo_company || ''} ${request.cargo_tracking_no || ''}`.trim())}</div>`
              : ''}
          </div>
          ${request.rating > 0 ? `
            <div class="detail-box">
              <div class="detail-label">${escapeHtml(I18n.t('review.title'))}</div>
              <div class="detail-value">${renderStars(request.rating)}</div>
              ${request.review_comment ? `<div class="hint-text" style="margin-top:2px;">${escapeHtml(request.review_comment)}</div>` : ''}
            </div>
          ` : ''}
        </div>

        <div class="detail-box" style="margin-bottom:14px;">
          <div class="detail-label">${escapeHtml(I18n.t('technician.issueDescription'))}</div>
          <div style="margin-top:4px;">${escapeHtml(request.issue_description)}</div>
        </div>

        <div class="grid-2" style="margin-bottom:14px;">
          <div>
            <h4 style="margin:0 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('checklist.beforePhotos'))}</h4>
            ${renderPhotoGallery(request.photos)}
          </div>
          <div>
            <h4 style="margin:0 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('checklist.afterPhotos'))}</h4>
            ${renderPhotoGallery(request.repair_photos)}
          </div>
        </div>

        <h4 style="margin:14px 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('items.title'))}</h4>
        ${renderItemsTable(items, true)}
        <form data-admin-item-form style="margin-top:10px;">
          ${parts && parts.length ? `
            <div class="form-group" style="margin-bottom:8px;">
              <select name="part_id" class="form-control" data-stock-part-select>
                <option value="">${escapeHtml(I18n.t('inventory.fromStock'))}</option>
                ${parts.map((pt) => `<option value="${pt.id}" data-name="${escapeHtml(pt.name)}" data-price="${pt.unit_price}">${escapeHtml(pt.name)} (${pt.stock_qty} · ${escapeHtml(I18n.formatCurrency(pt.unit_price))})</option>`).join('')}
              </select>
            </div>
          ` : ''}
          <div style="display:grid;grid-template-columns:120px 1fr 75px 110px auto;gap:8px;align-items:center;">
            <select name="item_type" class="form-control">
              <option value="part">${escapeHtml(I18n.t('items.part'))}</option>
              <option value="labor">${escapeHtml(I18n.t('items.labor'))}</option>
            </select>
            <input type="text" name="description" class="form-control" placeholder="${escapeHtml(I18n.t('items.description'))}" required minlength="2" />
            <input type="number" name="quantity" class="form-control" min="1" value="1" required />
            <input type="number" name="unit_price" class="form-control" step="0.01" min="0" placeholder="${escapeHtml(I18n.t('items.unitPrice'))}" required />
            <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(I18n.t('items.addBtn'))}</button>
          </div>
        </form>

        <div class="grid-2" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
          <form data-decision-form class="card" style="margin-bottom:0;">
            <h4 style="margin:0 0 10px;color:var(--navy-900);">${escapeHtml(I18n.t('admin.acceptRequest'))} / ${escapeHtml(I18n.t('admin.rejectRequest'))}</h4>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('admin.assignTechnician'))}</label>
              <select name="technician_id" class="form-control">
                <option value="">${escapeHtml(I18n.t('admin.selectTechnician'))}</option>
                ${activeTechs.map((t) => `
                  <option value="${t.id}" ${t.id === request.technician_id ? 'selected' : ''}>${escapeHtml(t.full_name)} (${escapeHtml(t.specialty)})</option>
                `).join('')}
              </select>
            </div>
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('admin.priority'))}</label>
                <select name="priority" class="form-control">
                  ${PRIORITIES.map((p) => `<option value="${p}" ${p === request.priority ? 'selected' : ''}>${escapeHtml(I18n.t(`priorities.${p}`))}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('public.estimatedFee'))}</label>
                <input type="number" step="0.01" min="0" name="estimated_fee" class="form-control" value="${escapeHtml(request.estimated_fee)}" />
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('admin.adminNotes'))} / ${escapeHtml(I18n.t('public.rejectionReason'))}</label>
              <textarea name="note" class="form-control" rows="2">${escapeHtml(request.admin_notes || request.rejection_reason || '')}</textarea>
            </div>
            <div style="display:flex;gap:8px;flex-wrap:wrap;">
              <button type="button" class="btn btn-success btn-sm" data-decision-btn="accepted">${escapeHtml(I18n.t('admin.acceptRequest'))}</button>
              <button type="button" class="btn btn-danger btn-sm" data-decision-btn="rejected">${escapeHtml(I18n.t('admin.rejectRequest'))}</button>
            </div>
          </form>

          <form data-status-form class="card" style="margin-bottom:0;">
            <h4 style="margin:0 0 10px;color:var(--navy-900);">${escapeHtml(I18n.t('admin.updateRequest'))}</h4>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('admin.status'))}</label>
              <select name="service_status" class="form-control">
                ${SERVICE_STEPS.map((st) => `<option value="${st}" ${st === request.service_status ? 'selected' : ''}>${escapeHtml(I18n.t(`statuses.${st}`))}</option>`).join('')}
              </select>
            </div>
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('public.estimatedFee'))}</label>
                <input type="number" step="0.01" min="0" name="estimated_fee" class="form-control" value="${escapeHtml(request.estimated_fee)}" />
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('public.finalFee'))}</label>
                <input type="number" step="0.01" min="0" name="final_fee" class="form-control" value="${escapeHtml(request.final_fee)}" />
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('checklist.estimatedDelivery'))}</label>
                <input type="date" name="estimated_delivery" class="form-control" value="${escapeHtml(request.estimated_delivery || '')}" />
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('checklist.warrantyMonths'))}</label>
                <input type="number" min="0" max="36" name="warranty_months" class="form-control" value="${escapeHtml(request.warranty_months ?? 3)}" />
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('checklist.title'))}</label>
              <div class="checklist-grid" style="margin:4px 0 0;">
                ${CHECKLIST_KEYS.map((k) => `
                  <label class="checklist-pill" style="cursor:pointer;">
                    <input type="checkbox" name="cl_${k}" ${cl[k] ? 'checked' : ''} />
                    <span>${escapeHtml(I18n.t(`checklist.${k}`))}</span>
                  </label>
                `).join('')}
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('admin.statusNote'))}</label>
              <textarea name="note" class="form-control" rows="2"></textarea>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(I18n.t('app.update'))}</button>
          </form>
        </div>

        <h4 style="margin:18px 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('messages.title'))}</h4>
        ${renderMessagesThread(messages, 'admin')}

        <h4 style="margin:18px 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('public.historyTitle'))}</h4>
        ${renderTimeline(history)}
      `, (modalBody) => {
        bindPhotoPreviews(modalBody);
        modalBody.querySelector('[data-qr-label]')?.addEventListener('click', () => openQrLabelModal(request));
        modalBody.querySelector('[data-print-slip]')?.addEventListener('click', () => openPrintableSlip(request));

        const itemForm = modalBody.querySelector('[data-admin-item-form]');
        itemForm?.querySelector('[data-stock-part-select]')?.addEventListener('change', (e) => {
          const opt = e.target.selectedOptions[0];
          if (opt && opt.value) {
            itemForm.item_type.value = 'part';
            itemForm.description.value = opt.getAttribute('data-name') || '';
            itemForm.unit_price.value = opt.getAttribute('data-price') || '0';
          }
        });
        itemForm?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const f = e.target;
          try {
            await Api.post(`/api/admin/requests/${requestId}/items`, {
              part_id: f.part_id?.value ? Number(f.part_id.value) : null,
              item_type: f.item_type.value,
              description: f.description.value.trim(),
              quantity: f.quantity.value,
              unit_price: f.unit_price.value
            });
            showToast(I18n.t('app.savedSuccess'), 'success');
            closeModal();
            onRefresh && onRefresh();
            openRequestModal(requestId, onRefresh);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        modalBody.querySelectorAll('[data-del-item]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await Api.del(`/api/admin/requests/${requestId}/items/${Number(btn.getAttribute('data-del-item'))}`);
              closeModal();
              onRefresh && onRefresh();
              openRequestModal(requestId, onRefresh);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });

        modalBody.querySelector('[data-msg-form]')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const msg = e.target.message.value.trim();
          if (msg.length < 2) return;
          try {
            await Api.post(`/api/admin/requests/${requestId}/messages`, { message: msg });
            closeModal();
            openRequestModal(requestId, onRefresh);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        const decisionForm = modalBody.querySelector('[data-decision-form]');
        modalBody.querySelectorAll('[data-decision-btn]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const approvalStatus = btn.getAttribute('data-decision-btn');
            const noteVal = decisionForm.note.value.trim();
            try {
              await Api.put(`/api/admin/requests/${requestId}/decision`, {
                approval_status: approvalStatus,
                technician_id: decisionForm.technician_id.value ? Number(decisionForm.technician_id.value) : null,
                priority: decisionForm.priority.value,
                estimated_fee: decisionForm.estimated_fee.value,
                admin_notes: approvalStatus === 'accepted' ? noteVal : '',
                rejection_reason: approvalStatus === 'rejected' ? noteVal : ''
              });
              showToast(I18n.t('app.savedSuccess'), 'success');
              closeModal();
              onRefresh && onRefresh();
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });

        modalBody.querySelector('[data-status-form]').addEventListener('submit', async (e) => {
          e.preventDefault();
          const f = e.target;
          const checklist = {};
          CHECKLIST_KEYS.forEach((k) => { checklist[k] = Boolean(f[`cl_${k}`]?.checked); });
          try {
            await Api.put(`/api/admin/requests/${requestId}/status`, {
              service_status: f.service_status.value,
              estimated_fee: f.estimated_fee.value,
              final_fee: f.final_fee.value,
              estimated_delivery: f.estimated_delivery.value,
              warranty_months: f.warranty_months.value,
              checklist,
              note: f.note.value.trim()
            });
            showToast(I18n.t('app.savedSuccess'), 'success');
            closeModal();
            onRefresh && onRefresh();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function renderOverview(container) {
    const { stats, recentRequests } = await Api.get('/api/admin/overview');
    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(I18n.t('admin.kpi.totalRequests'))}</div>
          <div class="kpi-value">${stats.totalRequests}</div>
        </div>
        <div class="kpi-card accent">
          <div class="kpi-label">${escapeHtml(I18n.t('admin.kpi.pendingJobs'))}</div>
          <div class="kpi-value">${stats.pendingJobs}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(I18n.t('admin.kpi.repairedDevices'))}</div>
          <div class="kpi-value">${stats.repairedDevices}</div>
        </div>
        <div class="kpi-card accent">
          <div class="kpi-label">${escapeHtml(I18n.t('admin.kpi.activeTechnicians'))}</div>
          <div class="kpi-value">${stats.activeTechnicians}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(I18n.t('admin.kpi.totalRevenue'))}</div>
          <div class="kpi-value">${escapeHtml(I18n.formatCurrency(stats.totalRevenue))}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${escapeHtml(I18n.t('admin.recentRequests'))}</h2>
          <button type="button" class="btn btn-outline btn-sm" data-goto-requests>${escapeHtml(I18n.t('admin.menu.requests'))}</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(I18n.t('public.trackingNumber'))}</th>
                <th>${escapeHtml(I18n.t('admin.customer'))}</th>
                <th>${escapeHtml(I18n.t('public.device'))}</th>
                <th>${escapeHtml(I18n.t('admin.technician'))}</th>
                <th>${escapeHtml(I18n.t('admin.status'))}</th>
                <th>${escapeHtml(I18n.t('admin.fee'))}</th>
                <th>${escapeHtml(I18n.t('admin.date'))}</th>
                <th>${escapeHtml(I18n.t('app.actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${recentRequests.length ? recentRequests.map((r) => `
                <tr>
                  <td><strong>${escapeHtml(r.tracking_number)}</strong></td>
                  <td>${escapeHtml(r.customer_name)}</td>
                  <td>${escapeHtml(`${r.brand} ${r.model}`)}</td>
                  <td>${escapeHtml(r.technician_name || I18n.t('public.notAssigned'))}</td>
                  <td>${renderBadge('statuses', r.service_status)}</td>
                  <td>${escapeHtml(I18n.formatCurrency(r.final_fee > 0 ? r.final_fee : r.estimated_fee))}</td>
                  <td>${escapeHtml(I18n.formatDate(r.created_at, false))}</td>
                  <td><button type="button" class="btn btn-primary btn-sm" data-inspect-req="${r.id}">${escapeHtml(I18n.t('app.view'))}</button></td>
                </tr>
              `).join('') : `<tr><td colspan="8">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('[data-goto-requests]')?.addEventListener('click', () => window.App.navigate('/admin/requests'));
    container.querySelectorAll('[data-inspect-req]').forEach((btn) => {
      btn.addEventListener('click', () => openRequestModal(Number(btn.getAttribute('data-inspect-req')), () => renderOverview(container)));
    });
  }

  async function renderRequests(container) {
    const qs = new URLSearchParams();
    if (reqFilters.search) qs.set('search', reqFilters.search);
    if (reqFilters.approval) qs.set('approval_status', reqFilters.approval);
    if (reqFilters.status) qs.set('service_status', reqFilters.status);

    const { requests } = await Api.get(`/api/admin/requests?${qs.toString()}`);

    container.innerHTML = `
      <div class="card">
        <div class="toolbar">
          <input type="text" class="form-control" data-req-search value="${escapeHtml(reqFilters.search)}" placeholder="${escapeHtml(I18n.t('app.search'))}" />
          <select class="form-control" data-req-approval>
            <option value="">${escapeHtml(I18n.t('public.approvalStatus'))}: ${escapeHtml(I18n.t('app.all'))}</option>
            ${['pending', 'accepted', 'rejected'].map((a) => `<option value="${a}" ${reqFilters.approval === a ? 'selected' : ''}>${escapeHtml(I18n.t(`approvals.${a}`))}</option>`).join('')}
          </select>
          <select class="form-control" data-req-status>
            <option value="">${escapeHtml(I18n.t('admin.status'))}: ${escapeHtml(I18n.t('app.all'))}</option>
            ${SERVICE_STEPS.map((s) => `<option value="${s}" ${reqFilters.status === s ? 'selected' : ''}>${escapeHtml(I18n.t(`statuses.${s}`))}</option>`).join('')}
          </select>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(I18n.t('public.trackingNumber'))}</th>
                <th>${escapeHtml(I18n.t('admin.customer'))}</th>
                <th>${escapeHtml(I18n.t('public.device'))}</th>
                <th>${escapeHtml(I18n.t('admin.technician'))}</th>
                <th>${escapeHtml(I18n.t('public.approvalStatus'))}</th>
                <th>${escapeHtml(I18n.t('admin.status'))}</th>
                <th>${escapeHtml(I18n.t('admin.priority'))}</th>
                <th>${escapeHtml(I18n.t('admin.fee'))}</th>
                <th>${escapeHtml(I18n.t('app.actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${requests.length ? requests.map((r) => `
                <tr>
                  <td><strong>${escapeHtml(r.tracking_number)}</strong></td>
                  <td>${escapeHtml(r.customer_name)}</td>
                  <td>${escapeHtml(`${r.brand} ${r.model}`)}<br><small style="color:var(--text-light);">${escapeHtml(I18n.t(`deviceTypes.${r.device_type}`))}</small></td>
                  <td>${escapeHtml(r.technician_name || I18n.t('public.notAssigned'))}</td>
                  <td>${renderBadge('approvals', r.approval_status)}</td>
                  <td>${renderBadge('statuses', r.service_status)}</td>
                  <td>${renderBadge('priorities', r.priority)}</td>
                  <td>${escapeHtml(I18n.formatCurrency(r.final_fee > 0 ? r.final_fee : r.estimated_fee))}</td>
                  <td><button type="button" class="btn btn-primary btn-sm" data-inspect-req="${r.id}">${escapeHtml(I18n.t('app.view'))}</button></td>
                </tr>
              `).join('') : `<tr><td colspan="9">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    bindLiveSearch(container, '[data-req-search]', reqFilters.search, async (next) => {
      reqFilters.search = next;
      await renderRequests(container);
      const inp = container.querySelector('[data-req-search]');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    container.querySelector('[data-req-approval]').addEventListener('change', (e) => {
      reqFilters.approval = e.target.value;
      renderRequests(container);
    });
    container.querySelector('[data-req-status]').addEventListener('change', (e) => {
      reqFilters.status = e.target.value;
      renderRequests(container);
    });
    container.querySelectorAll('[data-inspect-req]').forEach((btn) => {
      btn.addEventListener('click', () => openRequestModal(Number(btn.getAttribute('data-inspect-req')), () => renderRequests(container)));
    });
  }

  async function renderCustomers(container) {
    const qs = custFilters.search ? `?search=${encodeURIComponent(custFilters.search)}` : '';
    const { customers } = await Api.get(`/api/admin/customers${qs}`);

    container.innerHTML = `
      <div class="card">
        <div class="toolbar">
          <input type="text" class="form-control" data-cust-search value="${escapeHtml(custFilters.search)}" placeholder="${escapeHtml(I18n.t('app.search'))}" />
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(I18n.t('auth.fullName'))}</th>
                <th>${escapeHtml(I18n.t('auth.email'))}</th>
                <th>${escapeHtml(I18n.t('auth.phone'))}</th>
                <th>${escapeHtml(I18n.t('admin.deviceCount'))}</th>
                <th>${escapeHtml(I18n.t('admin.requestCount'))}</th>
                <th>${escapeHtml(I18n.t('admin.totalPaid'))}</th>
                <th>${escapeHtml(I18n.t('admin.status'))}</th>
                <th>${escapeHtml(I18n.t('app.actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${customers.length ? customers.map((c) => `
                <tr>
                  <td><strong>${escapeHtml(c.full_name)}</strong>${c.company_name ? `<br><small style="color:var(--text-light);">${escapeHtml(c.company_name)}</small>` : ''}</td>
                  <td>${escapeHtml(c.email)}</td>
                  <td>${escapeHtml(c.phone || '—')}</td>
                  <td>${c.device_count}</td>
                  <td>${c.request_count}</td>
                  <td>${escapeHtml(I18n.formatCurrency(c.total_paid))}</td>
                  <td><span class="badge ${c.is_active ? 'badge-active' : 'badge-inactive'}">${escapeHtml(I18n.t(c.is_active ? 'app.active' : 'app.inactive'))}</span></td>
                  <td class="actions-cell">
                    <div class="actions-wrap">
                      <button type="button" class="btn btn-outline btn-sm" data-view-cust="${c.id}">${escapeHtml(I18n.t('app.view'))}</button>
                      <button type="button" class="btn btn-primary btn-sm" data-edit-cust="${c.id}">${escapeHtml(I18n.t('app.edit'))}</button>
                    </div>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="8">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    bindLiveSearch(container, '[data-cust-search]', custFilters.search, async (next) => {
      custFilters.search = next;
      await renderCustomers(container);
      const inp = container.querySelector('[data-cust-search]');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });

    container.querySelectorAll('[data-view-cust]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.getAttribute('data-view-cust'));
        const { customer, devices, requests } = await Api.get(`/api/admin/customers/${id}`);
        openModal(`${I18n.t('admin.customerDetail')} — ${customer.full_name}`, `
          <div class="detail-grid">
            <div class="detail-box"><div class="detail-label">${escapeHtml(I18n.t('auth.email'))}</div><div class="detail-value">${escapeHtml(customer.email)}</div></div>
            <div class="detail-box"><div class="detail-label">${escapeHtml(I18n.t('auth.phone'))}</div><div class="detail-value">${escapeHtml(customer.phone || '—')}</div></div>
            <div class="detail-box"><div class="detail-label">${escapeHtml(I18n.t('auth.address'))}</div><div class="detail-value">${escapeHtml(customer.address || '—')}</div></div>
          </div>
          <h4 style="margin:12px 0 8px;">${escapeHtml(I18n.t('admin.menu.devices'))} (${devices.length})</h4>
          <div class="table-wrap" style="margin-bottom:14px;">
            <table><thead><tr><th>${escapeHtml(I18n.t('admin.deviceType'))}</th><th>${escapeHtml(I18n.t('admin.brand'))}</th><th>${escapeHtml(I18n.t('admin.model'))}</th><th>${escapeHtml(I18n.t('admin.serialNumber'))}</th></tr></thead>
            <tbody>${devices.length ? devices.map((d) => `<tr><td>${escapeHtml(I18n.t(`deviceTypes.${d.device_type}`))}</td><td>${escapeHtml(d.brand)}</td><td>${escapeHtml(d.model)}</td><td>${escapeHtml(d.serial_number || '—')}</td></tr>`).join('') : `<tr><td colspan="4">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}</tbody></table>
          </div>
          <h4 style="margin:12px 0 8px;">${escapeHtml(I18n.t('admin.menu.requests'))} (${requests.length})</h4>
          <div class="table-wrap">
            <table><thead><tr><th>${escapeHtml(I18n.t('public.trackingNumber'))}</th><th>${escapeHtml(I18n.t('public.device'))}</th><th>${escapeHtml(I18n.t('admin.status'))}</th><th>${escapeHtml(I18n.t('admin.date'))}</th></tr></thead>
            <tbody>${requests.length ? requests.map((r) => `<tr><td>${escapeHtml(r.tracking_number)}</td><td>${escapeHtml(`${r.brand} ${r.model}`)}</td><td>${renderBadge('statuses', r.service_status)}</td><td>${escapeHtml(I18n.formatDate(r.created_at, false))}</td></tr>`).join('') : `<tr><td colspan="4">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}</tbody></table>
          </div>
        `);
      });
    });

    container.querySelectorAll('[data-edit-cust]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = Number(btn.getAttribute('data-edit-cust'));
        const c = customers.find((item) => item.id === id);
        if (!c) return;
        openModal(`${I18n.t('admin.editCustomer')} — ${c.full_name}`, `
          <form data-edit-cust-form>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('auth.fullName'))}</label><input name="full_name" class="form-control" value="${escapeHtml(c.full_name)}" required /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('auth.phone'))}</label><input name="phone" class="form-control" value="${escapeHtml(c.phone || '')}" /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('auth.companyName'))}</label><input name="company_name" class="form-control" value="${escapeHtml(c.company_name || '')}" /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('auth.address'))}</label><textarea name="address" class="form-control" rows="2">${escapeHtml(c.address || '')}</textarea></div>
            <div class="form-group">
              <label style="display:flex;align-items:center;gap:8px;cursor:pointer;">
                <input type="checkbox" name="is_active" ${c.is_active ? 'checked' : ''} />
                <span>${escapeHtml(I18n.t('admin.accountActive'))}</span>
              </label>
            </div>
            <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('app.save'))}</button>
          </form>
        `, (mb) => {
          mb.querySelector('[data-edit-cust-form]').addEventListener('submit', async (e) => {
            e.preventDefault();
            const f = e.target;
            try {
              await Api.put(`/api/admin/customers/${id}`, {
                full_name: f.full_name.value.trim(),
                phone: f.phone.value.trim(),
                company_name: f.company_name.value.trim(),
                address: f.address.value.trim(),
                is_active: f.is_active.checked
              });
              showToast(I18n.t('app.savedSuccess'), 'success');
              closeModal();
              renderCustomers(container);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
      });
    });
  }

  async function renderTechnicians(container) {
    const { technicians } = await Api.get('/api/admin/technicians');

    const openTechFormModal = (tech) => {
      const isEdit = Boolean(tech);
      openModal(isEdit ? I18n.t('admin.editTechnician') : I18n.t('admin.addTechnician'), `
        <form data-tech-form>
          <div class="form-grid">
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('auth.fullName'))}</label><input name="full_name" class="form-control" value="${escapeHtml(tech?.full_name || '')}" required /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('auth.email'))}</label><input type="email" name="email" class="form-control" value="${escapeHtml(tech?.email || '')}" required /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('auth.phone'))}</label><input name="phone" class="form-control" value="${escapeHtml(tech?.phone || '')}" /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(isEdit ? I18n.t('admin.newPasswordOptional') : I18n.t('auth.password'))}</label><input type="password" name="password" class="form-control" ${isEdit ? '' : 'required minlength="6"'} /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('admin.specialty'))}</label><input name="specialty" class="form-control" value="${escapeHtml(tech?.specialty || '')}" required /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('admin.experienceYears'))}</label><input type="number" min="0" max="60" name="experience_years" class="form-control" value="${escapeHtml(tech?.experience_years ?? 1)}" /></div>
            <div class="form-group full"><label class="form-label">${escapeHtml(I18n.t('admin.techNotes'))}</label><textarea name="notes" class="form-control" rows="2">${escapeHtml(tech?.notes || '')}</textarea></div>
          </div>
          <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('app.save'))}</button>
        </form>
      `, (mb) => {
        mb.querySelector('[data-tech-form]').addEventListener('submit', async (e) => {
          e.preventDefault();
          const f = e.target;
          const payload = {
            full_name: f.full_name.value.trim(),
            email: f.email.value.trim(),
            phone: f.phone.value.trim(),
            password: f.password.value,
            specialty: f.specialty.value.trim(),
            experience_years: Number(f.experience_years.value || 0),
            notes: f.notes.value.trim(),
            status: tech?.status || 'active'
          };
          try {
            if (isEdit) await Api.put(`/api/admin/technicians/${tech.id}`, payload);
            else await Api.post('/api/admin/technicians', payload);
            showToast(I18n.t(isEdit ? 'app.savedSuccess' : 'app.createdSuccess'), 'success');
            closeModal();
            renderTechnicians(container);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    };

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${escapeHtml(I18n.t('admin.menu.technicians'))}</h2>
          <button type="button" class="btn btn-accent btn-sm" data-add-tech>${escapeHtml(I18n.t('admin.addTechnician'))}</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(I18n.t('auth.fullName'))}</th>
                <th>${escapeHtml(I18n.t('admin.specialty'))}</th>
                <th>${escapeHtml(I18n.t('admin.experienceYears'))}</th>
                <th>${escapeHtml(I18n.t('admin.activeJobs'))}</th>
                <th>${escapeHtml(I18n.t('admin.completedJobs'))}</th>
                <th>${escapeHtml(I18n.t('admin.status'))}</th>
                <th>${escapeHtml(I18n.t('app.actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${technicians.length ? technicians.map((t) => `
                <tr>
                  <td><strong>${escapeHtml(t.full_name)}</strong><br><small style="color:var(--text-light);">${escapeHtml(t.email)} · ${escapeHtml(t.phone || '')}</small></td>
                  <td>${escapeHtml(t.specialty)}</td>
                  <td>${t.experience_years}</td>
                  <td>${t.active_jobs}</td>
                  <td>${t.completed_jobs}</td>
                  <td><span class="badge ${t.status === 'active' ? 'badge-active' : 'badge-inactive'}">${escapeHtml(I18n.t(t.status === 'active' ? 'app.active' : 'app.inactive'))}</span></td>
                  <td class="actions-cell">
                    <div class="actions-wrap">
                      <button type="button" class="btn btn-outline btn-sm" data-completed-tech="${t.id}">${escapeHtml(I18n.t('admin.viewCompletedJobs'))}</button>
                      <button type="button" class="btn btn-primary btn-sm" data-edit-tech="${t.id}">${escapeHtml(I18n.t('app.edit'))}</button>
                      <button type="button" class="btn btn-outline btn-sm" data-toggle-tech="${t.id}">${escapeHtml(t.status === 'active' ? I18n.t('admin.deactivate') : I18n.t('admin.activate'))}</button>
                      <button type="button" class="btn btn-danger btn-sm" data-del-tech="${t.id}">${escapeHtml(I18n.t('app.delete'))}</button>
                    </div>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="7">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('[data-add-tech]').addEventListener('click', () => openTechFormModal(null));
    container.querySelectorAll('[data-edit-tech]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tech = technicians.find((x) => x.id === Number(btn.getAttribute('data-edit-tech')));
        if (tech) openTechFormModal(tech);
      });
    });

    container.querySelectorAll('[data-toggle-tech]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const tech = technicians.find((x) => x.id === Number(btn.getAttribute('data-toggle-tech')));
        if (!tech) return;
        const nextStatus = tech.status === 'active' ? 'inactive' : 'active';
        try {
          await Api.put(`/api/admin/technicians/${tech.id}`, {
            full_name: tech.full_name,
            email: tech.email,
            phone: tech.phone,
            specialty: tech.specialty,
            experience_years: tech.experience_years,
            notes: tech.notes,
            status: nextStatus
          });
          showToast(I18n.t('app.savedSuccess'), 'success');
          renderTechnicians(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-del-tech]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm(I18n.t('app.confirmDelete'))) return;
        try {
          await Api.del(`/api/admin/technicians/${Number(btn.getAttribute('data-del-tech'))}`);
          showToast(I18n.t('app.deletedSuccess'), 'success');
          renderTechnicians(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });

    container.querySelectorAll('[data-completed-tech]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.getAttribute('data-completed-tech'));
        const { technician, jobs } = await Api.get(`/api/admin/technicians/${id}/completed-jobs`);
        openModal(`${I18n.t('admin.viewCompletedJobs')} — ${technician.full_name}`, `
          <div class="table-wrap">
            <table>
              <thead><tr><th>${escapeHtml(I18n.t('public.trackingNumber'))}</th><th>${escapeHtml(I18n.t('admin.customer'))}</th><th>${escapeHtml(I18n.t('public.device'))}</th><th>${escapeHtml(I18n.t('admin.status'))}</th><th>${escapeHtml(I18n.t('admin.fee'))}</th><th>${escapeHtml(I18n.t('public.updatedAt'))}</th></tr></thead>
              <tbody>
                ${jobs.length ? jobs.map((j) => `
                  <tr>
                    <td><strong>${escapeHtml(j.tracking_number)}</strong></td>
                    <td>${escapeHtml(j.customer_name)}</td>
                    <td>${escapeHtml(`${j.brand} ${j.model}`)}</td>
                    <td>${renderBadge('statuses', j.service_status)}</td>
                    <td>${escapeHtml(I18n.formatCurrency(j.final_fee > 0 ? j.final_fee : j.estimated_fee))}</td>
                    <td>${escapeHtml(I18n.formatDate(j.updated_at, false))}</td>
                  </tr>
                `).join('') : `<tr><td colspan="6">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
              </tbody>
            </table>
          </div>
        `);
      });
    });
  }

  async function renderAssignments(container) {
    const [{ requests }, { technicians }] = await Promise.all([
      Api.get('/api/admin/requests'),
      Api.get('/api/admin/technicians')
    ]);
    const activeTechs = technicians.filter((t) => t.status === 'active' && t.is_active);
    const activeRequests = requests.filter((r) => r.approval_status !== 'rejected' && !['completed', 'delivered'].includes(r.service_status));

    container.innerHTML = `
      <div class="card">
        <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('admin.technicianWorkload'))}</h2></div>
        <div class="kpi-grid" style="margin-bottom:0;">
          ${activeTechs.map((t) => `
            <div class="kpi-card">
              <div class="kpi-label">${escapeHtml(t.full_name)}</div>
              <div class="kpi-value">${t.active_jobs} <small style="font-size:13px;font-weight:500;color:var(--text-muted);">${escapeHtml(I18n.t('admin.activeJobs'))}</small></div>
              <div class="hint-text" style="margin-top:4px;">${escapeHtml(t.specialty)}</div>
            </div>
          `).join('')}
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('admin.unassignedQueue'))}</h2></div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(I18n.t('public.trackingNumber'))}</th>
                <th>${escapeHtml(I18n.t('admin.customer'))}</th>
                <th>${escapeHtml(I18n.t('public.device'))}</th>
                <th>${escapeHtml(I18n.t('admin.status'))}</th>
                <th>${escapeHtml(I18n.t('admin.selectTechnician'))}</th>
                <th>${escapeHtml(I18n.t('admin.priority'))}</th>
                <th>${escapeHtml(I18n.t('app.actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${activeRequests.length ? activeRequests.map((r) => `
                <tr data-assign-row="${r.id}">
                  <td><strong>${escapeHtml(r.tracking_number)}</strong></td>
                  <td>${escapeHtml(r.customer_name)}</td>
                  <td>${escapeHtml(`${r.brand} ${r.model}`)}</td>
                  <td>${renderBadge('statuses', r.service_status)}</td>
                  <td>
                    <select class="form-control" data-assign-tech>
                      <option value="">${escapeHtml(I18n.t('admin.selectTechnician'))}</option>
                      ${activeTechs.map((t) => `<option value="${t.id}" ${t.id === r.technician_id ? 'selected' : ''}>${escapeHtml(t.full_name)}</option>`).join('')}
                    </select>
                  </td>
                  <td>
                    <select class="form-control" data-assign-prio>
                      ${PRIORITIES.map((p) => `<option value="${p}" ${p === r.priority ? 'selected' : ''}>${escapeHtml(I18n.t(`priorities.${p}`))}</option>`).join('')}
                    </select>
                  </td>
                  <td><button type="button" class="btn btn-primary btn-sm" data-assign-btn="${r.id}">${escapeHtml(I18n.t('admin.assignNow'))}</button></td>
                </tr>
              `).join('') : `<tr><td colspan="7">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-assign-btn]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.getAttribute('data-assign-btn'));
        const row = container.querySelector(`[data-assign-row="${id}"]`);
        const techId = Number(row.querySelector('[data-assign-tech]').value);
        const prio = row.querySelector('[data-assign-prio]').value;
        if (!techId) {
          showToast(I18n.t('errors.INVALID_TECHNICIAN'), 'error');
          return;
        }
        try {
          await Api.put(`/api/admin/requests/${id}/assign`, { technician_id: techId, priority: prio });
          showToast(I18n.t('app.savedSuccess'), 'success');
          renderAssignments(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  async function renderDevices(container) {
    const qs = new URLSearchParams();
    if (devFilters.search) qs.set('search', devFilters.search);
    if (devFilters.type) qs.set('device_type', devFilters.type);

    const { devices } = await Api.get(`/api/admin/devices?${qs.toString()}`);

    container.innerHTML = `
      <div class="card">
        <div class="toolbar">
          <input type="text" class="form-control" data-dev-search value="${escapeHtml(devFilters.search)}" placeholder="${escapeHtml(I18n.t('app.search'))}" />
          <select class="form-control" data-dev-type>
            <option value="">${escapeHtml(I18n.t('admin.deviceType'))}: ${escapeHtml(I18n.t('app.all'))}</option>
            ${DEVICE_TYPES.map((dt) => `<option value="${dt}" ${devFilters.type === dt ? 'selected' : ''}>${escapeHtml(I18n.t(`deviceTypes.${dt}`))}</option>`).join('')}
          </select>
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(I18n.t('admin.deviceType'))}</th>
                <th>${escapeHtml(I18n.t('admin.brand'))}</th>
                <th>${escapeHtml(I18n.t('admin.model'))}</th>
                <th>${escapeHtml(I18n.t('admin.serialNumber'))}</th>
                <th>${escapeHtml(I18n.t('admin.customer'))}</th>
                <th>${escapeHtml(I18n.t('admin.requestCount'))}</th>
                <th>${escapeHtml(I18n.t('admin.status'))}</th>
                <th>${escapeHtml(I18n.t('app.actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${devices.length ? devices.map((d) => `
                <tr>
                  <td>${escapeHtml(I18n.t(`deviceTypes.${d.device_type}`))}</td>
                  <td>${escapeHtml(d.brand)}</td>
                  <td><strong>${escapeHtml(d.model)}</strong></td>
                  <td>${escapeHtml(d.serial_number || '—')}</td>
                  <td>${escapeHtml(d.customer_name)}</td>
                  <td>${d.request_count}</td>
                  <td>${d.latest_status ? renderBadge('statuses', d.latest_status) : '—'}</td>
                  <td><button type="button" class="btn btn-primary btn-sm" data-edit-dev="${d.id}">${escapeHtml(I18n.t('app.edit'))}</button></td>
                </tr>
              `).join('') : `<tr><td colspan="8">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    bindLiveSearch(container, '[data-dev-search]', devFilters.search, async (next) => {
      devFilters.search = next;
      await renderDevices(container);
      const inp = container.querySelector('[data-dev-search]');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    });
    container.querySelector('[data-dev-type]').addEventListener('change', (e) => {
      devFilters.type = e.target.value;
      renderDevices(container);
    });

    container.querySelectorAll('[data-edit-dev]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const dev = devices.find((x) => x.id === Number(btn.getAttribute('data-edit-dev')));
        if (!dev) return;
        openModal(I18n.t('admin.editDevice'), `
          <form data-edit-dev-form>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('admin.deviceType'))}</label>
              <select name="device_type" class="form-control" required>
                ${DEVICE_TYPES.map((dt) => `<option value="${dt}" ${dt === dev.device_type ? 'selected' : ''}>${escapeHtml(I18n.t(`deviceTypes.${dt}`))}</option>`).join('')}
              </select>
            </div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('admin.brand'))}</label><input name="brand" class="form-control" value="${escapeHtml(dev.brand)}" required /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('admin.model'))}</label><input name="model" class="form-control" value="${escapeHtml(dev.model)}" required /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('admin.serialNumber'))}</label><input name="serial_number" class="form-control" value="${escapeHtml(dev.serial_number || '')}" /></div>
            <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('app.save'))}</button>
          </form>
        `, (mb) => {
          mb.querySelector('[data-edit-dev-form]').addEventListener('submit', async (e) => {
            e.preventDefault();
            const f = e.target;
            try {
              await Api.put(`/api/admin/devices/${dev.id}`, {
                device_type: f.device_type.value,
                brand: f.brand.value.trim(),
                model: f.model.value.trim(),
                serial_number: f.serial_number.value.trim()
              });
              showToast(I18n.t('app.savedSuccess'), 'success');
              closeModal();
              renderDevices(container);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
      });
    });
  }

  async function renderPayments(container) {
    const { requests, history, summary } = await Api.get('/api/admin/payments');

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card accent">
          <div class="kpi-label">${escapeHtml(I18n.t('admin.paymentSummary.collected'))}</div>
          <div class="kpi-value">${escapeHtml(I18n.formatCurrency(summary.totalCollected))}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(I18n.t('admin.paymentSummary.expected'))}</div>
          <div class="kpi-value">${escapeHtml(I18n.formatCurrency(summary.totalExpected))}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(I18n.t('admin.paymentSummary.outstanding'))}</div>
          <div class="kpi-value">${escapeHtml(I18n.formatCurrency(summary.outstanding))}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('admin.menu.payments'))}</h2></div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(I18n.t('public.trackingNumber'))}</th>
                <th>${escapeHtml(I18n.t('admin.customer'))}</th>
                <th>${escapeHtml(I18n.t('public.estimatedFee'))}</th>
                <th>${escapeHtml(I18n.t('public.finalFee'))}</th>
                <th>${escapeHtml(I18n.t('admin.paidAmount'))}</th>
                <th>${escapeHtml(I18n.t('payment.remainingToPay'))}</th>
                <th>${escapeHtml(I18n.t('public.paymentStatus'))}</th>
                <th>${escapeHtml(I18n.t('app.actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${requests.length ? requests.map((r) => `
                <tr>
                  <td><strong>${escapeHtml(r.tracking_number)}</strong></td>
                  <td>${escapeHtml(r.customer_name)}</td>
                  <td>${escapeHtml(I18n.formatCurrency(r.estimated_fee))}</td>
                  <td>${escapeHtml(I18n.formatCurrency(r.final_fee))}</td>
                  <td>${escapeHtml(I18n.formatCurrency(r.paid_amount))}</td>
                  <td><strong>${escapeHtml(I18n.formatCurrency(r.approval_status === 'rejected' ? 0 : (r.remaining_amount ?? 0)))}</strong></td>
                  <td>${renderBadge('paymentStatuses', r.payment_status)}</td>
                  <td class="actions-cell"><button type="button" class="btn btn-primary btn-sm" data-pay-req="${r.id}">${escapeHtml(I18n.t('admin.recordPayment'))}</button></td>
                </tr>
              `).join('') : `<tr><td colspan="8">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>

      <div class="card">
        <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('admin.paymentHistory'))}</h2></div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(I18n.t('public.trackingNumber'))}</th>
                <th>${escapeHtml(I18n.t('admin.customer'))}</th>
                <th>${escapeHtml(I18n.t('admin.amount'))}</th>
                <th>${escapeHtml(I18n.t('public.paymentStatus'))}</th>
                <th>${escapeHtml(I18n.t('admin.paymentMethod'))}</th>
                <th>${escapeHtml(I18n.t('admin.paidAt'))}</th>
                <th>${escapeHtml(I18n.t('admin.recordedBy'))}</th>
                <th>${escapeHtml(I18n.t('admin.techNotes'))}</th>
              </tr>
            </thead>
            <tbody>
              ${history.length ? history.map((p) => `
                <tr>
                  <td><strong>${escapeHtml(p.tracking_number)}</strong></td>
                  <td>${escapeHtml(p.customer_name)}</td>
                  <td>${escapeHtml(I18n.formatCurrency(p.amount))}</td>
                  <td>${renderBadge('paymentStatuses', p.payment_status)}</td>
                  <td>${formatPaymentMethodLabel(p)}</td>
                  <td>${escapeHtml(p.paid_at ? I18n.formatDate(p.paid_at) : I18n.formatDate(p.created_at))}</td>
                  <td>${escapeHtml(p.recorded_by_name || '—')}</td>
                  <td>${escapeHtml(p.notes || '—')}</td>
                </tr>
              `).join('') : `<tr><td colspan="8">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelectorAll('[data-pay-req]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const req = requests.find((x) => x.id === Number(btn.getAttribute('data-pay-req')));
        if (!req) return;
        const suggestedFee = req.final_fee > 0 ? req.final_fee : req.estimated_fee;
        const remaining = Math.max(0, suggestedFee - req.paid_amount);
        openModal(`${I18n.t('admin.recordPayment')} — ${req.tracking_number}`, `
          <div class="payment-summary-strip">
            <div class="detail-box">
              <div class="detail-label">${escapeHtml(I18n.t('payment.totalFee'))}</div>
              <div class="detail-value">${escapeHtml(I18n.formatCurrency(suggestedFee))}</div>
            </div>
            <div class="detail-box">
              <div class="detail-label">${escapeHtml(I18n.t('payment.paidSoFar'))}</div>
              <div class="detail-value">${escapeHtml(I18n.formatCurrency(req.paid_amount))}</div>
            </div>
            <div class="detail-box" style="${remaining > 0 ? 'border-color:var(--blue-600);background:var(--blue-50);' : ''}">
              <div class="detail-label">${escapeHtml(I18n.t('payment.remainingToPay'))}</div>
              <div class="detail-value">${escapeHtml(I18n.formatCurrency(remaining))}</div>
            </div>
          </div>
          <form data-payment-form>
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('public.finalFee'))}</label>
                <input type="number" step="0.01" min="0" name="final_fee" class="form-control" value="${escapeHtml(suggestedFee)}" required />
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('admin.amount'))}</label>
                <input type="number" step="0.01" min="0" name="amount" class="form-control" value="${escapeHtml(Math.max(0, suggestedFee - req.paid_amount))}" required />
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('public.paymentStatus'))}</label>
                <select name="payment_status" class="form-control">
                  ${PAYMENT_STATUSES.map((ps) => `<option value="${ps}" ${ps === 'paid' ? 'selected' : ''}>${escapeHtml(I18n.t(`paymentStatuses.${ps}`))}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('admin.paymentMethod'))}</label>
                <select name="payment_method" class="form-control">
                  ${PAYMENT_METHODS.map((pm) => `<option value="${pm}">${escapeHtml(I18n.t(`paymentMethods.${pm}`))}</option>`).join('')}
                </select>
              </div>
              <div class="form-group full">
                <label class="form-label">${escapeHtml(I18n.t('admin.techNotes'))}</label>
                <textarea name="notes" class="form-control" rows="2"></textarea>
              </div>
            </div>
            <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('app.save'))}</button>
          </form>
        `, (mb) => {
          mb.querySelector('[data-payment-form]').addEventListener('submit', async (e) => {
            e.preventDefault();
            const f = e.target;
            try {
              await Api.post('/api/admin/payments', {
                service_request_id: req.id,
                final_fee: f.final_fee.value,
                amount: f.amount.value,
                payment_status: f.payment_status.value,
                payment_method: f.payment_method.value,
                notes: f.notes.value.trim()
              });
              showToast(I18n.t('app.savedSuccess'), 'success');
              closeModal();
              renderPayments(container);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
      });
    });
  }

  async function renderReports(container) {
    const data = await Api.get('/api/admin/reports');
    const totalStatusCount = data.statusBreakdown.reduce((s, r) => s + r.count, 0) || 1;
    const totalDevCount = data.deviceBreakdown.reduce((s, r) => s + r.count, 0) || 1;

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${escapeHtml(I18n.t('admin.menu.reports'))}</h2>
          <button type="button" class="btn btn-accent btn-sm" data-export-csv>${escapeHtml(I18n.t('admin.reports.exportCsv'))}</button>
        </div>
        <div class="grid-2">
          <div>
            <h4 style="margin:0 0 12px;color:var(--navy-900);">${escapeHtml(I18n.t('admin.reports.statusDistribution'))}</h4>
            ${SERVICE_STEPS.map((st) => {
              const row = data.statusBreakdown.find((x) => x.service_status === st);
              const count = row ? row.count : 0;
              const pct = Math.round((count / totalStatusCount) * 100);
              return `
                <div class="bar-row">
                  <div class="bar-row-head"><span>${escapeHtml(I18n.t(`statuses.${st}`))}</span><span>${count} (${pct}%)</span></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${pct}%;"></div></div>
                </div>
              `;
            }).join('')}
          </div>
          <div>
            <h4 style="margin:0 0 12px;color:var(--navy-900);">${escapeHtml(I18n.t('admin.reports.deviceDistribution'))}</h4>
            ${data.deviceBreakdown.map((d) => {
              const pct = Math.round((d.count / totalDevCount) * 100);
              return `
                <div class="bar-row">
                  <div class="bar-row-head"><span>${escapeHtml(I18n.t(`deviceTypes.${d.device_type}`))}</span><span>${d.count} (${pct}%)</span></div>
                  <div class="bar-track"><div class="bar-fill" style="width:${pct}%;background:var(--blue-600);"></div></div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('admin.reports.techPerformance'))}</h2></div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>${escapeHtml(I18n.t('admin.technician'))}</th>
                  <th>${escapeHtml(I18n.t('admin.reports.totalAssigned'))}</th>
                  <th>${escapeHtml(I18n.t('admin.reports.completed'))}</th>
                  <th>${escapeHtml(I18n.t('admin.reports.completionRate'))}</th>
                  <th>${escapeHtml(I18n.t('review.avgRating'))}</th>
                  <th>${escapeHtml(I18n.t('admin.reports.generatedValue'))}</th>
                </tr>
              </thead>
              <tbody>
                ${data.technicianPerformance.map((tp) => {
                  const rate = tp.total_assigned ? Math.round((tp.completed_count / tp.total_assigned) * 100) : 0;
                  return `
                    <tr>
                      <td><strong>${escapeHtml(tp.full_name)}</strong></td>
                      <td>${tp.total_assigned}</td>
                      <td>${tp.completed_count}</td>
                      <td>${rate}%</td>
                      <td>${tp.avg_rating ? `${renderStars(Math.round(tp.avg_rating))} (${tp.avg_rating})` : '—'}</td>
                      <td>${escapeHtml(I18n.formatCurrency(tp.generated_value))}</td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('admin.reports.monthlyRevenue'))}</h2></div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>${escapeHtml(I18n.t('admin.date'))}</th>
                  <th>${escapeHtml(I18n.t('admin.requestCount'))}</th>
                  <th>${escapeHtml(I18n.t('admin.kpi.totalRevenue'))}</th>
                </tr>
              </thead>
              <tbody>
                ${data.monthlyRevenue.length ? data.monthlyRevenue.map((m) => `
                  <tr>
                    <td><strong>${escapeHtml(m.month)}</strong></td>
                    <td>${m.payment_count}</td>
                    <td>${escapeHtml(I18n.formatCurrency(m.revenue))}</td>
                  </tr>
                `).join('') : `<tr><td colspan="3">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    container.querySelector('[data-export-csv]').addEventListener('click', () => {
      const headers = ['Tracking', 'Customer', 'Device', 'Technician', 'Status', 'Fee', 'Paid', 'PaymentStatus', 'Date'];
      const lines = [headers.join(',')];
      for (const r of data.exportRows) {
        const vals = [
          r.tracking_number,
          r.customer_name,
          `${r.brand} ${r.model}`,
          r.technician_name || '',
          I18n.t(`statuses.${r.service_status}`),
          r.final_fee > 0 ? r.final_fee : r.estimated_fee,
          r.paid_amount,
          I18n.t(`paymentStatuses.${r.payment_status}`),
          r.created_at
        ].map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`);
        lines.push(vals.join(','));
      }
      const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fixpro-report-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    });
  }

  async function renderSettings(container, user) {
    const { settings } = await Api.get('/api/admin/settings');

    container.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('admin.settings.companyInfo'))}</h2></div>
          <form data-settings-form>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('admin.settings.companyName'))}</label><input name="company_name" class="form-control" value="${escapeHtml(settings.company_name || '')}" required /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('admin.settings.supportEmail'))}</label><input type="email" name="support_email" class="form-control" value="${escapeHtml(settings.support_email || '')}" /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('admin.settings.supportPhone'))}</label><input name="support_phone" class="form-control" value="${escapeHtml(settings.support_phone || '')}" /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('admin.settings.address'))}</label><input name="address" class="form-control" value="${escapeHtml(settings.address || '')}" /></div>
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('admin.settings.currency'))}</label>
                <select name="currency" class="form-control">
                  ${['TRY', 'EUR', 'USD'].map((c) => `<option value="${c}" ${settings.currency === c ? 'selected' : ''}>${c}</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('admin.settings.diagnosticFee'))}</label>
                <input type="number" step="0.01" min="0" name="diagnostic_fee" class="form-control" value="${escapeHtml(settings.diagnostic_fee || '0')}" />
              </div>
            </div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('admin.settings.workingHours'))}</label><input name="working_hours" class="form-control" value="${escapeHtml(settings.working_hours || '')}" /></div>
            <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('app.save'))}</button>
          </form>
        </div>

        <div>
          <div class="card">
            <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('customer.profileTitle'))}</h2></div>
            <form data-admin-profile-form>
              <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('auth.fullName'))}</label><input name="full_name" class="form-control" value="${escapeHtml(user.full_name)}" required minlength="2" /></div>
              <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('auth.phone'))}</label><input name="phone" class="form-control" value="${escapeHtml(user.phone || '')}" /></div>
              <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('app.save'))}</button>
            </form>
          </div>

          <div class="card">
            <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('customer.passwordTitle'))}</h2></div>
            <form data-admin-pw-form>
              <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('customer.currentPassword'))}</label><input type="password" name="current_password" class="form-control" required /></div>
              <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('customer.newPassword'))}</label><input type="password" name="new_password" class="form-control" required minlength="6" /></div>
              <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('customer.changePassword'))}</button>
            </form>
          </div>
        </div>
      </div>
    `;

    container.querySelector('[data-settings-form]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        const res = await Api.put('/api/admin/settings', {
          company_name: f.company_name.value.trim(),
          support_email: f.support_email.value.trim(),
          support_phone: f.support_phone.value.trim(),
          address: f.address.value.trim(),
          currency: f.currency.value,
          diagnostic_fee: f.diagnostic_fee.value,
          working_hours: f.working_hours.value.trim()
        });
        I18n.setCurrency(res.settings.currency);
        if (window.App.setSettings) window.App.setSettings(res.settings);
        showToast(I18n.t('app.savedSuccess'), 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('[data-admin-profile-form]').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        const res = await Api.put('/api/auth/profile', {
          full_name: e.target.full_name.value.trim(),
          phone: e.target.phone.value.trim()
        });
        window.App.setUser(res.user);
        showToast(I18n.t('app.savedSuccess'), 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('[data-admin-pw-form]').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await Api.put('/api/auth/password', {
          current_password: e.target.current_password.value,
          new_password: e.target.new_password.value
        });
        e.target.reset();
        showToast(I18n.t('customer.passwordChanged'), 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  async function renderInventory(container) {
    const { parts } = await Api.get('/api/admin/inventory');

    const openPartModal = (part) => {
      const isEdit = Boolean(part);
      openModal(isEdit ? I18n.t('inventory.editPart') : I18n.t('inventory.addPart'), `
        <form data-part-form>
          <div class="form-grid">
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('inventory.sku'))}</label><input name="sku" class="form-control" value="${escapeHtml(part?.sku || '')}" required /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('inventory.name'))}</label><input name="name" class="form-control" value="${escapeHtml(part?.name || '')}" required /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('inventory.stockQty'))}</label><input type="number" min="0" name="stock_qty" class="form-control" value="${escapeHtml(part?.stock_qty ?? 5)}" required /></div>
            <div class="form-group"><label class="form-label">${escapeHtml(I18n.t('inventory.minStock'))}</label><input type="number" min="0" name="min_stock" class="form-control" value="${escapeHtml(part?.min_stock ?? 3)}" required /></div>
            <div class="form-group full"><label class="form-label">${escapeHtml(I18n.t('inventory.unitPrice'))}</label><input type="number" step="0.01" min="0" name="unit_price" class="form-control" value="${escapeHtml(part?.unit_price ?? 0)}" required /></div>
          </div>
          <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('app.save'))}</button>
        </form>
      `, (mb) => {
        mb.querySelector('[data-part-form]').addEventListener('submit', async (e) => {
          e.preventDefault();
          const f = e.target;
          const payload = {
            sku: f.sku.value.trim().toUpperCase(),
            name: f.name.value.trim(),
            stock_qty: Number(f.stock_qty.value),
            min_stock: Number(f.min_stock.value),
            unit_price: Number(f.unit_price.value)
          };
          try {
            if (isEdit) await Api.put(`/api/admin/inventory/${part.id}`, payload);
            else await Api.post('/api/admin/inventory', payload);
            showToast(I18n.t(isEdit ? 'app.savedSuccess' : 'app.createdSuccess'), 'success');
            closeModal();
            renderInventory(container);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    };

    container.innerHTML = `
      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${escapeHtml(I18n.t('admin.menu.inventory'))}</h2>
          <button type="button" class="btn btn-accent btn-sm" data-add-part>${escapeHtml(I18n.t('inventory.addPart'))}</button>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(I18n.t('inventory.sku'))}</th>
                <th>${escapeHtml(I18n.t('inventory.name'))}</th>
                <th>${escapeHtml(I18n.t('inventory.stockQty'))}</th>
                <th>${escapeHtml(I18n.t('inventory.minStock'))}</th>
                <th>${escapeHtml(I18n.t('inventory.unitPrice'))}</th>
                <th>${escapeHtml(I18n.t('admin.status'))}</th>
                <th>${escapeHtml(I18n.t('app.actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${parts.length ? parts.map((p) => {
                const isLow = p.stock_qty <= p.min_stock;
                return `
                  <tr>
                    <td><strong>${escapeHtml(p.sku)}</strong></td>
                    <td>${escapeHtml(p.name)}</td>
                    <td><strong>${p.stock_qty}</strong></td>
                    <td>${p.min_stock}</td>
                    <td>${escapeHtml(I18n.formatCurrency(p.unit_price))}</td>
                    <td><span class="badge ${isLow ? 'badge-rejected' : 'badge-accepted'}">${escapeHtml(I18n.t(isLow ? 'inventory.lowStock' : 'inventory.inStock'))}</span></td>
                    <td class="actions-cell">
                      <div class="actions-wrap">
                        <button type="button" class="btn btn-primary btn-sm" data-edit-part="${p.id}">${escapeHtml(I18n.t('app.edit'))}</button>
                        <button type="button" class="btn btn-danger btn-sm" data-del-part="${p.id}">${escapeHtml(I18n.t('app.delete'))}</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join('') : `<tr><td colspan="7">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('[data-add-part]')?.addEventListener('click', () => openPartModal(null));
    container.querySelectorAll('[data-edit-part]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pt = parts.find((x) => x.id === Number(btn.getAttribute('data-edit-part')));
        if (pt) openPartModal(pt);
      });
    });
    container.querySelectorAll('[data-del-part]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!window.confirm(I18n.t('app.confirmDelete'))) return;
        try {
          await Api.del(`/api/admin/inventory/${Number(btn.getAttribute('data-del-part'))}`);
          showToast(I18n.t('app.deletedSuccess'), 'success');
          renderInventory(container);
        } catch (err) {
          showToast(err.message, 'error');
        }
      });
    });
  }

  async function render(section, user) {
    const valid = ['overview', 'requests', 'customers', 'technicians', 'assignments', 'devices', 'inventory', 'payments', 'reports', 'settings'];
    const active = valid.includes(section) ? section : 'overview';
    const badges = await Api.get('/api/admin/badges').catch(() => ({}));
    const menuItems = getMenuItems(badges);
    const current = menuItems.find((m) => m.id === active);

    const root = document.getElementById('app');
    root.innerHTML = renderPanelShell({
      role: 'admin',
      menuItems,
      activeSection: active,
      title: current ? current.label : '',
      user,
      contentHtml: `<div id="admin-section-body"><p>${escapeHtml(I18n.t('app.loading'))}</p></div>`
    });

    bindPanelShellEvents((nextSection) => {
      window.App.navigate(`/admin/${nextSection}`);
    });

    const body = document.getElementById('admin-section-body');
    try {
      if (active === 'overview') await renderOverview(body);
      else if (active === 'requests') await renderRequests(body);
      else if (active === 'customers') await renderCustomers(body);
      else if (active === 'technicians') await renderTechnicians(body);
      else if (active === 'assignments') await renderAssignments(body);
      else if (active === 'devices') await renderDevices(body);
      else if (active === 'inventory') await renderInventory(body);
      else if (active === 'payments') await renderPayments(body);
      else if (active === 'reports') await renderReports(body);
      else if (active === 'settings') await renderSettings(body, user);
    } catch (err) {
      body.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  }

  window.AdminViews = { render };
})();
