/* server.js — The Prancing Modem backend.
   Zero dependencies. Requires Node >= 18 (built-in fetch).

   The API key lives HERE, in an environment variable, and never
   reaches the browser. The frontend only ever calls /api/llm.

   Run:
     XAI_API_KEY=xai-...   node server.js            (Grok)
     LLM_MODEL=grok-4.5 XAI_API_KEY=... node server.js
     ANTHROPIC_API_KEY=... node server.js            (Claude fallback)

   Then open http://localhost:3000
*/

const http = require("http");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const XAI_KEY = process.env.XAI_API_KEY || "";
const ANTHROPIC_KEY = process.env.ANTHROPIC_API_KEY || "";
const MODEL =
  process.env.LLM_MODEL || (XAI_KEY ? "grok-4.1-fast" : "claude-sonnet-4-6");
const PROVIDER = XAI_KEY ? "xai" : ANTHROPIC_KEY ? "anthropic" : "none";

const PUBLIC_DIR = path.join(__dirname, "public");
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

/* ----------------------------- LLM proxy ---------------------------- */

async function llm(prompt, temperature) {
  if (PROVIDER === "xai") {
    const res = await fetch("https://api.x.ai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${XAI_KEY}`,
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1000,
        temperature: typeof temperature === "number" ? temperature : 0.9,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`xAI ${res.status}: ${detail.slice(0, 200)}`);
    }
    const data = await res.json();
    return (data.choices?.[0]?.message?.content || "").trim();
  }
  if (PROVIDER === "anthropic") {
    const res = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": ANTHROPIC_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1000,
        temperature: typeof temperature === "number" ? temperature : 0.9,
        messages: [{ role: "user", content: prompt }],
      }),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Anthropic ${res.status}: ${detail.slice(0, 200)}`);
    }
    const data = await res.json();
    return (data.content || []).map((b) => b.text || "").join("").trim();
  }
  throw new Error(
    "No API key configured. Start the server with XAI_API_KEY=... (or ANTHROPIC_API_KEY=...)."
  );
}

/* ------------------------------ helpers ----------------------------- */

function readBody(req, limit = 64 * 1024) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (c) => {
      size += c.length;
      if (size > limit) {
        reject(new Error("body too large"));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function sendJSON(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  res.end(body);
}

function serveStatic(res, urlPath) {
  const safe = path.normalize(urlPath).replace(/^(\.\.[/\\])+/, "");
  let file = path.join(PUBLIC_DIR, safe === "/" || safe === "\\" ? "index.html" : safe);
  if (!file.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    return res.end("forbidden");
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404);
      return res.end("not found");
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(data);
  });
}

/* ------------------------------- server ----------------------------- */

// naive per-IP rate limit so a public deploy can't drain your credits
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const windowMs = 60_000, max = 40;
  const arr = (hits.get(ip) || []).filter((t) => now - t < windowMs);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > max;
}

http
  .createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host}`);

    if (url.pathname === "/api/info" && req.method === "GET") {
      return sendJSON(res, 200, { provider: PROVIDER, model: MODEL });
    }

    if (url.pathname === "/api/llm" && req.method === "POST") {
      const ip = req.socket.remoteAddress || "?";
      if (rateLimited(ip)) return sendJSON(res, 429, { error: "slow down, traveler" });
      try {
        const { prompt, temperature } = JSON.parse(await readBody(req));
        if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 20_000) {
          return sendJSON(res, 400, { error: "bad prompt" });
        }
        const text = await llm(prompt, temperature);
        return sendJSON(res, 200, { text });
      } catch (e) {
        return sendJSON(res, 502, { error: String(e.message || e) });
      }
    }

    if (req.method === "GET") return serveStatic(res, url.pathname);

    res.writeHead(405);
    res.end();
  })
  .listen(PORT, () => {
    console.log(`The Prancing Modem is open at http://localhost:${PORT}`);
    console.log(`  provider: ${PROVIDER}   model: ${MODEL}`);
    if (PROVIDER === "none")
      console.log("  WARNING: no API key set — the patrons will be very quiet.");
  });
