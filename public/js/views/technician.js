(function () {
  const {
    SERVICE_STEPS,
    CHECKLIST_KEYS,
    escapeHtml,
    renderBadge,
    renderStepper,
    renderTimeline,
    renderPhotoGallery,
    bindPhotoPreviews,
    openPrintableSlip,
    openQrLabelModal,
    renderItemsTable,
    renderMessagesThread,
    renderPriorRecordsAlert,
    openModal,
    closeModal,
    showToast,
    renderPanelShell,
    bindPanelShellEvents
  } = UI;

  let statusFilter = '';

  function getMenuItems() {
    return [
      { id: 'jobs', label: I18n.t('technician.menu.jobs') },
      { id: 'completed', label: I18n.t('technician.menu.completed') },
      { id: 'profile', label: I18n.t('technician.menu.profile') }
    ];
  }

  async function openJobModal(jobId, onUpdated) {
    try {
      const { job, history, items, messages, priorRecords, parts } = await Api.get(`/api/technician/jobs/${jobId}`);
      const cl = job.checklist || {};
      openModal(`${I18n.t('technician.jobDetail')} — ${job.tracking_number}`, `
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" data-qr-label>${escapeHtml(I18n.t('qr.printLabel'))}</button>
          <button type="button" class="btn btn-outline btn-sm" data-print-slip>${escapeHtml(I18n.t('slip.printBtn'))}</button>
        </div>
        ${renderPriorRecordsAlert(priorRecords)}
        ${renderStepper(job.service_status, job.approval_status)}

        <div class="detail-grid">
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('technician.customerInfo'))}</div>
            <div class="detail-value">${escapeHtml(job.customer_name)}</div>
            <div class="hint-text" style="margin-top:2px;">${escapeHtml(job.customer_phone || '—')} · ${escapeHtml(job.customer_email || '')}</div>
            ${job.customer_address ? `<div class="hint-text" style="margin-top:2px;">${escapeHtml(job.customer_address)}</div>` : ''}
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('technician.deviceInfo'))}</div>
            <div class="detail-value">${escapeHtml(`${job.brand} ${job.model}`)}</div>
            <div class="hint-text" style="margin-top:2px;">${escapeHtml(I18n.t(`deviceTypes.${job.device_type}`))} · ${escapeHtml(job.serial_number || '—')}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('quote.title'))}</div>
            <div class="detail-value">${renderBadge('quote', job.quote_approval || 'none')}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('delivery.method'))}</div>
            <div class="detail-value">${escapeHtml(I18n.t(`delivery.${job.delivery_method || 'dropoff'}`))}</div>
            ${job.delivery_method === 'cargo' && (job.cargo_company || job.cargo_tracking_no)
              ? `<div class="hint-text" style="margin-top:2px;">${escapeHtml(`${job.cargo_company || ''} ${job.cargo_tracking_no || ''}`.trim())}</div>`
              : ''}
          </div>
        </div>

        <div class="detail-box" style="margin-bottom:14px;">
          <div class="detail-label">${escapeHtml(I18n.t('technician.issueDescription'))}</div>
          <div style="margin-top:4px;">${escapeHtml(job.issue_description)}</div>
        </div>

        <div class="grid-2" style="margin-bottom:14px;">
          <div>
            <h4 style="margin:0 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('checklist.beforePhotos'))}</h4>
            ${renderPhotoGallery(job.photos)}
          </div>
          <div>
            <h4 style="margin:0 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('checklist.afterPhotos'))}</h4>
            ${renderPhotoGallery(job.repair_photos)}
            <form data-repair-photo-form style="margin-top:8px;display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
              <input type="file" name="photos" class="form-control" style="max-width:220px;" accept="image/jpeg,image/png,image/webp" multiple required />
              <button type="submit" class="btn btn-outline btn-sm">${escapeHtml(I18n.t('checklist.uploadAfterPhotos'))}</button>
            </form>
          </div>
        </div>

        <h4 style="margin:14px 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('items.title'))}</h4>
        ${renderItemsTable(items, true)}
        <form data-tech-item-form style="margin-top:10px;">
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

        <form data-tech-status-form style="margin-top:18px;padding-top:14px;border-top:1px solid var(--border);">
          <h4 style="margin:0 0 10px;color:var(--navy-900);">${escapeHtml(I18n.t('technician.updateStatusTitle'))}</h4>
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('admin.status'))}</label>
              <select name="service_status" class="form-control" required>
                ${SERVICE_STEPS.map((st) => `
                  <option value="${st}" ${st === job.service_status ? 'selected' : ''}>${escapeHtml(I18n.t(`statuses.${st}`))}</option>
                `).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('public.estimatedFee'))}</label>
              <input type="number" step="0.01" min="0" name="estimated_fee" class="form-control" value="${escapeHtml(job.estimated_fee)}" />
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('checklist.estimatedDelivery'))}</label>
              <input type="date" name="estimated_delivery" class="form-control" value="${escapeHtml(job.estimated_delivery || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('checklist.warrantyMonths'))}</label>
              <input type="number" min="0" max="36" name="warranty_months" class="form-control" value="${escapeHtml(job.warranty_months ?? 3)}" />
            </div>
            <div class="form-group full">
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
            <div class="form-group full">
              <label class="form-label">${escapeHtml(I18n.t('admin.statusNote'))}</label>
              <textarea name="note" class="form-control" rows="2" placeholder="${escapeHtml(I18n.t('technician.workNotePlaceholder'))}"></textarea>
            </div>
          </div>
          <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('app.update'))}</button>
        </form>

        <h4 style="margin:18px 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('messages.title'))}</h4>
        ${renderMessagesThread(messages, 'technician')}

        <h4 style="margin:18px 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('public.historyTitle'))}</h4>
        ${renderTimeline(history)}
      `, (modalBody) => {
        bindPhotoPreviews(modalBody);
        modalBody.querySelector('[data-qr-label]')?.addEventListener('click', () => openQrLabelModal(job));
        modalBody.querySelector('[data-print-slip]')?.addEventListener('click', () => openPrintableSlip(job));

        modalBody.querySelector('[data-repair-photo-form]')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const fd = new FormData(e.target);
          try {
            await Api.post(`/api/technician/jobs/${jobId}/repair-photos`, fd);
            showToast(I18n.t('app.savedSuccess'), 'success');
            closeModal();
            openJobModal(jobId, onUpdated);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        const itemForm = modalBody.querySelector('[data-tech-item-form]');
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
            await Api.post(`/api/technician/jobs/${jobId}/items`, {
              part_id: f.part_id?.value ? Number(f.part_id.value) : null,
              item_type: f.item_type.value,
              description: f.description.value.trim(),
              quantity: f.quantity.value,
              unit_price: f.unit_price.value
            });
            showToast(I18n.t('app.savedSuccess'), 'success');
            closeModal();
            onUpdated && onUpdated();
            openJobModal(jobId, onUpdated);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        modalBody.querySelectorAll('[data-del-item]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            try {
              await Api.del(`/api/technician/jobs/${jobId}/items/${Number(btn.getAttribute('data-del-item'))}`);
              closeModal();
              onUpdated && onUpdated();
              openJobModal(jobId, onUpdated);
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
            await Api.post(`/api/technician/jobs/${jobId}/messages`, { message: msg });
            closeModal();
            openJobModal(jobId, onUpdated);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });

        modalBody.querySelector('[data-tech-status-form]').addEventListener('submit', async (e) => {
          e.preventDefault();
          const f = e.target;
          const checklist = {};
          CHECKLIST_KEYS.forEach((k) => { checklist[k] = Boolean(f[`cl_${k}`]?.checked); });
          try {
            await Api.put(`/api/technician/jobs/${jobId}/status`, {
              service_status: f.service_status.value,
              estimated_fee: f.estimated_fee.value,
              estimated_delivery: f.estimated_delivery.value,
              warranty_months: f.warranty_months.value,
              checklist,
              note: f.note.value.trim()
            });
            showToast(I18n.t('app.savedSuccess'), 'success');
            closeModal();
            if (typeof onUpdated === 'function') onUpdated();
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function renderJobsSection(container, onlyCompleted = false) {
    const query = !onlyCompleted && statusFilter ? `?status=${encodeURIComponent(statusFilter)}` : '';
    const { jobs, stats } = await Api.get(`/api/technician/jobs${query}`);
    const visibleJobs = onlyCompleted
      ? jobs.filter((j) => ['completed', 'delivered'].includes(j.service_status))
      : jobs;

    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(I18n.t('technician.kpi.total'))}</div>
          <div class="kpi-value">${stats.total}</div>
        </div>
        <div class="kpi-card accent">
          <div class="kpi-label">${escapeHtml(I18n.t('technician.kpi.active'))}</div>
          <div class="kpi-value">${stats.active}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(I18n.t('technician.kpi.waitingParts'))}</div>
          <div class="kpi-value">${stats.waitingParts}</div>
        </div>
        <div class="kpi-card accent">
          <div class="kpi-label">${escapeHtml(I18n.t('technician.kpi.completed'))}</div>
          <div class="kpi-value">${stats.completed}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${escapeHtml(onlyCompleted ? I18n.t('technician.menu.completed') : I18n.t('technician.menu.jobs'))}</h2>
          ${!onlyCompleted ? `
            <select class="form-control" data-tech-status-filter style="width:auto;min-width:190px;">
              <option value="">${escapeHtml(I18n.t('app.all'))}</option>
              ${SERVICE_STEPS.map((st) => `
                <option value="${st}" ${statusFilter === st ? 'selected' : ''}>${escapeHtml(I18n.t(`statuses.${st}`))}</option>
              `).join('')}
            </select>
          ` : ''}
        </div>

        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(I18n.t('public.trackingNumber'))}</th>
                <th>${escapeHtml(I18n.t('admin.customer'))}</th>
                <th>${escapeHtml(I18n.t('public.device'))}</th>
                <th>${escapeHtml(I18n.t('admin.priority'))}</th>
                <th>${escapeHtml(I18n.t('admin.status'))}</th>
                <th>${escapeHtml(I18n.t('public.updatedAt'))}</th>
                <th>${escapeHtml(I18n.t('app.actions'))}</th>
              </tr>
            </thead>
            <tbody>
              ${visibleJobs.length ? visibleJobs.map((j) => `
                <tr>
                  <td><strong>${escapeHtml(j.tracking_number)}</strong></td>
                  <td>${escapeHtml(j.customer_name)}<br><small style="color:var(--text-light);">${escapeHtml(j.customer_phone || '')}</small></td>
                  <td>${escapeHtml(`${j.brand} ${j.model}`)}<br><small style="color:var(--text-light);">${escapeHtml(I18n.t(`deviceTypes.${j.device_type}`))}</small></td>
                  <td>${renderBadge('priorities', j.priority)}</td>
                  <td>${renderBadge('statuses', j.service_status)}</td>
                  <td>${escapeHtml(I18n.formatDate(j.updated_at))}</td>
                  <td><button type="button" class="btn btn-primary btn-sm" data-open-job="${j.id}">${escapeHtml(I18n.t('app.view'))}</button></td>
                </tr>
              `).join('') : `<tr><td colspan="7">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    container.querySelector('[data-tech-status-filter]')?.addEventListener('change', (e) => {
      statusFilter = e.target.value;
      renderJobsSection(container, false);
    });

    container.querySelectorAll('[data-open-job]').forEach((btn) => {
      btn.addEventListener('click', () => {
        openJobModal(Number(btn.getAttribute('data-open-job')), () => renderJobsSection(container, onlyCompleted));
      });
    });
  }

  function renderProfileSection(container, user) {
    container.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('customer.profileTitle'))}</h2></div>
          <div class="detail-box" style="margin-bottom:14px;">
            <div class="detail-label">${escapeHtml(I18n.t('technician.specialtyLabel'))}</div>
            <div class="detail-value">${escapeHtml(user.specialty || '—')}</div>
          </div>
          <form data-tech-profile-form>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('auth.fullName'))}</label>
              <input type="text" name="full_name" class="form-control" value="${escapeHtml(user.full_name)}" required minlength="2" />
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('auth.phone'))}</label>
              <input type="text" name="phone" class="form-control" value="${escapeHtml(user.phone || '')}" />
            </div>
            <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('app.save'))}</button>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('customer.passwordTitle'))}</h2></div>
          <form data-tech-password-form>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('customer.currentPassword'))}</label>
              <input type="password" name="current_password" class="form-control" required />
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('customer.newPassword'))}</label>
              <input type="password" name="new_password" class="form-control" required minlength="6" />
            </div>
            <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('customer.changePassword'))}</button>
          </form>
        </div>
      </div>
    `;

    container.querySelector('[data-tech-profile-form]').addEventListener('submit', async (e) => {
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

    container.querySelector('[data-tech-password-form]').addEventListener('submit', async (e) => {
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

  async function render(section, user) {
    const valid = ['jobs', 'completed', 'profile'];
    const active = valid.includes(section) ? section : 'jobs';
    const menuItems = getMenuItems();
    const current = menuItems.find((m) => m.id === active);

    const root = document.getElementById('app');
    root.innerHTML = renderPanelShell({
      role: 'technician',
      menuItems,
      activeSection: active,
      title: current ? current.label : '',
      user,
      contentHtml: `<div id="tech-section-body"><p>${escapeHtml(I18n.t('app.loading'))}</p></div>`
    });

    bindPanelShellEvents((nextSection) => {
      window.App.navigate(`/technician/${nextSection}`);
    });

    const body = document.getElementById('tech-section-body');
    try {
      if (active === 'jobs') await renderJobsSection(body, false);
      else if (active === 'completed') await renderJobsSection(body, true);
      else if (active === 'profile') renderProfileSection(body, user);
    } catch (err) {
      body.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  }

  window.TechnicianViews = { render };
})();
