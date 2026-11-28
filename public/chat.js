// Ask Yash InfoTech — multilingual (English / हिंदी / मराठी) chat with voice input and spoken replies.
(() => {
  const $ = (s) => document.querySelector(s);
  const fab = $('#chatFab'), box = $('#chat'), body = $('#chatBody'), chips = $('#chatChips'), form = $('#chatForm'), input = $('#chatText');
  const micBtn = $('#chatMic'), spkBtn = $('#chatSpeak'), listenBar = $('#chatListen'), listenTxt = $('#listenTxt');
  if (!fab || !box) return;
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } } };

  const UI = {
    en: { ph: 'Ask about programmes, fees, hostel…', sub: 'Admission assistant · voice & text', listen: 'Listening… speak now', stop: 'Stop', heard: 'Heard:', noMic: 'Voice input is not supported in this browser — please type, or use Chrome / Edge.', micBlocked: 'Microphone permission is blocked. Allow it from the 🔒 icon in the address bar.', spkOn: 'Voice replies ON', spkOff: 'Voice replies OFF', listenBtn: '🔊 Listen', err: 'I could not connect just now. Please try again.', code: 'en-IN' },
    hi: { ph: 'कोर्स, फीस, हॉस्टल के बारे में पूछें…', sub: 'प्रवेश सहायक · बोलें या लिखें', listen: 'सुन रहा हूँ… अब बोलिए', stop: 'रोकें', heard: 'सुना:', noMic: 'इस ब्राउज़र में आवाज़ से पूछना उपलब्ध नहीं है — कृपया टाइप करें या Chrome / Edge इस्तेमाल करें।', micBlocked: 'माइक्रोफ़ोन की अनुमति बंद है। एड्रेस बार के 🔒 आइकन से अनुमति दें।', spkOn: 'आवाज़ में जवाब चालू', spkOff: 'आवाज़ में जवाब बंद', listenBtn: '🔊 सुनें', err: 'अभी कनेक्ट नहीं हो पाया। कृपया फिर से कोशिश करें।', code: 'hi-IN' },
    mr: { ph: 'अभ्यासक्रम, फी, वसतिगृह याबद्दल विचारा…', sub: 'प्रवेश सहाय्यक · बोला किंवा लिहा', listen: 'ऐकत आहे… आता बोला', stop: 'थांबा', heard: 'ऐकले:', noMic: 'या ब्राउझरमध्ये आवाजाने विचारण्याची सोय नाही — कृपया टाइप करा किंवा Chrome / Edge वापरा.', micBlocked: 'मायक्रोफोनची परवानगी बंद आहे. ॲड्रेस बारमधील 🔒 चिन्हावरून परवानगी द्या.', spkOn: 'आवाजात उत्तरे सुरू', spkOff: 'आवाजात उत्तरे बंद', listenBtn: '🔊 ऐका', err: 'आत्ता कनेक्ट होऊ शकले नाही. कृपया पुन्हा प्रयत्न करा.', code: 'mr-IN' },
  };
  const nav = (navigator.language || '').toLowerCase();
  let lang = ['en', 'hi', 'mr'].includes(store.get('yitChatLang')) ? store.get('yitChatLang') : nav.startsWith('mr') ? 'mr' : nav.startsWith('hi') ? 'hi' : 'en';
  let speakOn = store.get('yitChatSpeak') === '1';
  let started = false, busy = false;

  // ---------- safe mini-markdown ----------
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = (t) => esc(t).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>').replace(/\n/g, '<br>');
  function add(role, text) {
    const d = document.createElement('div'); d.className = `msg ${role}`;
    if (role === 'bot') d.innerHTML = md(text); else d.textContent = text;
    body.appendChild(d); body.scrollTop = body.scrollHeight; return d;
  }
  function addSay(el, text, l) {
    if (!('speechSynthesis' in window)) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'say'; b.textContent = UI[l].listenBtn;
    b.addEventListener('click', () => speak(text, l)); el.appendChild(document.createElement('br')); el.appendChild(b);
  }
  function setChips(list) {
    chips.innerHTML = '';
    (list || []).forEach((c) => { const b = document.createElement('button'); b.type = 'button'; b.textContent = c; b.addEventListener('click', () => ask(c)); chips.appendChild(b); });
  }
  function applyLang(l) {
    lang = l; store.set('yitChatLang', l);
    document.querySelectorAll('#chatLang button').forEach((b) => b.classList.toggle('on', b.dataset.l === l));
    input.placeholder = UI[l].ph; $('#chatSub').textContent = UI[l].sub; $('#listenStop').textContent = UI[l].stop;
    if (rec) rec.lang = UI[l].code;
  }
  async function greet() {
    try { const r = await fetch('/api/chat/welcome?lang=' + lang); const j = await r.json(); const m = add('bot', j.reply); addSay(m, j.reply, lang); setChips(j.chips); if (speakOn) speak(j.reply, lang); }
    catch { add('bot', UI[lang].err); }
  }

  // ---------- spoken replies ----------
  const synth = window.speechSynthesis;
  const clean = (t) => String(t).replace(/\*\*/g, '').replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}\u{20E3}]/gu, '').replace(/•/g, '').replace(/→/g, ', ').replace(/\n+/g, '. ').replace(/\s+/g, ' ').trim();
  function voiceFor(l) {
    const vs = synth ? synth.getVoices() : []; const want = UI[l].code.toLowerCase();
    return vs.find((v) => v.lang.toLowerCase().replace('_', '-') === want) || vs.find((v) => v.lang.toLowerCase().startsWith(l)) || (l === 'mr' ? vs.find((v) => v.lang.toLowerCase().startsWith('hi')) : null) || (l === 'en' ? vs.find((v) => /^en/i.test(v.lang)) : null) || null;
  }
  function speak(text, l) {
    if (!synth) return; synth.cancel();
    const u = new SpeechSynthesisUtterance(clean(text)); const v = voiceFor(l || lang);
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = UI[l || lang].code;
    u.rate = 1; u.pitch = 1.03;
    u.onstart = () => box.classList.add('speaking'); u.onend = u.onerror = () => box.classList.remove('speaking');
    synth.speak(u);
  }
  if (synth) synth.onvoiceschanged = () => synth.getVoices();
  function setSpeak(on) { speakOn = on; store.set('yitChatSpeak', on ? '1' : '0'); spkBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); spkBtn.textContent = on ? '🔊' : '🔈'; spkBtn.title = on ? UI[lang].spkOn : UI[lang].spkOff; if (!on && synth) synth.cancel(); }
  if (!synth) spkBtn.hidden = true;
  spkBtn.addEventListener('click', () => setSpeak(!speakOn));

  // ---------- voice input ----------
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  let rec = null, heard = '', voiceTurn = false;
  if (SR) {
    rec = new SR(); rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => { heard = Array.from(e.results).map((r) => r[0].transcript).join(' '); listenTxt.textContent = heard; input.value = heard; };
    rec.onerror = (e) => { stopListen(); if (e.error === 'not-allowed' || e.error === 'service-not-allowed') add('bot', UI[lang].micBlocked); };
    rec.onend = () => { const t = heard.trim(); stopListen(); if (t) { voiceTurn = true; ask(t); } };
  }
  function startListen() {
    if (!rec) { add('bot', UI[lang].noMic); return; }
    if (synth) synth.cancel();
    heard = ''; rec.lang = UI[lang].code; listenTxt.textContent = UI[lang].listen; listenBar.hidden = false; box.classList.add('listening');
    try { rec.start(); } catch { /* already started */ }
  }
  function stopListen() { listenBar.hidden = true; box.classList.remove('listening'); }
  micBtn.addEventListener('click', () => (box.classList.contains('listening') ? rec && rec.stop() : startListen()));
  $('#listenStop').addEventListener('click', () => rec && rec.stop());

  // ---------- open / close ----------
  function open() {
    box.hidden = false; fab.classList.add('open'); fab.setAttribute('aria-expanded', 'true');
    if (!started) { started = true; applyLang(lang); setSpeak(speakOn); greet(); }
    setTimeout(() => input.focus(), 150);
  }
  function close() { box.hidden = true; fab.classList.remove('open'); fab.setAttribute('aria-expanded', 'false'); if (synth) synth.cancel(); if (rec && box.classList.contains('listening')) rec.abort(); stopListen(); fab.focus(); }
  fab.addEventListener('click', () => (box.hidden ? open() : close()));
  $('#chatClose').addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !box.hidden) close(); });
  $('#chatLang').addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b || b.dataset.l === lang) return; if (synth) synth.cancel(); applyLang(b.dataset.l); greet(); });

  // ---------- ask ----------
  async function ask(text) {
    text = String(text || '').trim(); if (!text || busy) return;
    const spoken = voiceTurn; voiceTurn = false;
    busy = true; add('me', text); input.value = ''; if (synth) synth.cancel();
    const typing = add('bot', ''); typing.innerHTML = '<span class="typing"><i></i><i></i><i></i></span>';
    try {
      const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ message: text, lang }) });
      const j = await r.json(); await new Promise((res) => setTimeout(res, 380));
      if (j.lang && j.lang !== lang) applyLang(j.lang);
      typing.innerHTML = md(j.reply || UI[lang].err); addSay(typing, j.reply || '', j.lang || lang);
      setChips(j.chips);
      if (speakOn || spoken) speak(j.reply || '', j.lang || lang);
      if (j.action === 'callback') setTimeout(() => { close(); window.dispatchEvent(new Event('yit:callback')); }, 1600);
    } catch { typing.innerHTML = md(UI[lang].err); }
    finally { busy = false; body.scrollTop = body.scrollHeight; }
  }
  form.addEventListener('submit', (e) => { e.preventDefault(); ask(input.value); });
  input.addEventListener('input', () => { if (synth && synth.speaking) synth.cancel(); });

  setTimeout(() => { if (!started) fab.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.07)' }, { transform: 'scale(1)' }], { duration: 650, iterations: 2 }); }, 10000);
})();
