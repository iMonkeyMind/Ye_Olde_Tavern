# The Prancing Modem

A single-player, 1997-AOL-style D&D tavern chatroom with generative NPCs
driven by an information-metabolism engine (a mini port of the Living
Engine's pure kernel + residual continuum layer).

The LLM API key lives ONLY on the server, in an environment variable.
The browser talks exclusively to the backend's `/api/llm` proxy.

## Run (Grok / xAI)

Requires Node 18+. No npm install — zero dependencies.

    XAI_API_KEY=xai-your-key-here node server.js

Then open http://localhost:3000

## Options

    LLM_MODEL=grok-4.5 XAI_API_KEY=... node server.js   # pick a model (default grok-4.1-fast)
    PORT=8080 XAI_API_KEY=... node server.js            # different port
    ANTHROPIC_API_KEY=sk-ant-... node server.js         # Claude instead of Grok

## Endpoints

- `GET  /`          — the tavern
- `GET  /api/info`  — { provider, model } (used for the dial-up handshake line)
- `POST /api/llm`   — { prompt, temperature } -> { text } (rate-limited ~40/min/IP)

## Files

- `server.js`          — zero-dep Node backend: static hosting + LLM proxy + rate limit
- `public/index.html`  — the whole app (React via CDN, no build step)

## Notes

- The rate limit is a courtesy fence for personal deploys, not real auth.
  If you put this on the public internet, add authentication in front of
  `/api/llm` or anyone can spend your credits.
- NPC state (Γ, CAPE phase, shell signs, altitude, aspect pressure) lives
  in the browser session; refresh = a fresh night at the tavern.
