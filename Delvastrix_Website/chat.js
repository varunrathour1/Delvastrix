// Chat widget: builds the UI and talks to /api/chat (the key stays on the server).
(function () {
  const WELCOME =
    'Hello! I am the Delvastrix Medsys assistant. I can help you find our products, ' +
    'explain what we do, or guide you to the enquiry form. What are you looking for?';

  const SUGGESTIONS = [
    'What products do you offer?',
    'Tell me about veterinary medicines',
    'How can I make an enquiry?',
  ];

  const history = []; // { role: 'user' | 'assistant', content: string }
  let busy = false;

  // ----- Build the widget -----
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
          <small>Ask about our products</small>
        </div>
        <button class="chat-close" id="chat-close" aria-label="Close chat">&times;</button>
      </header>
      <div class="chat-messages" id="chat-messages" aria-live="polite"></div>
      <div class="chat-suggestions" id="chat-suggestions"></div>
      <form class="chat-form" id="chat-form" autocomplete="off">
        <input type="text" id="chat-input" placeholder="Type your question..." maxlength="600" required />
        <button type="submit" id="chat-send" aria-label="Send message">Send</button>
      </form>
      <p class="chat-disclaimer">AI assistant. It cannot give medical advice. For quotes, use the enquiry form.</p>
    </section>
  `;
  document.body.appendChild(root);

  const launcher = document.getElementById('chat-launcher');
  const panel = document.getElementById('chat-panel');
  const closeBtn = document.getElementById('chat-close');
  const messagesEl = document.getElementById('chat-messages');
  const suggestionsEl = document.getElementById('chat-suggestions');
  const form = document.getElementById('chat-form');
  const input = document.getElementById('chat-input');
  const sendBtn = document.getElementById('chat-send');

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
    input.focus();
  }

  function closeChat() {
    panel.hidden = true;
    launcher.setAttribute('aria-expanded', 'false');
    root.classList.remove('open');
  }

  async function send(text) {
    if (busy) return;
    const message = text.trim();
    if (!message) return;

    suggestionsEl.innerHTML = '';
    addMessage('user', message);
    history.push({ role: 'user', content: message });
    input.value = '';
    setBusy(true);

    const typing = addMessage('assistant', 'Typing...');
    typing.classList.add('chat-typing');

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: history }),
      });
      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data.reply) {
        throw new Error(data.error || 'Something went wrong. Please try again.');
      }

      typing.classList.remove('chat-typing');
      typing.textContent = data.reply;
      history.push({ role: 'assistant', content: data.reply });
    } catch (err) {
      typing.classList.remove('chat-typing');
      typing.classList.add('chat-error');
      typing.textContent = err.message || 'Something went wrong. Please try again.';
      history.pop(); // drop the failed user message so history stays clean
    } finally {
      setBusy(false);
      messagesEl.scrollTop = messagesEl.scrollHeight;
      input.focus();
    }
  }

  // ----- Initial content -----
  addMessage('assistant', WELCOME);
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
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !panel.hidden) closeChat();
  });
})();
