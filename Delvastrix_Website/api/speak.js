// Vercel serverless function: text-to-speech for the voice assistant (Groq Orpheus, calm female voice).
// The API key is read from GROQ_API_KEY (never from the browser).
// If anything fails, the website falls back to the visitor's built-in browser voice.

const TTS_URL = 'https://api.groq.com/openai/v1/audio/speech';
const MODEL = process.env.GROQ_TTS_MODEL || 'canopylabs/orpheus-v1-english';
const VOICE = process.env.GROQ_TTS_VOICE || 'hannah';   // female voices: hannah, diana, autumn

const MAX_CHARS = 200;        // the model accepts at most 200 characters per request
const RATE_LIMIT = 80;        // speech requests per IP per window
const RATE_WINDOW_MS = 10 * 60 * 1000;

const hits = new Map();       // simple in-memory rate limit (per server instance)

function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  return (fwd ? String(fwd).split(',')[0].trim() : req.socket && req.socket.remoteAddress) || 'unknown';
}

function rateLimited(ip) {
  const now = Date.now();
  const entry = hits.get(ip) || { count: 0, start: now };
  if (now - entry.start > RATE_WINDOW_MS) {
    entry.count = 0;
    entry.start = now;
  }
  entry.count += 1;
  hits.set(ip, entry);
  return entry.count > RATE_LIMIT;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) return res.status(500).json({ error: 'Voice is not configured yet.' });

  if (rateLimited(clientIp(req))) {
    return res.status(429).json({ error: 'Too many voice requests. Please try again in a few minutes.' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = null; }
  }
  const text = body && typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > MAX_CHARS) {
    return res.status(400).json({ error: 'Invalid request.' });
  }

  try {
    const upstream = await fetch(TTS_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: MODEL,
        input: text,
        voice: VOICE,
        response_format: 'wav',
      }),
    });

    if (!upstream.ok) {
      const detail = await upstream.text();
      console.error('Groq TTS error', upstream.status, detail.slice(0, 500));
      return res.status(502).json({ error: 'Voice is unavailable right now.' });
    }

    const audio = Buffer.from(await upstream.arrayBuffer());
    res.setHeader('Content-Type', 'audio/wav');
    res.setHeader('Content-Length', String(audio.length));
    return res.status(200).send(audio);
  } catch (err) {
    console.error('Speak function error', err);
    return res.status(500).json({ error: 'Voice is unavailable right now.' });
  }
};
