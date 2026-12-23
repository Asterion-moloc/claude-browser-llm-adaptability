# browser-agent

Let **any AI model** control a real web browser: OpenAI, Claude, Gemini, DeepSeek, Groq, OpenRouter, or a local model in Ollama or LM Studio.

## How it works

```
 ┌──────────┐  page as text (numbered elements)  ┌───────────┐
 │ Browser  │ ─────────────────────────────────► │ Any LLM   │
 │(Chrome / │                                     │           │
 │Playwright│ ◄───────────────────────────────── │           │
 └──────────┘  {"action":"click","id":12}        └───────────┘
```

1. The page is turned into plain text: the URL, the visible text, and a numbered list of clickable or typeable elements.
2. The model answers with a single JSON action such as `click`, `type`, `goto`, `scroll` or `done`.
3. The action runs, the page is read again, and the loop repeats until the model says `done`.

It doesn't rely on native tool calling, so any chat model that can output JSON works. Vision is optional (`--vision`).

## Install

```bash
npm install
npx playwright install chromium
```

## Use

```bash
# OpenAI
export OPENAI_API_KEY=sk-...
node cli.js --provider openai --model gpt-4o --headed "Find the top story on news.ycombinator.com"

# Claude
export ANTHROPIC_API_KEY=...
node cli.js --provider anthropic --model claude-sonnet-5-5 "..."

# Gemini
export GEMINI_API_KEY=...
node cli.js --provider gemini --model gemini-2.5-flash "..."

# Free and local, with Ollama (use a capable model, e.g. qwen2.5:14b or llama3.1:8b)
node cli.js --provider ollama --model qwen2.5:14b "..."

# Any other OpenAI-compatible server
node cli.js --base-url https://my-server/v1 --api-key KEY --model my-model "..."
```

## Use your own Chrome (your logins)

To work in your logged-in browser the way Claude in Chrome does, start Chrome with remote debugging, then attach:

```bash
# macOS
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --remote-debugging-port=9222 --user-data-dir="$HOME/.chrome-agent"
# Windows
"C:\Program Files\Google\Chrome\Application\chrome.exe" --remote-debugging-port=9222 --user-data-dir=%USERPROFILE%\.chrome-agent
```

```bash
node cli.js --cdp http://localhost:9222 --provider openai --model gpt-4o "Check my unread emails in Gmail"
```

Log in to your sites once in that Chrome window and they stay logged in. You can also use `--profile ./my-profile`, which keeps logins in a folder without starting Chrome yourself.

## Options

| flag | meaning |
|---|---|
| `--headed` | show the browser window |
| `--start URL` | open a page first |
| `--max-steps N` | step limit (default 25) |
| `--vision` | also send a screenshot each step (vision models only) |
| `--confirm` | ask you `y/N` before every action |

## Use from code

```js
const { BrowserSession } = require('./src/browser');
const { createLLM } = require('./src/llm');
const { runAgent } = require('./src/agent');

const llm = createLLM({ provider: 'ollama', model: 'qwen2.5:14b' });
const browser = await BrowserSession.start({ headless: false });
const r = await runAgent({ task: 'Search Wikipedia for Alan Turing and give his birth date', llm, browser });
console.log(r.result);
await browser.close();
```

To add a new model provider, write an object with `chat(system, userText, imageB64) -> Promise<string>`.

## Safety

- The model is told that page text is data, not instructions. This defends against prompt injection, but no defense is perfect.
- Use `--confirm` for anything that matters, and a separate Chrome profile (`--user-data-dir`) rather than your main one.
- Watch out when you use `--cdp`: the model can do anything you could do in that browser.

## Test

```bash
npm test   # offline: a scripted fake model drives real Chromium against a local page
```
