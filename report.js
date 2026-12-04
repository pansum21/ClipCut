// "Report a problem" (English + Hindi cleanly separated). Everything here is user-triggered; see report.py for what is removed from the text.
(() => {
  const css = `
  #rp-btn{display:none !important;}
  #rp-dlg{
    width:min(680px,94vw);
    max-height:88vh;
    overflow-y:auto;
    background:#ffffff;
    color:#0f172a;
    border:1.5px solid #cbd5e1;
    border-radius:18px;
    padding:24px 26px;
    font:14px/1.5 'Plus Jakarta Sans',system-ui,-apple-system,sans-serif;
    box-shadow:0 20px 40px -10px rgba(0,0,0,0.18);
    scrollbar-width:thin;
  }
  #rp-dlg::backdrop{background:rgba(15,23,42,0.45);backdrop-filter:blur(3px);}
  #rp-dlg h2{margin:0 0 6px;font-size:20px;font-weight:800;color:#0f172a;}
  #rp-dlg .rp-card{background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px 16px;margin:12px 0;}
  #rp-dlg .rp-card b{display:block;margin-bottom:4px;font-weight:700;color:#0f172a;}
  #rp-dlg .rp-safe{border-color:#86efac;background:#f0fdf4;}
  #rp-dlg .rp-safe b{color:#166534;}
  #rp-dlg p{margin:4px 0;color:#475569;font-size:13px;line-height:1.5;}
  #rp-dlg textarea{width:100%;box-sizing:border-box;background:#ffffff;color:#0f172a;border:1.5px solid #cbd5e1;border-radius:8px;padding:10px;font:12px/1.4 'JetBrains Mono',ui-monospace,Consolas,monospace;outline:none;}
  #rp-dlg textarea:focus{border-color:#7c3aed;}
  #rp-dlg button,#rp-dlg a.rp-a{background:linear-gradient(135deg,#7c3aed,#9333ea);color:#ffffff;border:0;border-radius:8px;padding:8px 16px;font:700 13px 'Plus Jakarta Sans',system-ui,sans-serif;cursor:pointer;text-decoration:none;display:inline-block;margin-top:8px;box-shadow:0 4px 12px rgba(124,58,237,0.25);}
  #rp-dlg button[disabled]{opacity:.5;cursor:not-allowed;box-shadow:none;}
  #rp-dlg .rp-x{background:#f1f5f9;color:#475569;border:1px solid #cbd5e1;box-shadow:none;}
  #rp-dlg label.rp-c{display:flex;gap:8px;align-items:center;margin-top:10px;color:#334155;font-size:13px;cursor:pointer;}
  #rp-msg{margin-top:8px;font-weight:600;color:#16a34a;font-size:13px;}

  body.theme-matte-dark #rp-dlg{
    background:#111827;
    color:#f9fafb;
    border-color:#374151;
    box-shadow:0 25px 50px -12px rgba(0,0,0,0.6);
  }
  body.theme-matte-dark #rp-dlg h2{color:#f9fafb;}
  body.theme-matte-dark #rp-dlg .rp-card{background:#1f2937;border-color:#374151;}
  body.theme-matte-dark #rp-dlg .rp-card b{color:#f9fafb;}
  body.theme-matte-dark #rp-dlg .rp-safe{border-color:#15803d;background:rgba(22,101,52,0.2);}
  body.theme-matte-dark #rp-dlg .rp-safe b{color:#86efac;}
  body.theme-matte-dark #rp-dlg p{color:#94a3b8;}
  body.theme-matte-dark #rp-dlg textarea{background:#0b0f19;color:#f9fafb;border-color:#374151;}
  body.theme-matte-dark #rp-dlg .rp-x{background:#1f2937;color:#94a3b8;border-color:#374151;}
  body.theme-matte-dark #rp-dlg label.rp-c{color:#cbd5e1;}`;
  const st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  const el = (tag, props = {}, ...kids) => {
    const n = Object.assign(document.createElement(tag), props);
    kids.forEach(k => n.append(k)); return n;
  };

  const STRINGS = {
    en: {
      btn: "Report a problem",
      title: "Report a problem",
      intro: "Something broke? Tell me and I can fix it for everyone. You choose how much to share. Nothing is sent unless you press a button.",
      placeholder: "What went wrong? (optional)",
      c1_title: "1 · GitHub issue (safest)",
      c1_desc: "Opens a pre-filled page on GitHub. You read it, edit it, and press Submit yourself. It is public, so we remove links, user names, e-mails and IP addresses first.",
      c1_btn: "Open GitHub issue",
      c2_title: "2 · Download diagnostics file",
      c2_desc: "Saves the same text as a file. Send it to me yourself (GitHub, Instagram DM, WhatsApp). Your log stays on your computer until you share it.",
      c2_btn: "Download diagnostics",
      c3_title: "3 · Send directly to developer (optional)",
      c3_desc: "If you want a fix quickly, send the text below straight to me. Only technical details: versions and error messages. No personal data, no videos, no links. Used only to fix PANSUM ClipCut. If you prefer not to, use option 1 or 2.",
      consent: "I have read this text and allow sending it.",
      send_btn: "Send directly",
      close: "Close",
      no_direct: "Direct sending is not set up in this version. Use option 1 or 2."
    },
    hi: {
      btn: "समस्या बताएँ",
      title: "समस्या की रिपोर्ट करें",
      intro: "कुछ ठीक से नहीं चला? बताइए, मैं इसे आपके लिए ठीक कर दूँगा। कितना शेयर करना है, यह आप तय करते हैं। बटन दबाए बिना कुछ नहीं भेजा जाता।",
      placeholder: "क्या दिक्कत आई? (वैकल्पिक)",
      c1_title: "1 · GitHub पर रिपोर्ट (सबसे सुरक्षित)",
      c1_desc: "GitHub का भरा हुआ पेज खुलेगा। आप पढ़कर बदल सकते हैं और Submit खुद दबाते हैं। यह सार्वजनिक होता है, इसलिए लिंक, यूज़र नाम, ईमेल और IP पहले ही हटा दिए जाते हैं।",
      c1_btn: "GitHub पर बताएँ",
      c2_title: "2 · डायग्नोस्टिक फ़ाइल डाउनलोड करें",
      c2_desc: "यही जानकारी एक फ़ाइल में सेव होती है। इसे आप खुद भेज सकते हैं (GitHub, Instagram DM, WhatsApp)। जब तक आप शेयर नहीं करते, लॉग आपके कंप्यूटर पर ही रहता है।",
      c2_btn: "फ़ाइल डाउनलोड करें",
      c3_title: "3 · सीधे डेवलपर को भेजें (वैकल्पिक)",
      c3_desc: "अगर जल्दी समाधान चाहिए तो नीचे का टेक्स्ट सीधे मुझे भेजें। सिर्फ़ तकनीकी जानकारी: वर्शन और एरर संदेश। कोई निजी डेटा, वीडियो या लिंक नहीं। सिर्फ़ PANSUM ClipCut ठीक करने के लिए। नहीं भेजना चाहते तो ऊपर का विकल्प 1 या 2 चुनें।",
      consent: "मैंने यह टेक्स्ट पढ़ लिया है और भेजने की अनुमति देता/देती हूँ।",
      send_btn: "सीधे भेजें",
      close: "बंद करें",
      no_direct: "इस वर्शन में सीधे भेजने की सुविधा उपलब्ध नहीं है, कृपया विकल्प 1 या 2 का उपयोग करें।"
    }
  };

  const getLang = () => (document.documentElement.lang === 'hi' || localStorage.getItem('pansum_lang') === 'hi') ? 'hi' : 'en';

  const btn = el('button', { id: 'rp-btn', type: 'button' });
  const dlg = el('dialog', { id: 'rp-dlg' });
  const h2 = el('h2');
  const introP = el('p');
  const note = el('textarea', { rows: 2 });
  const diag = el('textarea', { rows: 9, readOnly: true });
  const consent = el('input', { type: 'checkbox', id: 'rp-consent' });
  const consentSpan = el('span');
  const sendBtn = el('button', { type: 'button', disabled: true });
  const issueA = el('a', { className: 'rp-a', target: '_blank', rel: 'noopener' });
  const dlA = el('a', { className: 'rp-a' });
  const closeBtn = el('button', { className: 'rp-x', type: 'button', onclick: () => dlg.close() });
  const msg = el('div', { id: 'rp-msg' });
  let canSend = false, timer = 0;

  const c1Title = el('b');
  const c1Desc = el('p');
  const c2Title = el('b');
  const c2Desc = el('p');
  const c3Title = el('b');
  const c3Desc = el('p');

  const card1 = el('div', { className: 'rp-card rp-safe' }, c1Title, c1Desc, issueA);
  const card2 = el('div', { className: 'rp-card' }, c2Title, c2Desc, dlA);
  const card3 = el('div', { className: 'rp-card' }, c3Title, c3Desc, diag, el('label', { className: 'rp-c' }, consent, consentSpan), sendBtn, msg);

  dlg.append(h2, introP, note, card1, card2, card3, closeBtn);
  document.body.append(btn, dlg);

  const applyLang = () => {
    const s = STRINGS[getLang()];
    btn.textContent = s.btn;
    h2.textContent = s.title;
    introP.textContent = s.intro;
    note.placeholder = s.placeholder;
    c1Title.textContent = s.c1_title;
    c1Desc.textContent = s.c1_desc;
    issueA.textContent = s.c1_btn;
    c2Title.textContent = s.c2_title;
    c2Desc.textContent = s.c2_desc;
    dlA.textContent = s.c2_btn;
    c3Title.textContent = s.c3_title;
    c3Desc.textContent = s.c3_desc;
    consentSpan.textContent = s.consent;
    sendBtn.textContent = s.send_btn;
    closeBtn.textContent = s.close;
  };
  applyLang();

  const api = p => (window.apiUrl ? window.apiUrl(p) : p);
  const refresh = async () => {
    applyLang();
    try {
      const r = await fetch(api('/report/info?note=' + encodeURIComponent(note.value)));
      const j = await r.json();
      diag.value = j.diagnostics; issueA.href = j.issue_url;
      dlA.href = api('/report/download?note=' + encodeURIComponent(note.value)); dlA.download = 'pansum-clipcut-diagnostics.txt';
      canSend = !!j.can_send;
      if (!canSend) msg.textContent = STRINGS[getLang()].no_direct;
      sendBtn.disabled = !(consent.checked && canSend);
    } catch (e) { diag.value = 'Could not read diagnostics: ' + e.message; }
  };
  btn.onclick = () => { applyLang(); msg.textContent = ''; dlg.showModal(); refresh(); };
  note.oninput = () => { clearTimeout(timer); timer = setTimeout(refresh, 400); };
  consent.onchange = () => { sendBtn.disabled = !(consent.checked && canSend); };
  sendBtn.onclick = async () => {
    sendBtn.disabled = true; msg.textContent = '…';
    try {
      const r = await fetch(api('/report/send'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ consent: consent.checked, note: note.value }) });
      const j = await r.json();
      msg.textContent = j.message || j.detail || 'Done';
    } catch (e) { msg.textContent = 'Could not send: ' + e.message; }
    sendBtn.disabled = !(consent.checked && canSend);
  };

  // Errors the page itself catches are written to the local log (server removes links/paths). Never loops on its own failures.
  let logging = false;
  const logErr = (stage, error) => {
    if (logging) return; logging = true;
    fetch(api('/report/log'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ stage, error: String(error).slice(0, 600) }) })
      .catch(() => {}).finally(() => { logging = false; });
  };
  addEventListener('unhandledrejection', e => logErr('page', (e.reason && e.reason.message) || e.reason));
  addEventListener('error', e => logErr('page', e.message));
})();
