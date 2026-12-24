/**
 * EasyFeed Admin Panel Controller.
 * Modeled after EasyNav's admin dashboard: Admin OTP login, Feedback, Users, Stats, and System.
 */
(function initEasyFeedAdmin() {
  'use strict';

  const cfg = window.EASYFEED_ADMIN_CONFIG || {};
  const supa = window.EASYFEED_ADMIN_SUPA.createAdminSupa({
    url: cfg.url,
    publishableKey: cfg.publishableKey,
    storageKey: 'easyfeed:admin-auth'
  });

  const $ = (id) => document.getElementById(id);
  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  let session = null;
  let profiles = [];
  let invites = [];
  let feedbackRows = [];
  let installStats = [];
  let fbFilter = 'new';
  let usersFilter = 'guests';
  let usersTimeFilter = 'all';
  let fbAddShot = '';
  let statsSpan = 1;
  let statsUserId = null;

  let toastTimer = null;
  function toast(msg, isErr = false) {
    const el = $('toast');
    el.textContent = msg;
    el.className = `toast${isErr ? ' err' : ''}`;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.hidden = true;
    }, 3000);
  }

  function day(iso) {
    if (!iso) return '—';
    return new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }

  let confirmHandler = null;
  if ($('confirmModal')) {
    const closeConfirm = () => {
      confirmHandler = null;
      $('confirmModal').close();
    };
    $('confirmClose').onclick = closeConfirm;
    $('confirmCancelBtn').onclick = closeConfirm;
    $('confirmModal').onclick = (e) => {
      if (e.target === $('confirmModal')) closeConfirm();
    };
    $('confirmOkBtn').onclick = async () => {
      if (!confirmHandler) return;
      const run = confirmHandler;
      const btn = $('confirmOkBtn');
      btn.disabled = true;
      try {
        await run();
        closeConfirm();
      } catch (err) {
        toast((err && err.message) || 'Action failed', true);
      } finally {
        btn.disabled = false;
      }
    };
  }

  function openConfirmPopup({ title, message, confirmLabel = 'Remove' }, onConfirm) {
    if (!$('confirmModal')) return;
    $('confirmTitle').textContent = title;
    $('confirmMsg').textContent = message;
    $('confirmOkBtn').textContent = confirmLabel;
    confirmHandler = onConfirm;
    $('confirmModal').showModal();
  }

  function fullName(p) {
    return [p.first_name, p.last_name].map((x) => (x || '').trim()).filter(Boolean).join(' ');
  }

  // ── Tabs ──
  const TAB_KEY = 'easyfeed:adminTab';
  function showTab(name) {
    document.querySelectorAll('#mainTabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === name));
    for (const t of ['users', 'feedback', 'stats', 'system', 'sql']) {
      $(`tab-${t}`).hidden = t !== name;
    }
    localStorage.setItem(TAB_KEY, name);
  }
  document.querySelectorAll('#mainTabs button').forEach((b) => (b.onclick = () => showTab(b.dataset.tab)));

  // Hold any top card (~0.45s) and drag to reorder; persisted in localStorage (same pattern as Easy Nav Admin).
  const TAB_ORDER_KEY = 'easyfeed:adminTabOrderV3';
  {
    const bar = $('mainTabs');
    if (bar) {
      let saved = [];
      try {
        saved = JSON.parse(localStorage.getItem(TAB_ORDER_KEY)) || [];
      } catch (_err) {
        saved = [];
      }
      const known = [...bar.children];
      for (const id of saved) {
        const b = known.find((x) => x.dataset.tab === id);
        if (b) bar.append(b);
      }
      for (const b of known) {
        if (!saved.includes(b.dataset.tab)) bar.append(b);
      }

      const HOLD_MS = 450;
      const SLOP = 8;
      let lifted = null;
      let timer = 0;
      let start = null;
      let from = null;
      let justDragged = false;

      const follow = (x, y) => {
        if (!lifted) return;
        lifted.style.transform = `translate(${x - start.x - (lifted.offsetLeft - from.left)}px, ${y - start.y - (lifted.offsetTop - from.top)}px) scale(1.04)`;
      };

      const stop = () => {
        clearTimeout(timer);
        timer = 0;
        if (lifted) {
          lifted.classList.remove('lifted');
          lifted.style.removeProperty('transform');
        }
        lifted = null;
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
      };

      const move = (e) => {
        if (!lifted) {
          if (Math.hypot(e.clientX - start.x, e.clientY - start.y) > SLOP) stop();
          return;
        }
        follow(e.clientX, e.clientY);
        const over = document
          .elementsFromPoint(e.clientX, e.clientY)
          .map((el) => el.closest && el.closest('.tab'))
          .find((t) => t && t !== lifted && t.parentNode === bar);
        if (!over) return;
        const all = [...bar.children];
        bar.insertBefore(lifted, all.indexOf(lifted) < all.indexOf(over) ? over.nextSibling : over);
        follow(e.clientX, e.clientY);
      };

      const up = () => {
        if (lifted) {
          localStorage.setItem(TAB_ORDER_KEY, JSON.stringify([...bar.children].map((b) => b.dataset.tab)));
          justDragged = true;
          setTimeout(() => {
            justDragged = false;
          }, 80);
        }
        stop();
      };

      document.addEventListener('touchmove', (e) => lifted && e.cancelable && e.preventDefault(), { passive: false });
      bar.addEventListener('contextmenu', (e) => (lifted || timer) && e.preventDefault());
      bar.addEventListener(
        'click',
        (e) => {
          if (justDragged) {
            e.stopPropagation();
            e.preventDefault();
          }
        },
        true
      );
      bar.addEventListener('pointerdown', (e) => {
        const tab = e.target.closest('.tab');
        if (!tab || (e.pointerType === 'mouse' && e.button !== 0)) return;
        start = { x: e.clientX, y: e.clientY };
        from = { left: tab.offsetLeft, top: tab.offsetTop };
        timer = setTimeout(() => {
          lifted = tab;
          tab.classList.add('lifted');
          follow(start.x, start.y);
          if (navigator.vibrate) navigator.vibrate(35);
        }, HOLD_MS);
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', up);
      });
    }
  }

  // ── Auth ──
  let pendingLoginEmail = '';
  if ($('loginGoogleBtn')) {
    $('loginGoogleBtn').onclick = () => {
      try {
        const redirectTo = window.location.origin + window.location.pathname;
        window.location.href = supa.getGoogleAuthUrl(redirectTo);
      } catch (err) {
        $('loginMsg').textContent = err.message || 'Could not start Google sign-in.';
      }
    };
  }

  $('loginSendBtn').onclick = async () => {
    const email = $('loginEmail').value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
      $('loginMsg').textContent = 'Enter a valid email address.';
      return;
    }
    $('loginSendBtn').disabled = true;
    $('loginMsg').textContent = 'Checking admin access...';
    try {
      const ok = await supa.rpc('admin_email_ok', { p_email: email });
      if (!ok) {
        $('loginMsg').textContent = 'Only admin accounts can sign in here.';
        return;
      }
      await supa.sendCode(email);
      pendingLoginEmail = email;
      $('loginCodeRow').hidden = false;
      $('loginMsg').textContent = `Code sent to ${email}. Check your inbox.`;
      $('loginCode').focus();
    } catch (err) {
      $('loginMsg').textContent = err.message || 'Could not send code.';
    } finally {
      $('loginSendBtn').disabled = false;
    }
  };

  $('loginVerifyBtn').onclick = async () => {
    $('loginVerifyBtn').disabled = true;
    $('loginMsg').textContent = 'Verifying...';
    try {
      await supa.verifyCode(pendingLoginEmail, $('loginCode').value);
      $('loginCode').value = '';
      $('loginMsg').textContent = '';
      await boot();
    } catch (err) {
      $('loginMsg').textContent = err.message || 'Invalid code.';
    } finally {
      $('loginVerifyBtn').disabled = false;
    }
  };

  $('signOutBtn').onclick = async () => {
    await supa.signOut();
    session = null;
    document.body.classList.add('locked');
    $('dashboard').hidden = true;
    $('accountBar').hidden = true;
    $('loginCard').hidden = false;
    $('loginCodeRow').hidden = true;
  };

  function renderThemeIcon() {
    const btn = $('themeBtn');
    if (!btn) return;
    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    btn.title = isDark ? 'Switch to light theme' : 'Switch to dark theme';
    btn.innerHTML = isDark
      ? '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>'
      : '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>';
  }
  renderThemeIcon();
  if ($('themeBtn')) {
    $('themeBtn').onclick = () => {
      const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      document.documentElement.setAttribute('data-theme', next);
      try {
        localStorage.setItem('easyfeed:adminTheme', next);
      } catch (_err) {
        // Ignore
      }
      renderThemeIcon();
    };
  }

  if ($('refreshBtn')) {
    $('refreshBtn').onclick = async () => {
      const btn = $('refreshBtn');
      btn.classList.add('spin');
      try {
        await loadAll();
        toast('Refreshed ✓');
      } finally {
        btn.classList.remove('spin');
      }
    };
  }

  // ── Feedback ──
  document.querySelectorAll('#fbSubtabs button').forEach((b) => {
    b.onclick = () => {
      fbFilter = b.dataset.fb;
      document.querySelectorAll('#fbSubtabs button').forEach((x) => x.classList.toggle('on', x === b));
      drawFeedback();
    };
  });

  function drawFeedback() {
    const counts = { new: 0, done: 0, archive: 0 };
    for (const r of feedbackRows) {
      if (counts[r.status] !== undefined) counts[r.status] += 1;
    }
    $('tabFbCount').textContent = counts.new ? String(counts.new) : '';
    document.querySelectorAll('#fbSubtabs button').forEach((b) => {
      const n = counts[b.dataset.fb] || 0;
      b.querySelector('span').textContent = n ? String(n) : '';
    });

    const filtered = feedbackRows.filter((r) => r.status === fbFilter);
    const box = $('fbList');
    box.innerHTML = filtered.length ? '' : `<p class="muted">No ${fbFilter} feedback yet.</p>`;

    if ($('shotModalClose') && $('shotModal')) {
      $('shotModalClose').onclick = () => $('shotModal').close();
      $('shotModal').onclick = (e) => {
        if (e.target === $('shotModal')) $('shotModal').close();
      };
    }

    for (const r of filtered) {
      const div = document.createElement('div');
      div.className = 'item';
      const authorProfile = r.user_id ? profiles.find((p) => p.id === r.user_id) : null;
      const authorInstall = r.user_id ? installStats.find((s) => s.user_id === r.user_id && getInstallCity(s)) : null;
      const displayName =
        r.name ||
        (authorProfile ? fullName(authorProfile) || authorProfile.email : '') ||
        'Anonymous';
      const cityLabel =
        r.city ||
        (authorProfile && authorProfile.city) ||
        (authorInstall ? getInstallCity(authorInstall) : '') ||
        '';
      const metaBits = [
        r.category || 'other',
        r.site_label || null,
        r.version ? `v${r.version}` : null,
        displayName,
        cityLabel || null,
        day(r.created_at)
      ].filter(Boolean);
      const validShot =
        typeof r.screenshot === 'string' && /^data:image\/(png|jpeg|webp);base64,/i.test(r.screenshot)
          ? r.screenshot
          : '';
      const isWebsiteContact = /website contact|contact form/i.test(String(r.site_label || ''));
      const contactMailBadge = isWebsiteContact
        ? `<span class="fb-email-badge" title="Sent via website contact form" aria-label="Sent via website contact form"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 7l9 6 9-6"/></svg></span>`
        : '';

      div.innerHTML = `
        <div class="avatar">${esc((displayName || 'A').charAt(0).toUpperCase())}</div>
        <div class="item-body">
          <div class="item-title">
            <span>${esc(displayName)}</span>
            ${contactMailBadge}
            <span class="chip">${esc(r.category || 'other')}</span>
            ${r.site_label ? `<span class="chip">${esc(r.site_label)}</span>` : ''}
          </div>
          <div class="muted">${esc(metaBits.join(' · '))}</div>
          <p class="item-text">${esc(r.text)}</p>
          ${validShot ? `<button type="button" class="fb-shot-btn" data-shot title="View screenshot"><img src="${validShot}" alt="Feedback screenshot" /></button>` : ''}
          ${r.reply ? `<div class="reply-box">↩ Reply: ${esc(r.reply)} · ${day(r.reply_at)}</div>` : ''}
          <div class="item-actions">
            <button type="button" data-reply ${isWebsiteContact ? 'disabled title="Website contact — reply manually by email if provided"' : ''}>Reply</button>
            ${r.status !== 'done' ? '<button type="button" class="primary" data-status="done">Mark done</button>' : ''}
            ${r.status !== 'archive' ? '<button type="button" data-status="archive">Archive</button>' : ''}
            ${r.status !== 'new' ? '<button type="button" data-status="new">Reopen</button>' : ''}
            <button type="button" class="danger" data-del>Delete</button>
          </div>
        </div>
      `;

      const shotBtn = div.querySelector('[data-shot]');
      if (shotBtn && $('shotModal') && $('shotModalImg')) {
        shotBtn.onclick = () => {
          $('shotModalImg').src = validShot;
          $('shotModal').showModal();
        };
      }

      const replyBtn = div.querySelector('[data-reply]');
      if (replyBtn && !isWebsiteContact) {
        replyBtn.onclick = async () => {
          const reply = prompt('Reply (user sees this in the extension Feedback tab):', r.reply || '');
          if (reply === null) return;
          const text = reply.trim().slice(0, 500);
          try {
            await supa.rest('feedback', {
              method: 'PATCH',
              query: `id=eq.${encodeURIComponent(r.id)}`,
              body: { reply: text || null, reply_at: text ? new Date().toISOString() : null }
            });
            toast(text ? 'Reply saved ✓' : 'Reply removed');
            await loadAll();
          } catch (err) {
            toast(err.message, true);
          }
        };
      }

      div.querySelectorAll('[data-status]').forEach((btn) => {
        btn.onclick = async () => {
          try {
            await supa.rest('feedback', {
              method: 'PATCH',
              query: `id=eq.${encodeURIComponent(r.id)}`,
              body: { status: btn.dataset.status }
            });
            toast('Updated ✓');
            await loadAll();
          } catch (err) {
            toast(err.message, true);
          }
        };
      });

      div.querySelector('[data-del]').onclick = async () => {
        if (!confirm('Delete this feedback entry?')) return;
        try {
          await supa.rest('feedback', {
            method: 'DELETE',
            query: `id=eq.${encodeURIComponent(r.id)}`
          });
          toast('Deleted');
          await loadAll();
        } catch (err) {
          toast(err.message, true);
        }
      };

      box.appendChild(div);
    }
  }

  function setFbAddShot(dataUrl) {
    fbAddShot = dataUrl || '';
    if (!$('fbAddShotPreview')) return;
    if (fbAddShot) {
      $('fbAddShotImg').src = fbAddShot;
      const kb = Math.max(1, Math.round((fbAddShot.length * 0.75) / 1024));
      $('fbAddShotMeta').textContent = `Photo attached (${kb} KB)`;
      $('fbAddShotPreview').hidden = false;
    } else {
      $('fbAddShotImg').removeAttribute('src');
      $('fbAddShotMeta').textContent = '';
      $('fbAddShotPreview').hidden = true;
      if ($('fbAddShotInput')) $('fbAddShotInput').value = '';
    }
  }

  function compressAdminShot(file) {
    return new Promise((resolve, reject) => {
      if (!file || !file.type || !file.type.startsWith('image/')) {
        reject(new Error('Please select an image file.'));
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Could not read that image.'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error('Invalid image file.'));
        img.onload = () => {
          const maxDim = 1280;
          const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
          const w = Math.max(1, Math.round((img.width || 1) * scale));
          const h = Math.max(1, Math.round((img.height || 1) * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          canvas.getContext('2d').drawImage(img, 0, 0, w, h);
          let out = canvas.toDataURL('image/jpeg', 0.78);
          if (out.length > 240000) out = canvas.toDataURL('image/jpeg', 0.56);
          if (out.length > 255000) {
            reject(new Error('Photo is too large — try a smaller image.'));
            return;
          }
          resolve(out);
        };
        img.src = String(reader.result || '');
      };
      reader.readAsDataURL(file);
    });
  }

  $('fbAddOpen').onclick = () => {
    $('fbAddText').value = '';
    setFbAddShot('');
    $('fbAddModal').showModal();
  };
  $('fbAddClose').onclick = () => $('fbAddModal').close();
  if ($('fbAddShotBtn') && $('fbAddShotInput')) {
    $('fbAddShotBtn').onclick = () => $('fbAddShotInput').click();
    $('fbAddShotInput').onchange = async () => {
      const file = $('fbAddShotInput').files && $('fbAddShotInput').files[0];
      if (!file) return;
      try {
        setFbAddShot(await compressAdminShot(file));
      } catch (err) {
        toast(err.message, true);
      }
    };
  }
  if ($('fbAddShotRemove')) {
    $('fbAddShotRemove').onclick = () => setFbAddShot('');
  }
  if ($('fbAddText')) {
    $('fbAddText').addEventListener('paste', async (e) => {
      const items = e.clipboardData && e.clipboardData.items ? [...e.clipboardData.items] : [];
      const imgItem = items.find((it) => it.type && it.type.startsWith('image/'));
      if (!imgItem) return;
      const file = imgItem.getAsFile();
      if (!file) return;
      e.preventDefault();
      try {
        setFbAddShot(await compressAdminShot(file));
        toast('Photo attached ✓');
      } catch (err) {
        toast(err.message, true);
      }
    });
  }
  $('fbAddSave').onclick = async () => {
    const text = $('fbAddText').value.trim();
    if (!text) return toast('Write a message first', true);
    const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
    const body = {
      id,
      name: 'Admin',
      category: $('fbAddCat').value,
      version: 'admin',
      text: text.slice(0, 2000),
      status: 'new'
    };
    if (fbAddShot) body.screenshot = fbAddShot;
    try {
      await supa.rest('feedback', { method: 'POST', body });
      setFbAddShot('');
      $('fbAddModal').close();
      toast('Feedback added ✓');
      await loadAll();
    } catch (err) {
      toast(err.message, true);
    }
  };

  // ── Users ──
  document.querySelectorAll('#usSubtabs button').forEach((b) => {
    b.onclick = () => {
      usersFilter = b.dataset.us;
      document.querySelectorAll('#usSubtabs button').forEach((x) => x.classList.toggle('on', x === b));
      $('us-active').hidden = usersFilter !== 'active';
      $('us-pending').hidden = usersFilter !== 'pending';
      $('us-guests').hidden = usersFilter !== 'guests';
    };
  });
  if ($('usTimeFilter')) {
    $('usTimeFilter').querySelectorAll('button').forEach((b) => {
      b.onclick = () => {
        usersTimeFilter = b.dataset.ust || 'all';
        $('usTimeFilter').querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        drawUsers(lastSignedInIds);
      };
    });
  }

  function bindSwitch(groupId, onPick) {
    const grp = $(groupId);
    grp.querySelectorAll('button').forEach((b) => {
      b.onclick = () => {
        grp.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
        onPick(b.dataset.v);
      };
    });
  }

  function browserMiniSvg(browserKey, size = 16) {
    const k = String(browserKey || '').toLowerCase();
    if (k === 'firefox') {
      return `<span class="browser-mini" title="Firefox"><svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><circle cx="12.2" cy="12.8" r="6.2" fill="#4F46E5"/><path d="M19.8 6.3c-1-.9-2.4-1.3-3.5-1.1.4-.9 1.2-1.8 2.4-2.2-2.2-.2-4 .9-4.9 2.3-.5-.2-1.1-.3-1.7-.3-1.1 0-2.1.3-2.9.8.9 0 1.9.4 2.4 1-.9.5-1.4 1.4-1.4 2.5 0 .7.2 1.3.7 1.8.8.8 1.6 1.2 1.3 2.5-.4 1.5-1.9 2.6-3.7 2.2-1.9-.4-3.1-2-2.9-4 .1-1 .6-2 1.4-2.6-.5-.7-.8-1.6-.6-2.7.2-.9.6-1.7 1.3-2.4-2.8 1-4.8 3.6-5.2 6.8-.6 4.7 2.6 9.1 7.3 10.1 4.9 1 9.8-2 11.1-6.9.7-2.7.1-5.6-1.3-7.6Z" fill="#FF8A00"/></svg></span>`;
    }
    if (k === 'edge') {
      return `<span class="browser-mini" title="Microsoft Edge"><svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="#0078D4"/><circle cx="13" cy="13" r="4.2" fill="#50E6FF"/></svg></span>`;
    }
    if (k === 'chrome') {
      return `<span class="browser-mini" title="Google Chrome"><svg viewBox="0 0 24 24" width="${size}" height="${size}" aria-hidden="true"><path d="M12 7.2h9.34A10.5 10.5 0 0 0 3.17 6.31L7.84 14.4A4.8 4.8 0 0 1 12 7.2Z" fill="#EA4335"/><path d="M12 7.2h9.34A10.5 10.5 0 0 0 3.17 6.31L7.84 14.4A4.8 4.8 0 0 1 12 7.2Z" fill="#FBBC05" transform="rotate(120 12 12)"/><path d="M12 7.2h9.34A10.5 10.5 0 0 0 3.17 6.31L7.84 14.4A4.8 4.8 0 0 1 12 7.2Z" fill="#34A853" transform="rotate(240 12 12)"/><circle cx="12" cy="12" r="4.8" fill="#FFFFFF"/><circle cx="12" cy="12" r="3.7" fill="#4285F4"/></svg></span>`;
    }
    return '';
  }

  function browserAvatarSvg(browserKey) {
    return (
      browserMiniSvg(browserKey, 22) ||
      '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="#38BDF8" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a13.5 13.5 0 0 1 0 18 13.5 13.5 0 0 1 0-18z"/></svg>'
    );
  }

  function adminCrownSvg() {
    return '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M3.5 17.5L2.5 7.5l5 3.8L12 5l4.5 6.3 5-3.8-1 10h-17z" fill="#F59E0B" stroke="#D97706" stroke-width="1.3" stroke-linejoin="round"/><rect x="4" y="18.8" width="16" height="2" rx="1" fill="#D97706"/></svg>';
  }

  function getInstallFieldFromMonths(row, field) {
    const monthsObj = row && row.months && typeof row.months === 'object' ? row.months : {};
    for (const mk of Object.keys(monthsObj).sort().reverse()) {
      const val = monthsObj[mk] && monthsObj[mk][field];
      if (typeof val === 'string' && val.trim()) return val.trim();
    }
    return '';
  }

  function getInstallBrowser(row) {
    const direct = row && typeof row.browser === 'string' ? row.browser.trim().toLowerCase() : '';
    return direct || getInstallFieldFromMonths(row, 'browser').toLowerCase();
  }

  function getInstallCity(row) {
    const direct = row && typeof row.city === 'string' ? row.city.trim() : '';
    return direct || getInstallFieldFromMonths(row, 'city');
  }

  function renderBrowserIcons(rows) {
    const seen = new Set();
    let html = '';
    for (const r of rows || []) {
      const b = getInstallBrowser(r);
      if (!b || seen.has(b)) continue;
      seen.add(b);
      html += browserMiniSvg(b);
    }
    return html;
  }

  let lastSignedInIds = null;

  function isTodayIso(iso) {
    if (!iso) return false;
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return false;
    const now = new Date();
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  }

  function isRecentIso(iso) {
    if (!iso) return false;
    const ts = new Date(iso).getTime();
    if (Number.isNaN(ts)) return false;
    return Date.now() - ts <= 7 * 864e5;
  }

  function matchesUserTime(iso) {
    if (usersTimeFilter === 'today') return isTodayIso(iso);
    if (usersTimeFilter === 'recent') return isRecentIso(iso);
    return true;
  }

  function activityPillsHtml(iso) {
    if (isTodayIso(iso)) return '<span class="chip today">Today</span>';
    if (isRecentIso(iso)) return '<span class="chip recent">Recent</span>';
    return '';
  }

  function drawUsers(signedInIds) {
    lastSignedInIds = signedInIds;
    const unused = [];
    const active = [];
    for (const p of profiles) {
      if (signedInIds && !signedInIds.has(p.id) && p.id !== session.user.id && p.role !== 'admin') {
        unused.push(p);
      } else {
        active.push(p);
      }
    }

    const since = new Date(Date.now() - 30 * 864e5).toISOString();
    const allGuests = installStats.filter(
      (s) => !s.user_id && /guest/.test(s.version || '') && (s.updated_at || '') >= since
    );
    const filteredActive = active.filter((p) => matchesUserTime(p.seen_at));
    const guests = allGuests.filter((g) => matchesUserTime(g.updated_at));

    const adminsCount = active.filter((p) => p.role === 'admin').length;
    const signedCount = active.length - adminsCount;
    $('usersSummary').textContent = `${active.length} active user${active.length === 1 ? '' : 's'} · ${adminsCount} admin${adminsCount === 1 ? '' : 's'} · ${signedCount} signed`;
    $('tabUsersCount').textContent = active.length ? String(active.length) : '';

    document.querySelector('#usSubtabs [data-us="active"] span').textContent = filteredActive.length ? String(filteredActive.length) : '';
    const pendingCount = invites.length + unused.length;
    document.querySelector('#usSubtabs [data-us="pending"] span').textContent = pendingCount ? String(pendingCount) : '';
    document.querySelector('#usSubtabs [data-us="guests"] span').textContent = guests.length ? String(guests.length) : '';

    const activeBox = $('us-active');
    activeBox.innerHTML = filteredActive.length ? '' : '<p class="muted">No matching active users.</p>';
    const sorted = [...filteredActive].sort((a, b) => (b.id === session.user.id) - (a.id === session.user.id));

    for (const p of sorted) {
      const div = document.createElement('div');
      div.className = 'item';
      const label = fullName(p) || p.email || '?';
      const initial = label.trim().charAt(0).toUpperCase();
      const userInstalls = installStats.filter((s) => s.user_id === p.id);
      const devCount = userInstalls.length;
      const cityLabel = p.city || (userInstalls.map(getInstallCity).find(Boolean) || '');
      const browserIconsHtml = renderBrowserIcons(userInstalls);
      const latestInstall = [...userInstalls]
        .filter((s) => Boolean(getInstallBrowser(s)))
        .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')))[0];
      const lastBrowserIcon = latestInstall ? browserMiniSvg(getInstallBrowser(latestInstall), 22) : '';
      const avatarHtml =
        p.role === 'admin'
          ? `<div class="avatar admin-avatar" title="Admin">${adminCrownSvg()}</div>`
          : lastBrowserIcon
            ? `<div class="avatar guest-avatar">${lastBrowserIcon}</div>`
            : `<div class="avatar">${esc(initial)}</div>`;

      div.innerHTML = `
        ${avatarHtml}
        <div class="item-body">
          <div class="item-title">
            <span>${esc(label)}</span>
            ${browserIconsHtml}
            ${p.id === session.user.id ? '<span class="chip you">You</span>' : ''}
            ${p.role === 'admin' ? '<span class="chip admin">Admin</span>' : '<span class="chip">Signed</span>'}
            ${activityPillsHtml(p.seen_at)}
          </div>
          <div class="muted">${esc(p.email || '')}${cityLabel ? ` · ${esc(cityLabel)}` : ''} · joined ${day(p.created_at)} · last seen ${day(p.seen_at)}${devCount ? ` · ${devCount} browser${devCount === 1 ? '' : 's'}` : ''}</div>
          <div class="item-actions">
            <button type="button" data-edit>Edit</button>
            <button type="button" data-stats>Stats</button>
            ${p.id !== session.user.id ? '<button type="button" class="danger" data-rm-user>Remove</button>' : ''}
          </div>
        </div>
      `;

      div.querySelector('[data-edit]').onclick = () => openEditUser(p);
      div.querySelector('[data-stats]').onclick = () => {
        statsUserId = p.id;
        showTab('stats');
        drawStats();
      };
      const rmUserBtn = div.querySelector('[data-rm-user]');
      if (rmUserBtn) {
        rmUserBtn.onclick = () => {
          const who = label && label !== p.email ? `${label} (${p.email})` : p.email || 'this user';
          openConfirmPopup(
            {
              title: 'Remove user?',
              message: `This will permanently remove ${who}, along with their profile and synced settings.`,
              confirmLabel: 'Remove user'
            },
            async () => {
              const ok = await supa.rpc('admin_remove_user', { p_id: p.id });
              toast(ok ? 'User removed' : 'Could not remove user (run latest 02_inbox_and_stats.sql)', !ok);
              await loadAll();
            }
          );
        };
      }
      activeBox.appendChild(div);
    }

    const pendingBox = $('us-pending');
    pendingBox.innerHTML = pendingCount ? '' : '<p class="muted">Nobody waiting to sign in.</p>';

    for (const inv of invites) {
      const div = document.createElement('div');
      div.className = 'item';
      const label = fullName(inv) || inv.email;
      div.innerHTML = `
        <div class="avatar">${esc(label.charAt(0).toUpperCase())}</div>
        <div class="item-body">
          <div class="item-title">
            <span>${esc(label)}</span>
            <span class="chip">Invited</span>
            ${inv.role === 'admin' ? '<span class="chip admin">Admin</span>' : ''}
            ${inv.plan === 'premium' ? '<span class="chip premium">Premium</span>' : ''}
          </div>
          <div class="muted">${esc(inv.email)} · added ${day(inv.created_at)} · waiting for first sign-in</div>
          <div class="item-actions">
            <button type="button" class="danger" data-cancel>Cancel invite</button>
          </div>
        </div>
      `;
      div.querySelector('[data-cancel]').onclick = async () => {
        await supa.rest('invites', { method: 'DELETE', query: `email=eq.${encodeURIComponent(inv.email)}` });
        toast('Invite cancelled');
        await loadAll();
      };
      pendingBox.appendChild(div);
    }

    for (const p of unused) {
      const div = document.createElement('div');
      div.className = 'item';
      div.innerHTML = `
        <div class="avatar">${esc((p.email || '?').charAt(0).toUpperCase())}</div>
        <div class="item-body">
          <div class="item-title"><span>${esc(p.email || '?')}</span><span class="chip">Never signed in</span></div>
          <div class="muted">Created ${day(p.created_at)}</div>
          <div class="item-actions">
            <button type="button" class="danger" data-rm>Remove</button>
          </div>
        </div>
      `;
      const rmBtn = div.querySelector('[data-rm]');
      rmBtn.onclick = () => {
        openConfirmPopup(
          {
            title: 'Remove unused account?',
            message: `This will permanently delete the unused account for ${p.email || 'this user'}.`,
            confirmLabel: 'Remove account'
          },
          async () => {
            const ok = await supa.rpc('admin_remove_unused', { p_id: p.id });
            toast(ok ? 'Removed' : 'Could not remove', !ok);
            await loadAll();
          }
        );
      };
      pendingBox.appendChild(div);
    }

    const guestBrowserLabel = (b) =>
      b === 'chrome' ? 'Chrome User' : b === 'firefox' ? 'Firefox User' : b === 'edge' ? 'Edge User' : 'Visitor';

    const guestsBox = $('us-guests');
    guestsBox.innerHTML = guests.length
      ? ''
      : `<p class="muted">${allGuests.length ? 'No matching guest users.' : 'No active guest users in the last 30 days.'}</p>`;
    guests.forEach((g, idx) => {
      const div = document.createElement('div');
      div.className = 'item';
      const guestBrowser = getInstallBrowser(g);
      const guestCity = getInstallCity(g);
      div.innerHTML = `
        <div class="avatar guest-avatar">${browserAvatarSvg(guestBrowser)}</div>
        <div class="item-body">
          <div class="item-title">
            <span>${esc(guestBrowserLabel(guestBrowser))} #${idx + 1}</span>
            <span class="chip">Guest</span>
            ${activityPillsHtml(g.updated_at)}
          </div>
          <div class="muted">${esc(g.version || '')}${guestCity ? ` · ${esc(guestCity)}` : ''} · last active ${day(g.updated_at)}</div>
        </div>
      `;
      guestsBox.appendChild(div);
    });
  }

  // Add / Edit User Modals
  let invRole = 'user';
  let invPlan = 'free';
  bindSwitch('invRole', (v) => (invRole = v));
  bindSwitch('invPlan', (v) => (invPlan = v));

  $('addUserOpen').onclick = () => {
    $('invEmail').value = '';
    $('invFirst').value = '';
    $('invLast').value = '';
    $('addUserModal').showModal();
  };
  $('addUserClose').onclick = () => $('addUserModal').close();
  $('invSaveBtn').onclick = async () => {
    const email = $('invEmail').value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return toast('Enter a valid email', true);
    const first_name = $('invFirst').value.trim().slice(0, 40);
    const last_name = $('invLast').value.trim().slice(0, 40);

    const existing = profiles.find((p) => (p.email || '').toLowerCase() === email);
    try {
      if (existing) {
        await supa.rest('profiles', {
          method: 'PATCH',
          query: `id=eq.${encodeURIComponent(existing.id)}`,
          body: { first_name, last_name, role: invRole, plan: invPlan }
        });
      } else {
        await supa.rest('invites', {
          method: 'POST',
          prefer: 'resolution=merge-duplicates',
          body: { email, first_name, last_name, role: invRole, plan: invPlan }
        });
      }
      $('addUserModal').close();
      toast('Saved ✓');
      await loadAll();
    } catch (err) {
      toast(err.message, true);
    }
  };

  let editingProfile = null;
  let euRole = 'user';
  let euPlan = 'free';
  bindSwitch('euRole', (v) => (euRole = v));
  bindSwitch('euPlan', (v) => (euPlan = v));

  function openEditUser(p) {
    editingProfile = p;
    $('euEmail').textContent = p.email || '';
    $('euFirst').value = p.first_name || '';
    $('euLast').value = p.last_name || '';
    euRole = p.role === 'admin' ? 'admin' : 'user';
    euPlan = p.plan === 'premium' ? 'premium' : 'free';
    document.querySelectorAll('#euRole button').forEach((b) => b.classList.toggle('on', b.dataset.v === euRole));
    document.querySelectorAll('#euPlan button').forEach((b) => b.classList.toggle('on', b.dataset.v === euPlan));
    $('editUserModal').showModal();
  }
  $('editUserClose').onclick = () => $('editUserModal').close();
  $('euSaveBtn').onclick = async () => {
    if (!editingProfile) return;
    try {
      await supa.rest('profiles', {
        method: 'PATCH',
        query: `id=eq.${encodeURIComponent(editingProfile.id)}`,
        body: {
          first_name: $('euFirst').value.trim().slice(0, 40),
          last_name: $('euLast').value.trim().slice(0, 40),
          role: euRole,
          plan: euPlan
        }
      });
      $('editUserModal').close();
      toast('User updated ✓');
      await loadAll();
    } catch (err) {
      toast(err.message, true);
    }
  };

  // ── Stats ──
  document.querySelectorAll('#statsSpan button').forEach((b) => {
    b.onclick = () => {
      statsSpan = Number(b.dataset.m);
      document.querySelectorAll('#statsSpan button').forEach((x) => x.classList.toggle('on', x === b));
      drawStats();
    };
  });
  $('statsResetUserBtn').onclick = () => {
    statsUserId = null;
    drawStats();
  };

  function formatSiteTitle(domain) {
    const clean = String(domain || '').trim().toLowerCase().replace(/^www\./, '');
    if (!clean) return 'Other';
    if (clean === 'x.com' || clean === 'twitter.com') return 'X';
    const base = clean.split('.')[0] || clean;
    return base.charAt(0).toUpperCase() + base.slice(1);
  }

  function isInstallActiveInMonth(row, monthKey) {
    return Boolean(
      (row.months && row.months[monthKey]) ||
        (row.updated_at && String(row.updated_at).slice(0, 7) === monthKey)
    );
  }

  function getInstallSegment(row) {
    return row.user_id || /\bsigned\b/i.test(row.version || '') ? 'signed' : 'guest';
  }

  function renderBreakdownCard(title, rows, emptyText) {
    const total = rows.reduce((sum, r) => sum + r.count, 0) || 1;
    const maxCount = Math.max(1, ...rows.map((r) => r.count));
    const body = rows.length
      ? rows
          .slice(0, 8)
          .map((r) => {
            const widthPct = Math.max(8, Math.round((r.count / maxCount) * 100));
            const sharePct = Math.round((r.count / total) * 100);
            return `
              <div class="sb-row">
                <div class="sb-row-head">
                  <span class="sb-label">${r.iconHtml || ''}<span>${esc(r.label)}</span>${r.sub ? `<small class="muted">${esc(r.sub)}</small>` : ''}</span>
                  <span class="sb-val"><b>${r.count}</b><small>${sharePct}%</small></span>
                </div>
                <div class="sb-track"><span style="width:${widthPct}%"></span></div>
              </div>
            `;
          })
          .join('')
      : `<p class="muted sb-empty">${esc(emptyText)}</p>`;

    return `<div class="stats-card"><h4>${esc(title)}</h4>${body}</div>`;
  }

  function drawStats() {
    const targetUser = statsUserId ? profiles.find((p) => p.id === statsUserId) : null;
    $('statsHeading').textContent = targetUser
      ? `Stats · ${fullName(targetUser) || targetUser.email}`
      : 'Stats for everyone';
    $('statsResetUserBtn').hidden = !targetUser;

    const list = targetUser
      ? installStats.filter((s) => s.user_id === targetUser.id)
      : installStats;

    const now = new Date();
    const barCount = statsSpan === 1 ? 3 : statsSpan;
    const months = Array.from({ length: barCount }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (barCount - 1) + i, 1);
      return {
        key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`,
        label: d.toLocaleDateString(undefined, { month: 'short' })
      };
    });

    const spanKeys = months.slice(-statsSpan).map((m) => m.key);
    const activeRows = list.filter((s) => spanKeys.some((k) => isInstallActiveInMonth(s, k)));

    const countMonthInstalls = (key) =>
      list.filter((s) => isInstallActiveInMonth(s, key)).length;

    const siteCounts = new Map();
    const browserCounts = new Map();
    const cityCounts = new Map();
    const versionCounts = new Map();
    const accountCounts = { signed: 0, guest: 0 };

    for (const s of activeRows) {
      const seg = getInstallSegment(s);
      accountCounts[seg] += 1;

      const bKey = getInstallBrowser(s) || 'unknown';
      browserCounts.set(bKey, (browserCounts.get(bKey) || 0) + 1);

      const city = getInstallCity(s);
      if (city) {
        cityCounts.set(city, (cityCounts.get(city) || 0) + 1);
      }

      const verMatch = String(s.version || '').match(/^([0-9]+(?:\.[0-9]+)*)/);
      const verLabel = verMatch ? `v${verMatch[1]}` : 'Unknown';
      versionCounts.set(verLabel, (versionCounts.get(verLabel) || 0) + 1);

      const monthsObj = s.months && typeof s.months === 'object' ? s.months : {};
      const candidateKeys = [...spanKeys].reverse().concat(Object.keys(monthsObj).sort().reverse());
      let sites = [];
      for (const mk of candidateKeys) {
        if (monthsObj[mk] && Array.isArray(monthsObj[mk].sites) && monthsObj[mk].sites.length) {
          sites = monthsObj[mk].sites;
          break;
        }
      }
      for (const dom of new Set(sites)) {
        const cleanDom = String(dom || '').trim().toLowerCase();
        if (cleanDom) siteCounts.set(cleanDom, (siteCounts.get(cleanDom) || 0) + 1);
      }
    }

    const coveredUserIds = new Set(activeRows.filter((s) => getInstallCity(s) && s.user_id).map((s) => s.user_id));
    const profileScope = targetUser ? [targetUser] : profiles;
    for (const p of profileScope) {
      const seenMonth = p && p.seen_at ? String(p.seen_at).slice(0, 7) : '';
      if (p && p.city && !coveredUserIds.has(p.id) && (!seenMonth || spanKeys.includes(seenMonth))) {
        cityCounts.set(p.city, (cityCounts.get(p.city) || 0) + 1);
      }
    }

    $('statsKpis').innerHTML = [
      [activeRows.length, 'Active installs'],
      [list.length, 'Total installs'],
      [siteCounts.size, 'Sites enabled'],
      [cityCounts.size, 'Locations']
    ]
      .map(([v, lbl]) => `<div class="kpi-card"><b>${v.toLocaleString()}</b><small>${lbl}</small></div>`)
      .join('');

    const vals = months.map((m) => countMonthInstalls(m.key));
    const maxVal = Math.max(1, ...vals);

    $('statsChart').innerHTML = months
      .map((m, i) => {
        const h = Math.max(4, Math.round((vals[i] / maxVal) * 110));
        return `<div class="bar-col${i === barCount - 1 ? ' now' : ''}"><b>${vals[i]}</b><i style="height:${h}px"></i><span>${m.label}</span></div>`;
      })
      .join('');

    const browserLabel = (k) =>
      k === 'chrome' ? 'Chrome' : k === 'firefox' ? 'Firefox' : k === 'edge' ? 'Edge' : 'Other';

    const siteFaviconHtml = (dom) => {
      const clean = String(dom || '').trim().toLowerCase();
      if (!clean) return '';
      return `<img class="stats-site-ico" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(clean)}&sz=32" alt="" /><span class="stats-row-ico stats-site-fallback" hidden aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a13.5 13.5 0 0 1 0 18 13.5 13.5 0 0 1 0-18z"/></svg></span>`;
    };

    const signedInIconHtml =
      '<span class="stats-row-ico is-signed" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11 2 2 4-4"/></svg></span>';
    const guestIconHtml =
      '<span class="stats-row-ico" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20 21a8 8 0 0 0-16 0"/><circle cx="12" cy="8" r="4"/></svg></span>';

    const siteRows = [...siteCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([dom, count]) => ({ label: formatSiteTitle(dom), sub: dom, count, iconHtml: siteFaviconHtml(dom) }));

    const browserRows = [...browserCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([k, count]) => ({
        label: browserLabel(k),
        count,
        iconHtml: browserMiniSvg(k, 15)
      }));

    const locationRows = [...cityCounts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([city, count]) => ({ label: city, count }));

    const installTypeRows = [
      { label: 'Signed-in', count: accountCounts.signed, iconHtml: signedInIconHtml },
      { label: 'Guest', count: accountCounts.guest, iconHtml: guestIconHtml }
    ].filter((r) => r.count > 0);

    const versionRows = [...versionCounts.entries()]
      .sort((a, b) => b[1] - a[1])
      .map(([ver, count]) => ({ label: ver, count }));

    if ($('statsBreakdowns')) {
      $('statsBreakdowns').innerHTML = [
        renderBreakdownCard('Sites', siteRows, 'No site breakdown synced yet'),
        renderBreakdownCard('Browsers', browserRows, 'No browser data yet'),
        renderBreakdownCard('Locations', locationRows, 'No location data yet'),
        renderBreakdownCard('Installs', installTypeRows, 'No install data yet'),
        renderBreakdownCard('Versions', versionRows, 'No version data yet')
      ].join('');

      $('statsBreakdowns').querySelectorAll('img.stats-site-ico').forEach((img) => {
        img.addEventListener(
          'error',
          () => {
            img.hidden = true;
            const fb = img.nextElementSibling;
            if (fb && fb.classList.contains('stats-site-fallback')) {
              fb.hidden = false;
            }
          },
          { once: true }
        );
      });
    }
  }

  const supaMatch = String(cfg.url || '').match(/^https:\/\/([a-z0-9-]+)\.supabase\.co/i);
  const SQL_EDITOR_URL = supaMatch
    ? `https://supabase.com/dashboard/project/${supaMatch[1]}/sql/new`
    : 'https://supabase.com/dashboard';
  if ($('sqlDashLink')) {
    $('sqlDashLink').href = SQL_EDITOR_URL;
  }

  // ── SQL Editor (Read-only) ──
  const SQL_HISTORY_KEY = 'easyfeed:adminSqlHistory';

  function loadSqlHistory() {
    try {
      const parsed = JSON.parse(localStorage.getItem(SQL_HISTORY_KEY) || '[]');
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string' && x.trim()) : [];
    } catch (_err) {
      return [];
    }
  }

  function saveSqlHistory(list) {
    try {
      localStorage.setItem(SQL_HISTORY_KEY, JSON.stringify(list.slice(0, 10)));
    } catch (_err) {
      // Ignore
    }
  }

  function addSqlToHistory(sqlText) {
    const clean = String(sqlText || '').trim();
    if (!clean) return;
    const next = [clean, ...loadSqlHistory().filter((q) => q !== clean)].slice(0, 10);
    saveSqlHistory(next);
    renderSqlHistory();
  }

  function renderSqlHistory() {
    const wrap = $('sqlRecentWrap');
    const listEl = $('sqlRecentList');
    if (!wrap || !listEl) return;
    const items = loadSqlHistory();
    wrap.hidden = items.length === 0;
    listEl.innerHTML = '';
    for (const q of items) {
      const row = document.createElement('div');
      row.className = 'sql-recent-row';
      row.innerHTML = `
        <button type="button" class="sql-recent-text" title="${esc(q)}">${esc(q.replace(/\s+/g, ' '))}</button>
        <button type="button" class="sql-rerun-btn">Rerun</button>
        <button type="button" class="sql-del-btn" aria-label="Remove query" title="Remove">×</button>
      `;
      row.querySelector('.sql-recent-text').onclick = () => {
        if ($('sqlInput')) {
          $('sqlInput').value = q;
          $('sqlInput').focus();
        }
      };
      row.querySelector('.sql-rerun-btn').onclick = () => {
        if ($('sqlInput')) {
          $('sqlInput').value = q;
        }
        runSqlQuery();
      };
      row.querySelector('.sql-del-btn').onclick = () => {
        saveSqlHistory(loadSqlHistory().filter((item) => item !== q));
        renderSqlHistory();
      };
      listEl.appendChild(row);
    }
  }

  function validateReadOnlySql(raw) {
    const cleaned = String(raw || '').trim().replace(/;+\s*$/, '');
    if (!cleaned) return { ok: false, error: 'Enter a SELECT query or pick a preset above.' };
    if (/(--|\/\*|;)/.test(cleaned)) {
      return { ok: false, error: 'Blocked: only a single SELECT query (no multiple statements or comments) is allowed.' };
    }
    if (!/^(select|with)\b/i.test(cleaned)) {
      return { ok: false, error: 'Read-only mode: only SELECT or WITH queries run here. Use Open in Supabase ↗ for edits or schema changes.' };
    }
    if (/\b(insert|update|delete|drop|truncate|alter|create|grant|revoke|replace|copy|call|do|execute|vacuum|lock|set|reset|into)\b/i.test(cleaned)) {
      return { ok: false, error: 'Blocked risky keyword: write or schema changes must be run in Supabase Dashboard ↗.' };
    }
    return { ok: true, cleaned };
  }

  if ($('sqlPresets') && $('sqlInput')) {
    $('sqlPresets').querySelectorAll('[data-sql]').forEach((btn) => {
      btn.onclick = () => {
        $('sqlInput').value = btn.dataset.sql || '';
        $('sqlInput').focus();
      };
    });
  }

  if ($('sqlSaveBtn') && $('sqlInput')) {
    $('sqlSaveBtn').onclick = () => {
      const check = validateReadOnlySql($('sqlInput').value);
      if (!check.ok) {
        if ($('sqlStatus')) $('sqlStatus').textContent = check.error;
        return;
      }
      addSqlToHistory(check.cleaned.endsWith(';') ? check.cleaned : `${check.cleaned};`);
      toast('Query saved ✓');
    };
  }

  if ($('sqlClearHistoryBtn')) {
    $('sqlClearHistoryBtn').onclick = () => {
      saveSqlHistory([]);
      renderSqlHistory();
    };
  }
  renderSqlHistory();

  function renderSqlTable(rows) {
    const out = $('sqlOutput');
    if (!out) return;
    if (!Array.isArray(rows) || rows.length === 0) {
      out.innerHTML = '';
      out.hidden = true;
      return;
    }
    const cols = [...new Set(rows.flatMap((r) => (r && typeof r === 'object' ? Object.keys(r) : [])))];
    const thead = `<thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead>`;
    const tbody = `<tbody>${rows
      .map(
        (r) =>
          `<tr>${cols
            .map((c) => {
              const v = r && r[c] !== undefined && r[c] !== null ? (typeof r[c] === 'object' ? JSON.stringify(r[c]) : String(r[c])) : '';
              return `<td title="${esc(v)}">${esc(v)}</td>`;
            })
            .join('')}</tr>`
      )
      .join('')}</tbody>`;
    out.innerHTML = `<table class="sql-table">${thead}${tbody}</table>`;
    out.hidden = false;
  }

  async function runSqlQuery() {
    if (!$('sqlInput') || !$('sqlRunBtn') || !$('sqlStatus')) return;
    const check = validateReadOnlySql($('sqlInput').value);
    if (!check.ok) {
      if ($('sqlOutput')) $('sqlOutput').hidden = true;
      $('sqlStatus').textContent = check.error;
      return;
    }
    $('sqlRunBtn').disabled = true;
    $('sqlStatus').textContent = 'Running...';
    if ($('sqlOutput')) $('sqlOutput').hidden = true;
    try {
      const res = await supa.rpc('admin_run_sql', { p_sql: check.cleaned });
      addSqlToHistory(check.cleaned.endsWith(';') ? check.cleaned : `${check.cleaned};`);
      const rows = res && Array.isArray(res.rows) ? res.rows : [];
      if (rows.length > 0) {
        renderSqlTable(rows);
        $('sqlStatus').textContent = `${rows.length} row${rows.length === 1 ? '' : 's'} returned.`;
      } else {
        $('sqlStatus').textContent = '0 rows returned.';
      }
    } catch (err) {
      const msg = String((err && err.message) || 'Query failed.');
      if (/admin_run_sql|function/i.test(msg)) {
        $('sqlStatus').textContent = 'Run supabase/02_inbox_and_stats.sql once in Supabase ↗ to enable in-page SELECT queries.';
      } else {
        $('sqlStatus').textContent = msg;
      }
    } finally {
      $('sqlRunBtn').disabled = false;
    }
  }

  if ($('sqlRunBtn')) {
    $('sqlRunBtn').onclick = runSqlQuery;
  }
  if ($('sqlInput')) {
    $('sqlInput').addEventListener('keydown', (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        runSqlQuery();
      }
    });
  }

  // ── System Architecture Notes ──
  const SYS_NOTES = {
    extension: ['Chrome Extension (MV3)', 'Fades feed media in-place, hides ads, stores preferences in chrome.storage.sync, and syncs to Supabase when signed in.'],
    auth: ['Supabase Auth', 'Passwordless 6-digit email OTP codes and Google Sign-In. Separate session keys keep admin login isolated from regular extension accounts.'],
    db: ['PostgreSQL + RLS', 'Tables: profiles (user/admin role & free/premium plan), invites, user_data, feedback, and install_stats protected by Row-Level Security.'],
    local: ['Privacy Boundary', 'Browsing history, full page URLs, and feed text never leave the browser. Only enabled site domains, browser/city summary, and voluntary feedback go to Supabase.']
  };

  function showSysNote(key) {
    document.querySelectorAll('#sysGrid .sys-box').forEach((b) => b.classList.toggle('on', b.dataset.sys === key));
    const [title, desc] = SYS_NOTES[key];
    const extraLink =
      key === 'db'
        ? `<p style="margin:8px 0 0"><a class="link" href="${esc(SQL_EDITOR_URL)}" target="_blank" rel="noopener">Open Supabase SQL Editor ↗</a></p>`
        : '';
    $('sysNote').innerHTML = `<b>${esc(title)}</b><p class="muted" style="margin:4px 0 0">${esc(desc)}</p>${extraLink}`;
  }
  document.querySelectorAll('#sysGrid .sys-box').forEach((b) => (b.onclick = () => showSysNote(b.dataset.sys)));
  showSysNote('extension');

  // ── Data Loading ──
  async function loadAll() {
    const [fb, prof, inv, st, signedIds] = await Promise.all([
      supa.rest('feedback', { query: 'select=*&order=created_at.desc&limit=200' }).catch(() => []),
      supa.rest('profiles', { query: 'select=*&order=created_at.desc' }).catch(() => []),
      supa.rest('invites', { query: 'select=*&order=created_at.asc' }).catch(() => []),
      supa.rest('install_stats', { query: 'select=*&order=updated_at.desc' }).catch(() => []),
      supa.rpc('admin_signed_in_ids').catch(() => null)
    ]);

    feedbackRows = Array.isArray(fb) ? fb : [];
    profiles = Array.isArray(prof) ? prof : [];
    invites = Array.isArray(inv) ? inv : [];
    installStats = Array.isArray(st) ? st : [];

    const signedSet = Array.isArray(signedIds) ? new Set(signedIds) : null;
    drawFeedback();
    drawUsers(signedSet);
    drawStats();
  }

  async function boot() {
    if (!supa.isConfigured()) {
      $('setupCard').hidden = false;
      $('loginCard').hidden = true;
      return;
    }

    try {
      await supa.completeOAuthFromUrl();
    } catch (err) {
      $('loginMsg').textContent = err.message || 'Google sign-in failed.';
    }

    session = await supa.getSession();
    if (!session || !session.user) {
      document.body.classList.add('locked');
      $('loginCard').hidden = false;
      $('dashboard').hidden = true;
      $('accountBar').hidden = true;
      return;
    }

    const meRows = await supa
      .rest('profiles', { query: `id=eq.${encodeURIComponent(session.user.id)}&select=*` })
      .catch(() => []);
    const me = Array.isArray(meRows) && meRows[0] ? meRows[0] : null;
    if (!me || me.role !== 'admin') {
      document.body.classList.add('locked');
      $('loginMsg').textContent = 'This account does not have admin access.';
      await supa.signOut();
      return;
    }

    document.body.classList.remove('locked');
    $('loginCard').hidden = true;
    $('dashboard').hidden = false;
    $('accountBar').hidden = false;
    $('adminWho').textContent = me.email || session.user.email || '';

    const savedTab = localStorage.getItem(TAB_KEY);
    showTab(savedTab && $(`tab-${savedTab}`) ? savedTab : 'users');

    await loadAll();
  }

  boot();
})();
