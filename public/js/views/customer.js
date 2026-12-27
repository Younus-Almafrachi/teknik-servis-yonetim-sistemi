(function () {
  const {
    DEVICE_TYPES,
    escapeHtml,
    renderBadge,
    renderStepper,
    renderTimeline,
    renderPhotoGallery,
    bindPhotoPreviews,
    formatPaymentMethodLabel,
    openPrintableSlip,
    openQrLabelModal,
    renderChecklist,
    renderItemsTable,
    renderMessagesThread,
    renderStars,
    openModal,
    closeModal,
    showToast,
    renderPanelShell,
    bindPanelShellEvents
  } = UI;

  let trackData = null;

  function detectCardBrandClient(digits) {
    if (/^4/.test(digits)) return 'Visa';
    if (/^(5[1-5]|2(2[2-9]|[3-6]\d|7[01]|720))/.test(digits)) return 'Mastercard';
    if (/^9792/.test(digits)) return 'Troy';
    if (/^3[47]/.test(digits)) return 'Amex';
    return '';
  }

  function openCardPaymentModal(req, onPaid) {
    const effectiveFee = req.effective_fee ?? (req.final_fee > 0 ? req.final_fee : req.estimated_fee);
    const remaining = req.remaining_amount ?? Math.max(0, effectiveFee - (req.paid_amount || 0));

    openModal(`${I18n.t('payment.payWithCard')} — ${req.tracking_number}`, `
      <div class="payment-summary-strip">
        <div class="detail-box">
          <div class="detail-label">${escapeHtml(I18n.t('payment.totalFee'))}</div>
          <div class="detail-value">${escapeHtml(I18n.formatCurrency(effectiveFee))}</div>
        </div>
        <div class="detail-box">
          <div class="detail-label">${escapeHtml(I18n.t('payment.paidSoFar'))}</div>
          <div class="detail-value">${escapeHtml(I18n.formatCurrency(req.paid_amount || 0))}</div>
        </div>
        <div class="detail-box" style="border-color:var(--blue-600);background:var(--blue-50);">
          <div class="detail-label">${escapeHtml(I18n.t('payment.remainingToPay'))}</div>
          <div class="detail-value">${escapeHtml(I18n.formatCurrency(remaining))}</div>
        </div>
      </div>

      <div class="alert alert-warning" style="font-size:12.5px;">${escapeHtml(I18n.t('payment.demoNotice'))}</div>
      <div id="card-pay-error"></div>

      <form data-card-pay-form>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label">${escapeHtml(I18n.t('payment.amountToPay'))}</label>
            <input type="number" step="0.01" min="1" max="${escapeHtml(remaining)}" name="amount" class="form-control" value="${escapeHtml(remaining)}" required />
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(I18n.t('payment.cardHolder'))}</label>
            <input type="text" name="card_holder" class="form-control" value="${escapeHtml(req.customer_name || '')}" required minlength="3" />
          </div>
          <div class="form-group full">
            <label class="form-label">${escapeHtml(I18n.t('payment.cardNumber'))} <span data-card-brand-badge class="card-preview-tag" style="display:none;"></span></label>
            <input type="text" name="card_number" class="form-control" inputmode="numeric" maxlength="19" placeholder="4242 4242 4242 4242" required />
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(I18n.t('payment.expiry'))}</label>
            <input type="text" name="expiry" class="form-control" maxlength="5" placeholder="12/28" required />
          </div>
          <div class="form-group">
            <label class="form-label">${escapeHtml(I18n.t('payment.cvv'))}</label>
            <input type="password" name="cvv" class="form-control" inputmode="numeric" maxlength="4" placeholder="123" required />
          </div>
        </div>
        <button type="submit" class="btn btn-accent" style="width:100%;">${escapeHtml(I18n.t('payment.payNow'))}</button>
      </form>
    `, (mb) => {
      const form = mb.querySelector('[data-card-pay-form]');
      const cardInput = form.card_number;
      const expInput = form.expiry;
      const brandBadge = mb.querySelector('[data-card-brand-badge]');

      cardInput.addEventListener('input', () => {
        const digits = cardInput.value.replace(/\D/g, '').slice(0, 16);
        cardInput.value = digits.replace(/(\d{4})(?=\d)/g, '$1 ');
        const brand = detectCardBrandClient(digits);
        if (brand) {
          brandBadge.textContent = brand;
          brandBadge.style.display = 'inline-block';
        } else {
          brandBadge.style.display = 'none';
        }
      });

      expInput.addEventListener('input', () => {
        const digits = expInput.value.replace(/\D/g, '').slice(0, 4);
        expInput.value = digits.length > 2 ? `${digits.slice(0, 2)}/${digits.slice(2)}` : digits;
      });

      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errBox = mb.querySelector('#card-pay-error');
        errBox.innerHTML = '';
        try {
          await Api.post(`/api/customer/requests/${req.id}/pay`, {
            amount: form.amount.value,
            card_holder: form.card_holder.value.trim(),
            card_number: form.card_number.value,
            expiry: form.expiry.value.trim(),
            cvv: form.cvv.value.trim()
          });
          showToast(I18n.t('payment.paymentSuccess'), 'success');
          closeModal();
          onPaid && onPaid();
        } catch (err) {
          errBox.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
        }
      });
    });
  }

  function getMenuItems() {
    return [
      { id: 'requests', label: I18n.t('customer.menu.requests') },
      { id: 'new-request', label: I18n.t('customer.menu.newRequest') },
      { id: 'track', label: I18n.t('customer.menu.track') },
      { id: 'profile', label: I18n.t('customer.menu.profile') }
    ];
  }

  async function openRequestDetailModal(requestId, onRefresh) {
    try {
      const { request, history, payments, items, messages } = await Api.get(`/api/customer/requests/${requestId}`);
      const canPay = request.approval_status !== 'rejected' && request.remaining_amount > 0;
      const canQuote = request.approval_status !== 'rejected' && request.effective_fee > 0 && !['completed', 'delivered'].includes(request.service_status);

      openModal(`${I18n.t('public.trackResultTitle')} — ${request.tracking_number}`, `
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-bottom:10px;flex-wrap:wrap;">
          <button type="button" class="btn btn-outline btn-sm" data-qr-label>${escapeHtml(I18n.t('qr.printLabel'))}</button>
          <button type="button" class="btn btn-outline btn-sm" data-print-slip>${escapeHtml(I18n.t('slip.printBtn'))}</button>
          ${canPay ? `<button type="button" class="btn btn-accent btn-sm" data-modal-pay>${escapeHtml(I18n.t('payment.payWithCard'))}</button>` : ''}
        </div>

        ${renderStepper(request.service_status, request.approval_status)}

        <div class="payment-summary-strip">
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('payment.totalFee'))}</div>
            <div class="detail-value">${escapeHtml(I18n.formatCurrency(request.effective_fee))}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('payment.paidSoFar'))}</div>
            <div class="detail-value">${escapeHtml(I18n.formatCurrency(request.paid_amount))}</div>
          </div>
          <div class="detail-box" style="${request.remaining_amount > 0 ? 'border-color:var(--blue-600);background:var(--blue-50);' : ''}">
            <div class="detail-label">${escapeHtml(I18n.t('payment.remainingToPay'))}</div>
            <div class="detail-value">${escapeHtml(I18n.formatCurrency(request.remaining_amount))}</div>
          </div>
        </div>

        <div class="detail-grid">
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.device'))}</div>
            <div class="detail-value">${escapeHtml(`${request.brand} ${request.model} (${I18n.t(`deviceTypes.${request.device_type}`)})`)}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('admin.serialNumber'))}</div>
            <div class="detail-value">${escapeHtml(request.serial_number || '—')}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.approvalStatus'))}</div>
            <div class="detail-value">${renderBadge('approvals', request.approval_status)}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.assignedTechnician'))}</div>
            <div class="detail-value">${escapeHtml(request.technician_name || I18n.t('public.notAssigned'))}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('public.paymentStatus'))}</div>
            <div class="detail-value">${renderBadge('paymentStatuses', request.payment_status)}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('quote.title'))}</div>
            <div class="detail-value">${renderBadge('quote', request.quote_approval || 'none')}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('checklist.estimatedDelivery'))}</div>
            <div class="detail-value">${escapeHtml(request.estimated_delivery || '—')}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('checklist.warrantyMonths'))}</div>
            <div class="detail-value">${escapeHtml(I18n.t('checklist.warrantyValue', { months: request.warranty_months ?? 3 }))}</div>
          </div>
          <div class="detail-box">
            <div class="detail-label">${escapeHtml(I18n.t('delivery.method'))}</div>
            <div class="detail-value">${escapeHtml(I18n.t(`delivery.${request.delivery_method || 'dropoff'}`))}</div>
            ${request.delivery_method === 'cargo' && (request.cargo_company || request.cargo_tracking_no)
              ? `<div class="hint-text" style="margin-top:2px;">${escapeHtml(`${request.cargo_company || ''} ${request.cargo_tracking_no || ''}`.trim())}</div>`
              : ''}
          </div>
        </div>

        ${canQuote ? `
          <div class="detail-box" style="margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;">
            <div>
              <div class="detail-label">${escapeHtml(I18n.t('quote.title'))}</div>
              <div style="font-weight:600;margin-top:2px;">${escapeHtml(I18n.formatCurrency(request.effective_fee))}</div>
            </div>
            <div style="display:flex;gap:8px;">
              <button type="button" class="btn btn-success btn-sm" data-quote-btn="approved">${escapeHtml(I18n.t('quote.approveBtn'))}</button>
              <button type="button" class="btn btn-danger btn-sm" data-quote-btn="declined">${escapeHtml(I18n.t('quote.declineBtn'))}</button>
            </div>
          </div>
        ` : ''}

        ${request.rejection_reason ? `<div class="alert alert-error"><strong>${escapeHtml(I18n.t('public.rejectionReason'))}:</strong> ${escapeHtml(request.rejection_reason)}</div>` : ''}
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
        ${renderItemsTable(items, false)}

        <h4 style="margin:14px 0 6px;color:var(--navy-900);">${escapeHtml(I18n.t('checklist.title'))}</h4>
        ${renderChecklist(request.checklist)}

        <h4 style="margin:16px 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('messages.title'))}</h4>
        ${renderMessagesThread(messages, 'customer')}

        <h4 style="margin:16px 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('admin.paymentHistory'))}</h4>
        <div class="table-wrap" style="margin-bottom:14px;">
          <table>
            <thead>
              <tr>
                <th>${escapeHtml(I18n.t('admin.amount'))}</th>
                <th>${escapeHtml(I18n.t('public.paymentStatus'))}</th>
                <th>${escapeHtml(I18n.t('admin.paymentMethod'))}</th>
                <th>${escapeHtml(I18n.t('admin.paidAt'))}</th>
              </tr>
            </thead>
            <tbody>
              ${payments && payments.length ? payments.map((p) => `
                <tr>
                  <td>${escapeHtml(I18n.formatCurrency(p.amount))}</td>
                  <td>${renderBadge('paymentStatuses', p.payment_status)}</td>
                  <td>${formatPaymentMethodLabel(p)}</td>
                  <td>${escapeHtml(I18n.formatDate(p.paid_at || p.created_at))}</td>
                </tr>
              `).join('') : `<tr><td colspan="4">${escapeHtml(I18n.t('app.noData'))}</td></tr>`}
            </tbody>
          </table>
        </div>

        <h4 style="margin:16px 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('public.historyTitle'))}</h4>
        ${renderTimeline(history)}

        ${['completed', 'delivered'].includes(request.service_status) ? `
          <form data-review-form style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);">
            <h4 style="margin:0 0 8px;color:var(--navy-900);">${escapeHtml(I18n.t('review.title'))} ${request.rating > 0 ? renderStars(request.rating) : ''}</h4>
            <div class="form-grid">
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('review.ratingLabel'))}</label>
                <select name="rating" class="form-control">
                  ${[5, 4, 3, 2, 1].map((s) => `<option value="${s}" ${(request.rating || 5) === s ? 'selected' : ''}>${'★'.repeat(s)} (${s})</option>`).join('')}
                </select>
              </div>
              <div class="form-group">
                <label class="form-label">${escapeHtml(I18n.t('review.commentLabel'))}</label>
                <input type="text" name="review_comment" class="form-control" value="${escapeHtml(request.review_comment || '')}" />
              </div>
            </div>
            <button type="submit" class="btn btn-primary btn-sm">${escapeHtml(I18n.t('review.submitBtn'))}</button>
          </form>
        ` : ''}
      `, (modalBody) => {
        bindPhotoPreviews(modalBody);
        modalBody.querySelector('[data-qr-label]')?.addEventListener('click', () => openQrLabelModal(request));
        modalBody.querySelector('[data-print-slip]')?.addEventListener('click', () => openPrintableSlip(request));
        modalBody.querySelector('[data-msg-form]')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          const msg = e.target.message.value.trim();
          if (msg.length < 2) return;
          try {
            await Api.post(`/api/customer/requests/${requestId}/messages`, { message: msg });
            closeModal();
            openRequestDetailModal(requestId, onRefresh);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        modalBody.querySelector('[data-modal-pay]')?.addEventListener('click', () => {
          closeModal();
          openCardPaymentModal(request, () => {
            onRefresh && onRefresh();
            openRequestDetailModal(requestId, onRefresh);
          });
        });
        modalBody.querySelector('[data-review-form]')?.addEventListener('submit', async (e) => {
          e.preventDefault();
          try {
            await Api.put(`/api/customer/requests/${requestId}/review`, {
              rating: Number(e.target.rating.value),
              review_comment: e.target.review_comment.value.trim()
            });
            showToast(I18n.t('review.saved'), 'success');
            closeModal();
            onRefresh && onRefresh();
            openRequestDetailModal(requestId, onRefresh);
          } catch (err) {
            showToast(err.message, 'error');
          }
        });
        modalBody.querySelectorAll('[data-quote-btn]').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const decision = btn.getAttribute('data-quote-btn');
            try {
              await Api.put(`/api/customer/requests/${requestId}/quote`, { decision });
              showToast(I18n.t(decision === 'approved' ? 'quote.approvedMsg' : 'quote.declinedMsg'), 'success');
              closeModal();
              onRefresh && onRefresh();
              openRequestDetailModal(requestId, onRefresh);
            } catch (err) {
              showToast(err.message, 'error');
            }
          });
        });
      });
    } catch (err) {
      showToast(err.message, 'error');
    }
  }

  async function renderRequestsSection(container) {
    const { requests, stats } = await Api.get('/api/customer/requests');
    container.innerHTML = `
      <div class="kpi-grid">
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(I18n.t('customer.kpi.total'))}</div>
          <div class="kpi-value">${stats.total}</div>
        </div>
        <div class="kpi-card accent">
          <div class="kpi-label">${escapeHtml(I18n.t('customer.kpi.active'))}</div>
          <div class="kpi-value">${stats.active}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(I18n.t('customer.kpi.completed'))}</div>
          <div class="kpi-value">${stats.completed}</div>
        </div>
        <div class="kpi-card accent">
          <div class="kpi-label">${escapeHtml(I18n.t('customer.kpi.totalPaid'))}</div>
          <div class="kpi-value">${escapeHtml(I18n.formatCurrency(stats.totalPaid))}</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">${escapeHtml(I18n.t('customer.kpi.remaining'))}</div>
          <div class="kpi-value">${escapeHtml(I18n.formatCurrency(stats.remainingBalance || 0))}</div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2 class="card-title">${escapeHtml(I18n.t('customer.menu.requests'))}</h2>
          <button type="button" class="btn btn-accent btn-sm" data-goto-new>${escapeHtml(I18n.t('customer.menu.newRequest'))}</button>
        </div>
        ${requests.length ? `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>${escapeHtml(I18n.t('public.trackingNumber'))}</th>
                  <th>${escapeHtml(I18n.t('public.device'))}</th>
                  <th>${escapeHtml(I18n.t('admin.status'))}</th>
                  <th>${escapeHtml(I18n.t('payment.totalFee'))}</th>
                  <th>${escapeHtml(I18n.t('payment.paidSoFar'))}</th>
                  <th>${escapeHtml(I18n.t('payment.remainingToPay'))}</th>
                  <th>${escapeHtml(I18n.t('public.paymentStatus'))}</th>
                  <th>${escapeHtml(I18n.t('app.actions'))}</th>
                </tr>
              </thead>
              <tbody>
                ${requests.map((r) => `
                  <tr>
                    <td><strong>${escapeHtml(r.tracking_number)}</strong><br><small style="color:var(--text-light);">${escapeHtml(I18n.formatDate(r.created_at, false))}</small></td>
                    <td>${escapeHtml(`${r.brand} ${r.model}`)}<br><small style="color:var(--text-light);">${escapeHtml(I18n.t(`deviceTypes.${r.device_type}`))}</small></td>
                    <td>${renderBadge('statuses', r.service_status)}<br><small>${renderBadge('approvals', r.approval_status)}</small></td>
                    <td>${escapeHtml(I18n.formatCurrency(r.effective_fee))}</td>
                    <td>${escapeHtml(I18n.formatCurrency(r.paid_amount))}</td>
                    <td><strong>${escapeHtml(I18n.formatCurrency(r.approval_status === 'rejected' ? 0 : r.remaining_amount))}</strong></td>
                    <td>${renderBadge('paymentStatuses', r.payment_status)}</td>
                    <td class="actions-cell">
                      <div class="actions-wrap">
                        <button type="button" class="btn btn-outline btn-sm" data-view-req="${r.id}">${escapeHtml(I18n.t('app.view'))}</button>
                        ${r.approval_status !== 'rejected' && r.remaining_amount > 0 ? `<button type="button" class="btn btn-accent btn-sm" data-pay-req="${r.id}">${escapeHtml(I18n.t('payment.payNow'))}</button>` : ''}
                      </div>
                    </td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        ` : `
          <div class="empty-state">
            <h3 style="margin:0 0 6px;color:var(--navy-900);">${escapeHtml(I18n.t('customer.emptyTitle'))}</h3>
            <p style="margin:0 0 14px;">${escapeHtml(I18n.t('customer.emptyDesc'))}</p>
            <button type="button" class="btn btn-primary" data-goto-new>${escapeHtml(I18n.t('customer.menu.newRequest'))}</button>
          </div>
        `}
      </div>
    `;

    container.querySelectorAll('[data-goto-new]').forEach((btn) => {
      btn.addEventListener('click', () => window.App.navigate('/customer/new-request'));
    });
    container.querySelectorAll('[data-view-req]').forEach((btn) => {
      btn.addEventListener('click', () => openRequestDetailModal(Number(btn.getAttribute('data-view-req')), () => renderRequestsSection(container)));
    });
    container.querySelectorAll('[data-pay-req]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const req = requests.find((x) => x.id === Number(btn.getAttribute('data-pay-req')));
        if (req) openCardPaymentModal(req, () => renderRequestsSection(container));
      });
    });
  }

  function renderNewRequestSection(container) {
    const settings = window.App.getSettings ? window.App.getSettings() : {};
    container.innerHTML = `
      <div class="card" style="max-width:780px;">
        <div class="card-header">
          <div>
            <h2 class="card-title">${escapeHtml(I18n.t('customer.newRequestTitle'))}</h2>
            <p class="hint-text" style="margin:4px 0 0;">${escapeHtml(I18n.t('customer.newRequestSubtitle'))}</p>
          </div>
        </div>
        <div id="new-req-error"></div>
        <form data-new-request-form>
          <div class="form-grid">
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('admin.deviceType'))}</label>
              <select name="device_type" class="form-control" required>
                <option value="">${escapeHtml(I18n.t('customer.selectDeviceType'))}</option>
                ${DEVICE_TYPES.map((dt) => `<option value="${dt}">${escapeHtml(I18n.t(`deviceTypes.${dt}`))}</option>`).join('')}
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('admin.brand'))}</label>
              <input type="text" name="brand" class="form-control" placeholder="${escapeHtml(I18n.t('customer.brandPlaceholder'))}" required />
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('admin.model'))}</label>
              <input type="text" name="model" class="form-control" placeholder="${escapeHtml(I18n.t('customer.modelPlaceholder'))}" required />
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('admin.serialNumber'))}</label>
              <input type="text" name="serial_number" class="form-control" placeholder="${escapeHtml(I18n.t('customer.serialPlaceholder'))}" />
            </div>
            <div class="form-group full">
              <label class="form-label">${escapeHtml(I18n.t('delivery.method'))}</label>
              <select name="delivery_method" class="form-control" data-delivery-select>
                <option value="dropoff">${escapeHtml(I18n.t('delivery.dropoff'))}</option>
                <option value="cargo">${escapeHtml(I18n.t('delivery.cargo'))}</option>
              </select>
              ${settings.address ? `<div class="hint-text">${escapeHtml(I18n.t('delivery.serviceAddressHint'))}: <strong>${escapeHtml(settings.address)}</strong></div>` : ''}
            </div>
            <div class="form-group" data-cargo-fields style="display:none;">
              <label class="form-label">${escapeHtml(I18n.t('delivery.cargoCompany'))}</label>
              <input type="text" name="cargo_company" class="form-control" />
            </div>
            <div class="form-group" data-cargo-fields style="display:none;">
              <label class="form-label">${escapeHtml(I18n.t('delivery.cargoTracking'))}</label>
              <input type="text" name="cargo_tracking_no" class="form-control" />
            </div>
            <div class="form-group full">
              <label class="form-label">${escapeHtml(I18n.t('technician.issueDescription'))}</label>
              <textarea name="issue_description" class="form-control" rows="4" placeholder="${escapeHtml(I18n.t('customer.issuePlaceholder'))}" required minlength="5"></textarea>
            </div>
            <div class="form-group full">
              <label class="form-label">${escapeHtml(I18n.t('customer.photosLabel'))}</label>
              <input type="file" name="photos" class="form-control" accept="image/jpeg,image/png,image/webp" multiple />
              <div id="photo-preview-info" class="hint-text"></div>
              <div id="photo-preview-grid" class="photo-grid"></div>
            </div>
          </div>
          <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('customer.submitRequest'))}</button>
        </form>
      </div>
    `;

    const form = container.querySelector('[data-new-request-form]');
    const deliverySel = form.querySelector('[data-delivery-select]');
    deliverySel?.addEventListener('change', () => {
      const showCargo = deliverySel.value === 'cargo';
      form.querySelectorAll('[data-cargo-fields]').forEach((el) => {
        el.style.display = showCargo ? '' : 'none';
      });
    });
    const fileInput = form.querySelector('input[type="file"]');
    const previewInfo = document.getElementById('photo-preview-info');
    const previewGrid = document.getElementById('photo-preview-grid');

    fileInput.addEventListener('change', () => {
      previewGrid.innerHTML = '';
      const files = Array.from(fileInput.files || []);
      previewInfo.textContent = files.length ? I18n.t('customer.photosSelected', { count: files.length }) : '';
      files.slice(0, 5).forEach((f) => {
        const reader = new FileReader();
        reader.onload = (ev) => {
          const img = document.createElement('img');
          img.src = ev.target.result;
          img.className = 'photo-thumb';
          previewGrid.appendChild(img);
        };
        reader.readAsDataURL(f);
      });
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = document.getElementById('new-req-error');
      errBox.innerHTML = '';
      const fd = new FormData(form);
      try {
        const res = await Api.post('/api/customer/requests', fd);
        showToast(I18n.t('customer.requestCreated', { code: res.request.tracking_number }), 'success');
        window.App.navigate('/customer/requests');
      } catch (err) {
        errBox.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      }
    });
  }

  function renderTrackSection(container) {
    container.innerHTML = `
      <div style="margin-bottom:18px;">${PublicViews.renderTrackSearchBox()}</div>
      <div id="cust-track-result">${PublicViews.renderTrackingResultCard(trackData)}</div>
    `;
    PublicViews.bindTrackForm(container, (data) => {
      trackData = data;
      const slot = document.getElementById('cust-track-result');
      if (slot) slot.innerHTML = PublicViews.renderTrackingResultCard(data);
    });
  }

  function renderProfileSection(container, user) {
    container.innerHTML = `
      <div class="grid-2">
        <div class="card">
          <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('customer.profileTitle'))}</h2></div>
          <form data-profile-form>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('auth.fullName'))}</label>
              <input type="text" name="full_name" class="form-control" value="${escapeHtml(user.full_name)}" required minlength="2" />
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('auth.phone'))}</label>
              <input type="text" name="phone" class="form-control" value="${escapeHtml(user.phone || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('auth.companyName'))}</label>
              <input type="text" name="company_name" class="form-control" value="${escapeHtml(user.company_name || '')}" />
            </div>
            <div class="form-group">
              <label class="form-label">${escapeHtml(I18n.t('auth.address'))}</label>
              <textarea name="address" class="form-control" rows="2">${escapeHtml(user.address || '')}</textarea>
            </div>
            <button type="submit" class="btn btn-primary">${escapeHtml(I18n.t('app.save'))}</button>
          </form>
        </div>

        <div class="card">
          <div class="card-header"><h2 class="card-title">${escapeHtml(I18n.t('customer.passwordTitle'))}</h2></div>
          <form data-password-form>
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

    container.querySelector('[data-profile-form]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        const res = await Api.put('/api/auth/profile', {
          full_name: f.full_name.value.trim(),
          phone: f.phone.value.trim(),
          company_name: f.company_name.value.trim(),
          address: f.address.value.trim()
        });
        window.App.setUser(res.user);
        showToast(I18n.t('app.savedSuccess'), 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });

    container.querySelector('[data-password-form]').addEventListener('submit', async (e) => {
      e.preventDefault();
      const f = e.target;
      try {
        await Api.put('/api/auth/password', {
          current_password: f.current_password.value,
          new_password: f.new_password.value
        });
        f.reset();
        showToast(I18n.t('customer.passwordChanged'), 'success');
      } catch (err) {
        showToast(err.message, 'error');
      }
    });
  }

  async function render(section, user) {
    const validSections = ['requests', 'new-request', 'track', 'profile'];
    const active = validSections.includes(section) ? section : 'requests';
    const menuItems = getMenuItems();
    const currentItem = menuItems.find((m) => m.id === active);

    const root = document.getElementById('app');
    root.innerHTML = renderPanelShell({
      role: 'customer',
      menuItems,
      activeSection: active,
      title: currentItem ? currentItem.label : '',
      user,
      contentHtml: `<div id="customer-section-body"><p>${escapeHtml(I18n.t('app.loading'))}</p></div>`
    });

    bindPanelShellEvents((nextSection) => {
      window.App.navigate(`/customer/${nextSection}`);
    });

    const body = document.getElementById('customer-section-body');
    try {
      if (active === 'requests') await renderRequestsSection(body);
      else if (active === 'new-request') renderNewRequestSection(body);
      else if (active === 'track') renderTrackSection(body);
      else if (active === 'profile') renderProfileSection(body, user);
    } catch (err) {
      body.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
    }
  }

  window.CustomerViews = { render };
})();
