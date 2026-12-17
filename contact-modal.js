/**
 * Shared popup contact form modal for Easy Feed website pages.
 * Saves messages directly to Easy Feed's Supabase feedback inbox, and optionally
 * forwards an email to Gmail if GMAIL_APPS_SCRIPT_URL is configured.
 */
(function initEasyFeedContactModal() {
  'use strict';

  var SUPA_URL = 'https://bgdgtlwahrlemkofesjt.supabase.co';
  var SUPA_KEY = 'sb_publishable_Sxrd3iZdxxGmxunWfGABWQ_zzXGRfyY';
  var GMAIL_APPS_SCRIPT_URL = '';
  var STYLE_ID = 'efContactModalStyles';
  var MODAL_ID = 'efContactModal';

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement('style');
    style.id = STYLE_ID;
    style.textContent =
      '.ef-modal-backdrop{position:fixed;inset:0;z-index:100;background:rgba(15,23,42,.52);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:20px}' +
      '.ef-modal-backdrop[hidden]{display:none}' +
      '.ef-modal{width:100%;max-width:440px;background:var(--surface,#fff);color:var(--text,#171923);border:1px solid var(--line,#e2e6ef);border-radius:22px;padding:24px 24px 22px;box-shadow:0 26px 60px -18px rgba(15,23,42,.42);position:relative;font-family:var(--body,system-ui,sans-serif)}' +
      '.ef-modal-hd{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:14px}' +
      '.ef-modal-title-wrap{display:flex;align-items:center;gap:10px}' +
      '.ef-modal-ico{width:36px;height:36px;border-radius:11px;background:rgba(108,92,231,.12);color:var(--purple,#6c5ce7);display:grid;place-items:center;flex:none}' +
      '.ef-modal h2{font-family:var(--display,system-ui,sans-serif);font-size:1.35rem;font-weight:700;line-height:1.2;margin:0}' +
      '.ef-modal-sub{font-size:14.5px;color:var(--muted,#55534b);margin:3px 0 0;line-height:1.4}' +
      '.ef-modal-close{width:34px;height:34px;border-radius:10px;border:1px solid var(--line,#e2e6ef);background:transparent;color:var(--muted,#55534b);font-size:20px;line-height:1;cursor:pointer;display:grid;place-items:center;flex:none;transition:border-color .16s ease,color .16s ease}' +
      '.ef-modal-close:hover{border-color:var(--purple,#6c5ce7);color:var(--text,#171923)}' +
      '.ef-modal-form{display:grid;gap:12px}' +
      '.ef-modal-field{display:grid;gap:5px}' +
      '.ef-modal-field label{font-size:13.5px;font-weight:700;color:var(--muted,#55534b)}' +
      '.ef-modal-field input,.ef-modal-field textarea{width:100%;padding:10px 12px;border-radius:12px;border:1px solid var(--line,#e2e6ef);background:var(--ink,#fcfcfd);color:var(--text,#171923);font:inherit;font-size:15px;box-sizing:border-box;transition:border-color .16s ease}' +
      '.ef-modal-field textarea{min-height:108px;resize:vertical;line-height:1.5}' +
      '.ef-modal-field input:focus,.ef-modal-field textarea:focus{outline:none;border-color:var(--purple,#6c5ce7);box-shadow:0 0 0 3px rgba(108,92,231,.16)}' +
      '.ef-modal-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-top:4px;flex-wrap:wrap}' +
      '.ef-modal-status{font-size:13.5px;color:var(--muted,#55534b);min-height:1.2em;flex:1}' +
      '.ef-modal-status.is-ok{color:var(--green,#2e8b57);font-weight:700}' +
      '.ef-modal-status.is-err{color:#dc2626;font-weight:700}' +
      '.ef-modal-submit{min-height:42px;padding:0 20px;border-radius:999px;border:0;background:linear-gradient(100deg,#6c5ce7,#4b3fa8);color:#fff;font:700 15px var(--body,system-ui,sans-serif);cursor:pointer;box-shadow:0 10px 24px -12px rgba(108,92,231,.8);transition:transform .16s ease,opacity .16s ease}' +
      '.ef-modal-submit:hover:not(:disabled){transform:translateY(-1px)}' +
      '.ef-modal-submit:disabled{opacity:.65;cursor:not-allowed}';
    document.head.appendChild(style);
  }

  function makeFeedbackId() {
    return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  function fetchWithTimeout(url, options, timeoutMs) {
    var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, timeoutMs || 10000) : null;
    var reqOpts = options || {};
    if (ctrl) reqOpts.signal = ctrl.signal;
    return fetch(url, reqOpts).finally(function () {
      if (timer) clearTimeout(timer);
    });
  }

  function buildModal() {
    var existing = document.getElementById(MODAL_ID);
    if (existing) return existing;
    injectStyles();

    var backdrop = document.createElement('div');
    backdrop.id = MODAL_ID;
    backdrop.className = 'ef-modal-backdrop';
    backdrop.hidden = true;
    backdrop.setAttribute('role', 'dialog');
    backdrop.setAttribute('aria-modal', 'true');
    backdrop.setAttribute('aria-labelledby', 'efContactTitle');

    backdrop.innerHTML =
      '<div class="ef-modal">' +
        '<div class="ef-modal-hd">' +
          '<div class="ef-modal-title-wrap">' +
            '<span class="ef-modal-ico" aria-hidden="true">' +
              '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M3 7l9 6 9-6"/></svg>' +
            '</span>' +
            '<div>' +
              '<h2 id="efContactTitle">Contact Easy Feed</h2>' +
              '<p class="ef-modal-sub">Questions or feedback? Send us a message.</p>' +
            '</div>' +
          '</div>' +
          '<button type="button" class="ef-modal-close" id="efContactClose" aria-label="Close contact form">&times;</button>' +
        '</div>' +
        '<form class="ef-modal-form" id="efContactForm">' +
          '<div class="ef-modal-field">' +
            '<label for="efContactName">Name</label>' +
            '<input id="efContactName" name="name" type="text" required maxlength="80" placeholder="Your name" autocomplete="name">' +
          '</div>' +
          '<div class="ef-modal-field">' +
            '<label for="efContactEmail">Your email (optional)</label>' +
            '<input id="efContactEmail" name="email" type="email" maxlength="140" placeholder="you@example.com" autocomplete="email">' +
          '</div>' +
          '<div class="ef-modal-field">' +
            '<label for="efContactMessage">Message</label>' +
            '<textarea id="efContactMessage" name="message" required maxlength="2000" placeholder="Write your message..."></textarea>' +
          '</div>' +
          '<div class="ef-modal-foot">' +
            '<span class="ef-modal-status" id="efContactStatus" aria-live="polite"></span>' +
            '<button type="submit" class="ef-modal-submit" id="efContactSubmit">Send message</button>' +
          '</div>' +
        '</form>' +
      '</div>';

    document.body.appendChild(backdrop);

    var form = document.getElementById('efContactForm');
    var nameInput = document.getElementById('efContactName');
    var emailInput = document.getElementById('efContactEmail');
    var msgInput = document.getElementById('efContactMessage');
    var statusEl = document.getElementById('efContactStatus');
    var submitBtn = document.getElementById('efContactSubmit');
    var closeBtn = document.getElementById('efContactClose');

    function closeModal() {
      backdrop.hidden = true;
      document.querySelectorAll('[data-open-contact]').forEach(function (el) {
        el.setAttribute('aria-expanded', 'false');
      });
    }

    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeModal();
    });
    closeBtn.addEventListener('click', closeModal);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !backdrop.hidden) closeModal();
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var nameVal = (nameInput.value || '').trim();
      var emailVal = (emailInput.value || '').trim();
      var msgVal = (msgInput.value || '').trim();
      if (!nameVal || !msgVal) {
        statusEl.className = 'ef-modal-status is-err';
        statusEl.textContent = 'Please enter your name and message.';
        return;
      }

      submitBtn.disabled = true;
      statusEl.className = 'ef-modal-status';
      statusEl.textContent = 'Sending...';

      var formattedText = emailVal
        ? 'From: ' + nameVal + ' (' + emailVal + ')\n\n' + msgVal
        : msgVal;
      var payload = {
        id: makeFeedbackId(),
        category: 'other',
        site_label: 'Website contact',
        version: '',
        name: nameVal.slice(0, 80),
        text: formattedText.slice(0, 2000),
        status: 'new',
        reply: null
      };

      var tasks = [
        fetchWithTimeout(
          SUPA_URL + '/rest/v1/feedback',
          {
            method: 'POST',
            headers: {
              apikey: SUPA_KEY,
              'Content-Type': 'application/json',
              Prefer: 'return=minimal'
            },
            body: JSON.stringify(payload)
          },
          10000
        ).then(function (resp) {
          if (!resp.ok) throw new Error('HTTP ' + resp.status);
        })
      ];

      if (GMAIL_APPS_SCRIPT_URL) {
        tasks.push(
          fetchWithTimeout(
            GMAIL_APPS_SCRIPT_URL,
            {
              method: 'POST',
              mode: 'no-cors',
              headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
              body: JSON.stringify({ name: nameVal, email: emailVal, message: msgVal })
            },
            10000
          ).catch(function () {})
        );
      }

      Promise.all(tasks)
        .then(function () {
          form.reset();
          statusEl.className = 'ef-modal-status is-ok';
          statusEl.textContent = 'Message sent! Thank you for reaching out.';
          setTimeout(function () {
            if (!backdrop.hidden) closeModal();
            statusEl.textContent = '';
            statusEl.className = 'ef-modal-status';
          }, 1800);
        })
        .catch(function (err) {
          statusEl.className = 'ef-modal-status is-err';
          statusEl.textContent =
            err && err.name === 'AbortError'
              ? 'Request timed out. Please try again.'
              : 'Could not send right now. Please try again.';
        })
        .finally(function () {
          submitBtn.disabled = false;
        });
    });

    return backdrop;
  }

  function openModal(trigger) {
    var backdrop = buildModal();
    var statusEl = document.getElementById('efContactStatus');
    var nameInput = document.getElementById('efContactName');
    if (statusEl) {
      statusEl.textContent = '';
      statusEl.className = 'ef-modal-status';
    }
    backdrop.hidden = false;
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
    if (nameInput) setTimeout(function () { nameInput.focus(); }, 20);
  }

  document.querySelectorAll('[data-open-contact]').forEach(function (trigger) {
    trigger.addEventListener('click', function (e) {
      e.preventDefault();
      e.stopPropagation();
      openModal(trigger);
    });
  });
})();
