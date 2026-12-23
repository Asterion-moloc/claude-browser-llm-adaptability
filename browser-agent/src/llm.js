// Model adapters. Every adapter exposes: chat(system, userText, imageB64?) -> string
// Two wire formats cover almost every model: OpenAI-compatible and Anthropic.

const PRESETS = {
  openai:     { base: 'https://api.openai.com/v1', keyEnv: 'OPENAI_API_KEY' },
  openrouter: { base: 'https://openrouter.ai/api/v1', keyEnv: 'OPENROUTER_API_KEY' },
  groq:       { base: 'https://api.groq.com/openai/v1', keyEnv: 'GROQ_API_KEY' },
  together:   { base: 'https://api.together.xyz/v1', keyEnv: 'TOGETHER_API_KEY' },
  deepseek:   { base: 'https://api.deepseek.com/v1', keyEnv: 'DEEPSEEK_API_KEY' },
  mistral:    { base: 'https://api.mistral.ai/v1', keyEnv: 'MISTRAL_API_KEY' },
  gemini:     { base: 'https://generativelanguage.googleapis.com/v1beta/openai', keyEnv: 'GEMINI_API_KEY' },
  ollama:     { base: 'http://localhost:11434/v1', keyEnv: null },
  lmstudio:   { base: 'http://localhost:1234/v1', keyEnv: null },
};

function openaiCompatible({ baseUrl, apiKey, model, temperature = 0 }) {
  return {
    name: `openai-compatible:${model}`,
    async chat(system, userText, imageB64) {
      const content = imageB64
        ? [{ type: 'text', text: userText },
           { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${imageB64}` } }]
        : userText;
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(apiKey ? { authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify({
          model, temperature,
          messages: [{ role: 'system', content: system }, { role: 'user', content }],
        }),
      });
      if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`);
      const j = await res.json();
      return j.choices?.[0]?.message?.content ?? '';
    },
  };
}

function anthropic({ apiKey, model, baseUrl = 'https://api.anthropic.com' }) {
  return {
    name: `anthropic:${model}`,
    async chat(system, userText, imageB64) {
      const content = [{ type: 'text', text: userText }];
      if (imageB64) content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: imageB64 } });
      const res = await fetch(`${baseUrl}/v1/messages`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-api-key': apiKey, 'anthropic-version': '2023-06-01' },
        body: JSON.stringify({ model, max_tokens: 1024, system, messages: [{ role: 'user', content }] }),
      });
      if (!res.ok) throw new Error(`LLM HTTP ${res.status}: ${(await res.text()).slice(0, 500)}`);
      const j = await res.json();
      return (j.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('');
    },
  };
}

// Build an adapter from CLI options / env vars.
function createLLM({ provider = 'openai', model, baseUrl, apiKey } = {}) {
  if (!model) throw new Error('A model name is required (--model or LLM_MODEL).');
  if (provider === 'anthropic') {
    const key = apiKey || process.env.ANTHROPIC_API_KEY;
    if (!key) throw new Error('Set ANTHROPIC_API_KEY or pass --api-key.');
    return anthropic({ apiKey: key, model, baseUrl: baseUrl || undefined });
  }
  const p = PRESETS[provider];
  if (!p && !baseUrl) throw new Error(`Unknown provider "${provider}". Use one of: anthropic, ${Object.keys(PRESETS).join(', ')}, or pass --base-url.`);
  const key = apiKey || process.env.LLM_API_KEY || (p?.keyEnv && process.env[p.keyEnv]);
  return openaiCompatible({ baseUrl: baseUrl || p.base, apiKey: key, model });
}

module.exports = { createLLM, openaiCompatible, anthropic, PRESETS };
