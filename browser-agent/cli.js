#!/usr/bin/env node
// Usage: node cli.js --provider openai --model gpt-4o "find the top story on news.ycombinator.com"
const readline = require('readline/promises');
const { BrowserSession } = require('./src/browser');
const { createLLM } = require('./src/llm');
const { runAgent } = require('./src/agent');

function parseArgs(argv) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith('--')) { o._.push(a); continue; }
    const k = a.slice(2);
    if (['headed', 'vision', 'confirm', 'help'].includes(k)) o[k] = true;
    else o[k] = argv[++i];
  }
  return o;
}

const HELP = `browser-agent — drive a browser with any LLM

  node cli.js [options] "<task>"

Model:
  --provider  anthropic | openai | openrouter | groq | together | deepseek | mistral | gemini | ollama | lmstudio
              (default: $LLM_PROVIDER or openai)
  --model     model name (default: $LLM_MODEL)
  --base-url  any OpenAI-compatible endpoint (overrides the provider preset)
  --api-key   key (default: provider env var, e.g. OPENAI_API_KEY, or $LLM_API_KEY)

Browser:
  --cdp URL        attach to your running Chrome, e.g. http://localhost:9222
  --profile DIR    use a persistent profile folder (logins are kept)
  --headed         show the browser window
  --start URL      open this page first

Agent:
  --max-steps N    default 25
  --vision         also send a screenshot each step (needs a vision model)
  --confirm        ask before every action
`;

(async () => {
  const o = parseArgs(process.argv.slice(2));
  const task = o._.join(' ');
  if (o.help || !task) { console.log(HELP); process.exit(task ? 0 : 1); }

  const llm = createLLM({
    provider: o.provider || process.env.LLM_PROVIDER || 'openai',
    model: o.model || process.env.LLM_MODEL,
    baseUrl: o['base-url'] || process.env.LLM_BASE_URL,
    apiKey: o['api-key'],
  });

  const browser = await BrowserSession.start({ cdp: o.cdp, userDataDir: o.profile, headless: !o.headed });
  if (o.start) await browser.execute({ action: 'goto', url: o.start });

  let rl;
  const confirm = o.confirm ? async (act) => {
    rl ??= readline.createInterface({ input: process.stdin, output: process.stdout });
    return /^y/i.test(await rl.question(`Run ${JSON.stringify(act)}? [y/N] `));
  } : undefined;

  console.log(`Model: ${llm.name}\nTask: ${task}\n`);
  try {
    const r = await runAgent({ task, llm, browser, vision: !!o.vision, maxSteps: Number(o['max-steps']) || 25, confirm });
    console.log(`\n${r.ok ? 'RESULT' : 'STOPPED'}: ${r.result}`);
  } finally {
    rl?.close();
    await browser.close();
  }
})().catch((e) => { console.error('Error:', e.message); process.exit(1); });
