// Chat widget: text chat + hands-free voice assistant.
// Talks to /api/chat (the Groq key stays on the server).
// Voice uses the browser's built-in speech recognition and speech synthesis (free, no extra keys).
(function () {
  const WELCOME =
    'Hello! I am the Delvastrix Medsys assistant. I can help you find our products, ' +
    'explain what we do, or guide you to the enquiry form. You can type, or tap the microphone and talk to me.';

  const VOICE_GREETING = 'Hello, I am your Delvastrix guide. How can I help you today?';

  const SUGGESTIONS = [
    'What products do you offer?',
    'Tell me about veterinary medicines',
    'How can I make an enquiry?',
  ];

  // Sections the voice guide is allowed to scroll to (whitelist: the model can only pick from these)
  const SECTIONS = { home: 'home', studio: 'studio', about: 'about', video: 'video', products: 'products', featured: 'featured', veterinary: 'veterinary', quality: 'quality', partner: 'partner', contact: 'contact' };

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const synth = window.speechSynthesis;
  const VOICE_OK = !!(SR && synth && window.SpeechSynthesisUtterance);

  const history = []; // { role: 'user' | 'assistant', content: string }
  let busy = false;

  // ----- Build the widget -----
  const MIC_SVG =
    '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="currentColor"><path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2Z"/></svg>';

  const root = document.createElement('div');
  root.className = 'chat-widget';
  root.innerHTML = `
    <button class="chat-launcher" id="chat-launcher" aria-label="Open chat" aria-expanded="false">
      <span class="chat-launcher-icon">&#128172;</span>
      <span class="chat-launcher-text">Chat with us</span>
    </button>
    <section class="chat-panel" id="chat-panel" aria-label="Chat assistant" hidden>
      <header class="chat-header">
        <div>
          <strong>Delvastrix Assistant</strong>
          <small>Type or talk, I am happy to help</small>
        </div>
        <button class="chat-close" id="chat-close" aria-label="Close chat">&times;</button>
      </header>

      <div class="chat-messages" id="chat-messages" aria-live="polite"></div>
      <div class="chat-suggestions" id="chat-suggestions"></div>

      <form class="chat-form" id="chat-form" autocomplete="off">
        <input type="text" id="chat-input" placeholder="Type your question..." maxlength="600" required />
        <button type="button" id="chat-mic" class="chat-mic" aria-label="Talk to the voice assistant" title="Talk to the voice assistant">${MIC_SVG}</button>
        <button type="submit" id="chat-send" aria-label="Send message">Send</button>
      </form>
      <p class="chat-disclaimer" id="chat-disclaimer">AI assistant. It cannot give medical advice. For quotes, use the enquiry form.</p>

      <div class="chat-voice" id="chat-voice" hidden>
        <button type="button" class="voice-orb" id="voice-orb" data-state="idle" aria-label="Voice assistant. Tap to speak or to interrupt.">
          <span class="orb-ring r1"></span><span class="orb-ring r2"></span><span class="orb-ring r3"></span>
          <span class="orb-core">${MIC_SVG}</span>
        </button>
        <p class="voice-status" id="voice-status" role="status" aria-live="polite">Getting ready...</p>
        <div class="voice-captions" id="voice-captions" aria-live="polite"></div>
        <div class="voice-actions">
          <button type="button" class="voice-btn" id="voice-tap">Tap to speak</button>
          <button type="button" class="voice-btn ghost" id="voice-end">Back to text</button>
        </div>
        <p class="voice-hint">Your voice is converted to text by your browser. Allow the microphone when asked.</p>
      </div>
    </section>
  `;
  document.body.appendChild(root);

  const $ = (id) => document.getElementById(id);
  const launcher = $('chat-launcher');
  const panel = $('chat-panel');
  const closeBtn = $('chat-close');
  const messagesEl = $('chat-messages');
  const suggestionsEl = $('chat-suggestions');
  const form = $('chat-form');
  const input = $('chat-input');
  const sendBtn = $('chat-send');
  const micBtn = $('chat-mic');
  const voiceEl = $('chat-voice');
  const orb = $('voice-orb');
  const statusEl = $('voice-status');
  const captionsEl = $('voice-captions');
  const tapBtn = $('voice-tap');
  const endBtn = $('voice-end');

  // ----- Helpers -----
  function addMessage(role, text) {
    const div = document.createElement('div');
    div.className = 'chat-msg ' + (role === 'user' ? 'chat-user' : 'chat-bot');
    div.textContent = text; // textContent keeps it safe from HTML injection
    messagesEl.appendChild(div);
    messagesEl.scrollTop = messagesEl.scrollHeight;
    return div;
  }

  function setBusy(state) {
    busy = state;
    input.disabled = state;
    sendBtn.disabled = state;
  }

  function openChat() {
    panel.hidden = false;
    launcher.setAttribute('aria-expanded', 'true');
    root.classList.add('open');
    if (!voiceActive) input.focus();
  }

  function closeChat() {
    if (voiceActive) endVoice();
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    root.classList.remove('open');
  }

  // The model may add a tag like [[go:products]] to move the visitor; we strip it and return it separately.
  function parseReply(raw) {
    let nav = null;
    const text = String(raw || '')
      .replace(/\[\[\s*go\s*:\s*([a-z]+)\s*\]\]/gi, (_m, id) => {
        const key = String(id).toLowerCase();
        if (SECTIONS[key]) nav = SECTIONS[key];
        return '';
      })
      .replace(/\*\*|__|`/g, '')            // the widget shows plain text, so drop stray markdown marks
      .replace(/^\s*[*-]\s+/gm, '')         // and bullet markers at the start of a line
      .replace(/[ \t]+\n/g, '\n')
      .trim();
    return { text, nav };
  }

  // One round trip to the server. Returns { text, nav }. Throws on failure (and keeps history clean).
  async function ask(message, voice) {
    history.push({ role: 'user', content: message });
    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history, voice: !!voice }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.reply) {
        throw new Error(data.error || 'Something went wrong. Please try again.');
      }
      const parsed = parseReply(data.reply);
      history.push({ role: 'assistant', content: parsed.text });
      return parsed;
    } catch (err) {
      history.pop(); // drop the failed user message
      throw err;
    }
  }

  function goToSection(id) {
    const el = document.getElementById(id);
    if (!el) return;
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  }

  // ----- Text chat -----
  async function send(text) {
    if (busy) return;
    const message = text.trim();
    if (!message) return;

    suggestionsEl.innerHTML = '';
    addMessage('user', message);
    input.value = '';
    setBusy(true);

    const typing = addMessage('assistant', 'Typing...');
    typing.classList.add('chat-typing');

    try {
      const { text: reply } = await ask(message, false);
      typing.classList.remove('chat-typing');
      typing.textContent = reply;
    } catch (err) {
      typing.classList.remove('chat-typing');
      typing.classList.add('chat-error');
      typing.textContent = err.message || 'Something went wrong. Please try again.';
    } finally {
      setBusy(false);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      input.focus();
    }
  }

  // =====================================================================
  //  VOICE ASSISTANT
  // =====================================================================
  let voiceActive = false;
  let recog = null;
  let recogManualStop = false;
  let noSpeechCount = 0;
  let speakToken = 0;
  let speakResolve = null;
  let chosenVoice = null;
  let state = 'idle'; // idle | listening | thinking | speaking

  const LABELS = {
    idle: 'Tap the circle and start talking',
    listening: 'I am listening...',
    thinking: 'Let me think about that...',
    speaking: 'Speaking... tap to interrupt',
  };

  function setState(next, customText) {
    state = next;
    orb.dataset.state = next;
    statusEl.textContent = customText || LABELS[next] || '';
    tapBtn.textContent = next === 'listening' ? 'Send now' : next === 'speaking' ? 'Interrupt' : 'Tap to speak';
    tapBtn.disabled = next === 'thinking';
  }

  function showCaption(who, text) {
    captionsEl.innerHTML = '';
    const p = document.createElement('p');
    p.className = 'cap ' + who;
    p.textContent = text;
    captionsEl.appendChild(p);
    captionsEl.scrollTop = captionsEl.scrollHeight;
  }

  // ---- choose a calm, warm female voice (best available on the visitor's device) ----
  const PREFERRED = [
    /neerja/i, /aria/i, /jenny/i, /sonia/i, /libby/i, /natasha/i, /emma/i, /ava/i,      // natural online voices (Edge)
    /google uk english female/i, /serena/i, /moira/i, /tessa/i, /samantha/i, /karen/i,   // Chrome / Apple
    /heera/i, /zira/i, /hazel/i, /susan/i, /female/i,                                    // Windows / generic
  ];
  const MALE = /\b(david|mark|guy|ryan|alex|daniel|fred|george|james|male|ravi|prabhat|rishi|thomas|oliver)\b/i;

  function pickVoice() {
    const voices = synth.getVoices ? synth.getVoices() : [];
    if (!voices.length) return null;
    const en = voices.filter((v) => /^en/i.test(v.lang));
    const pool = en.length ? en : voices;
    let best = null;
    let bestScore = -1;
    pool.forEach((v) => {
      let score = 0;
      const idx = PREFERRED.findIndex((re) => re.test(v.name));
      if (idx >= 0) score += 100 - idx;
      if (/natural|online/i.test(v.name)) score += 40;
      if (/en-IN/i.test(v.lang)) score += 15;       // familiar accent for most visitors
      else if (/en-(GB|US)/i.test(v.lang)) score += 8;
      if (MALE.test(v.name)) score -= 80;
      if (v.localService === false) score += 2;
      if (score > bestScore) { best = v; bestScore = score; }
    });
    return best;
  }

  function loadVoice() { chosenVoice = pickVoice() || chosenVoice; }
  if (VOICE_OK) {
    loadVoice();
    if (synth.addEventListener) synth.addEventListener('voiceschanged', loadVoice);
  }

  // Make text pleasant to say aloud
  function speakable(text) {
    return text
      .replace(/[*_`#>]/g, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/\s*[\r\n]+\s*/g, '. ')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  // Split into short chunks (max 190 characters: the server voice accepts 200 per request,
  // and some browsers cut off long utterances).
  const MAX_CHUNK = 190;
  function splitSentences(text) {
    const parts = text.match(/[^.!?]+[.!?]*/g) || [text];
    const chunks = [];
    const pushLong = (s) => {
      // break an over-long sentence at commas, then at words
      let line = '';
      s.split(/(,\s*)/).forEach((piece) => {
        if ((line + piece).length <= MAX_CHUNK) { line += piece; return; }
        if (line.trim()) chunks.push(line.trim());
        line = '';
        if (piece.length <= MAX_CHUNK) { line = piece; return; }
        piece.split(/\s+/).forEach((w) => {
          if ((line + ' ' + w).trim().length > MAX_CHUNK) { if (line.trim()) chunks.push(line.trim()); line = w; }
          else line = (line + ' ' + w).trim();
        });
      });
      if (line.trim()) chunks.push(line.trim());
    };
    parts.forEach((p) => {
      const s = p.trim();
      if (!s) return;
      if (s.length <= MAX_CHUNK) chunks.push(s); else pushLong(s);
    });
    return chunks;
  }

  // ---- neural voice from our server (calm female), with the browser voice as a safety net ----
  const player = new Audio();
  player.preload = 'auto';
  let ttsMode = 'server';     // switches to 'browser' for the rest of the visit if the server voice fails
  let playResolve = null;
  // tiny silent clip: playing it from a tap "unlocks" audio on phones so later replies can play
  const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

  function unlockAudio() {
    try { player.src = SILENT_WAV; const p = player.play(); if (p && p.catch) p.catch(() => {}); } catch (_e) { /* ignore */ }
  }

  async function fetchAudio(chunk) {
    const r = await fetch('/api/speak', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: chunk }),
    });
    if (!r.ok) throw new Error('voice unavailable');
    const blob = await r.blob();
    if (!blob.size) throw new Error('empty audio');
    return URL.createObjectURL(blob);
  }

  function playUrl(url) {
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok) => {
        if (settled) return;
        settled = true;
        playResolve = null;
        player.onended = null;
        player.onerror = null;
        URL.revokeObjectURL(url);
        resolve(ok);
      };
      playResolve = () => done(true);
      player.onended = () => done(true);
      player.onerror = () => done(false);
      player.src = url;
      const p = player.play();
      if (p && p.catch) p.catch(() => done(false));
    });
  }

  function speakBrowserChunk(text, onDone) {
    const u = new SpeechSynthesisUtterance(text);
    if (chosenVoice) { u.voice = chosenVoice; u.lang = chosenVoice.lang; } else { u.lang = 'en-IN'; }
    u.rate = 0.92;    // calm, unhurried
    u.pitch = 1.04;   // warm, soft
    u.volume = 1;
    let done = false;
    const advance = () => { if (done) return; done = true; clearTimeout(guard); onDone(); };
    const guard = setTimeout(advance, Math.max(3500, text.length * 110)); // safety net if onend never fires
    u.onend = advance;
    u.onerror = advance;
    try { synth.speak(u); } catch (_e) { advance(); }
  }

  function cancelSpeech() {
    speakToken++;
    try { synth.cancel(); } catch (_e) { /* ignore */ }
    try { player.pause(); } catch (_e) { /* ignore */ }
    if (playResolve) playResolve();
    if (speakResolve) { const r = speakResolve; speakResolve = null; r(); }
  }

  // Speak text softly and slowly. Resolves when finished (or cancelled).
  function speak(text) {
    return new Promise((resolve) => {
      const clean = speakable(text);
      if (!clean) return resolve();
      const myToken = ++speakToken;
      speakResolve = resolve;
      const chunks = splitSentences(clean);
      const audio = [];                       // prefetched audio per chunk
      const getAudio = (i) => audio[i] || (audio[i] = fetchAudio(chunks[i]));
      let i = 0;

      const finish = () => {
        if (speakResolve === resolve) speakResolve = null;
        resolve();
      };

      const next = async () => {
        if (myToken !== speakToken || i >= chunks.length) return finish();
        const idx = i++;
        if (ttsMode === 'server') {
          try {
            const pending = getAudio(idx);
            if (idx + 1 < chunks.length) getAudio(idx + 1).catch(() => {});   // fetch the next sentence while this one plays
            const url = await pending;
            if (myToken !== speakToken) { URL.revokeObjectURL(url); return finish(); }
            const ok = await playUrl(url);
            if (!ok && myToken === speakToken) throw new Error('playback failed');
            return next();
          } catch (_e) {
            if (myToken !== speakToken) return finish();
            ttsMode = 'browser';              // use the built-in voice from now on
          }
        }
        speakBrowserChunk(chunks[idx], next);
      };
      next();
    });
  }

  // ---- listening ----
  function stopRecognition(abort) {
    if (!recog) return;
    recogManualStop = true;
    try { abort ? recog.abort() : recog.stop(); } catch (_e) { /* ignore */ }
  }

  function startListening() {
    if (!voiceActive || busy || state === 'thinking') return;
    cancelSpeech();
    stopRecognition(true);

    let finalText = '';
    let interim = '';
    const r = new SR();
    recog = r;
    recogManualStop = false;
    r.lang = (navigator.language && /^en/i.test(navigator.language)) ? navigator.language : 'en-IN';
    r.interimResults = true;
    r.continuous = false;
    r.maxAlternatives = 1;

    r.onstart = () => { if (recog === r) setState('listening'); };

    r.onresult = (e) => {
      interim = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText += t; else interim += t;
      }
      showCaption('you', (finalText + ' ' + interim).trim());
    };

    r.onerror = (e) => {
      if (recog !== r) return;
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
        endVoice();
        addMessage('assistant', 'I could not use the microphone. Please allow microphone access in your browser, or type your question instead.');
      } else if (e.error === 'no-speech') {
        noSpeechCount++;
      } else if (e.error === 'audio-capture') {
        endVoice();
        addMessage('assistant', 'I could not find a microphone on this device. You can type your question instead.');
      }
      // 'aborted' / 'network' etc. are handled in onend
    };

    r.onend = () => {
      if (recog !== r) return;
      recog = null;
      if (!voiceActive) return;
      const heard = (finalText || interim).trim();
      if (heard) {
        handleUtterance(heard);
      } else if (recogManualStop) {
        if (state === 'listening') setState('idle');   // visitor tapped "Send now" but nothing was said
      } else {
        if (noSpeechCount >= 2) {
          // nobody is talking: close the mic politely instead of listening forever
          noSpeechCount = 0;
          speak('I will be right here whenever you need me.').then(() => { endVoice(); });
          setState('speaking');
        } else {
          setTimeout(() => { if (voiceActive && state !== 'thinking' && state !== 'speaking') startListening(); }, 250);
        }
      }
    };

    try {
      r.start();
    } catch (_e) {
      setTimeout(() => { if (voiceActive) startListening(); }, 400);
    }
  }

  async function handleUtterance(text) {
    noSpeechCount = 0;
    setState('thinking');
    showCaption('you', text);
    addMessage('user', text);
    setBusy(true);
    try {
      const { text: reply, nav } = await ask(text, true);
      addMessage('assistant', reply);
      showCaption('bot', reply);
      if (!voiceActive) return;            // the visitor left voice mode while we were thinking
      setState('speaking');
      if (nav) setTimeout(() => goToSection(nav), 600);
      await speak(reply);
    } catch (err) {
      const msg = err.message || 'Something went wrong. Please try again.';
      const bubble = addMessage('assistant', msg);
      bubble.classList.add('chat-error');
      showCaption('bot', msg);
      if (voiceActive) { setState('speaking'); await speak('Sorry, I had a small problem. Please try once more.'); }
    } finally {
      setBusy(false);
    }
    if (voiceActive) { setState('idle'); startListening(); }   // keep the conversation flowing
  }

  async function startVoice() {
    if (!VOICE_OK) {
      addMessage('assistant', 'Voice is not supported in this browser. Please use Chrome, Edge or Safari, or type your question.');
      return;
    }
    voiceActive = true;
    noSpeechCount = 0;
    unlockAudio();                    // must happen inside the tap so phones allow sound later
    root.classList.add('voice-on');
    voiceEl.hidden = false;
    suggestionsEl.innerHTML = '';
    captionsEl.innerHTML = '';
    loadVoice();
    setState('speaking', 'Hello...');
    showCaption('bot', VOICE_GREETING);
    await speak(VOICE_GREETING);      // called straight from the click, so browsers allow the sound
    if (voiceActive) { setState('idle'); startListening(); }
  }

  function endVoice() {
    voiceActive = false;
    cancelSpeech();
    stopRecognition(true);
    recog = null;
    setState('idle');
    root.classList.remove('voice-on');
    voiceEl.hidden = true;
    setBusy(false);
    input.focus();
  }

  // Tapping the orb / main button: interrupt, send now, or start listening
  function tapVoice() {
    if (!voiceActive) return;
    if (state === 'speaking') { cancelSpeech(); setState('idle'); startListening(); }
    else if (state === 'listening') { stopRecognition(false); }   // finishes with what was heard
    else if (state === 'idle') { startListening(); }
  }

  // ----- Initial content -----
  addMessage('assistant', WELCOME);

  if (VOICE_OK) {
    const talk = document.createElement('button');
    talk.type = 'button';
    talk.className = 'chat-chip chat-chip-voice';
    talk.innerHTML = MIC_SVG.replace('width="20" height="20"', 'width="14" height="14"') + ' Talk to me';
    talk.addEventListener('click', startVoice);
    suggestionsEl.appendChild(talk);
  } else {
    micBtn.hidden = true;
  }

  SUGGESTIONS.forEach((label) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'chat-chip';
    chip.textContent = label;
    chip.addEventListener('click', () => send(label));
    suggestionsEl.appendChild(chip);
  });

  // ----- Events -----
  launcher.addEventListener('click', () => (panel.hidden ? openChat() : closeChat()));
  closeBtn.addEventListener('click', closeChat);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    send(input.value);
  });
  micBtn.addEventListener('click', startVoice);
  orb.addEventListener('click', tapVoice);
  tapBtn.addEventListener('click', tapVoice);
  endBtn.addEventListener('click', endVoice);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) closeChat();
  });
  window.addEventListener('pagehide', () => { try { synth && synth.cancel(); } catch (_e) { /* ignore */ } });
})();
