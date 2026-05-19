import type { ProviderName, RepairConfig } from '../types.js';

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface LlmResponse {
  provider: ProviderName;
  model: string;
  content: string;
}

function env(name?: string): string | undefined {
  return name ? process.env[name] : undefined;
}

function timeoutSignal(ms: number): AbortSignal {
  const controller = new AbortController();
  setTimeout(() => controller.abort(), ms).unref?.();
  return controller.signal;
}

async function callOpenAICompatible(
  provider: ProviderName,
  baseUrl: string,
  apiKey: string,
  model: string,
  messages: ChatMessage[],
  cfg: RepairConfig,
): Promise<LlmResponse> {
  const endpoint = `${baseUrl.replace(/\/$/, '')}/chat/completions`;
  const body = {
    model,
    messages,
    temperature: cfg.llm.temperature,
    max_tokens: cfg.llm.maxTokens,
    response_format: { type: 'json_object' },
  };
  let res = await fetch(endpoint, {
    method: 'POST',
    signal: timeoutSignal(cfg.llm.requestTimeoutMs),
    headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const firstError = await res.text();
    if (/response_format|json_object/i.test(firstError)) {
      const retryBody = { model, messages, temperature: cfg.llm.temperature, max_tokens: cfg.llm.maxTokens };
      res = await fetch(endpoint, {
        method: 'POST',
        signal: timeoutSignal(cfg.llm.requestTimeoutMs),
        headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
        body: JSON.stringify(retryBody),
      });
    }
    if (!res.ok) throw new Error(`${provider} ${res.status}: ${firstError}`);
  }
  const json = await res.json() as any;
  return { provider, model, content: json.choices?.[0]?.message?.content ?? '' };
}

async function callAzureOpenAI(cfg: RepairConfig, messages: ChatMessage[]): Promise<LlmResponse> {
  const p = cfg.llm.azureOpenAI;
  const apiKey = env(p?.apiKeyEnv);
  if (!p?.baseUrl || !apiKey) throw new Error('Azure OpenAI config/key missing');
  const url = `${p.baseUrl.replace(/\/$/, '')}/chat/completions?api-version=${encodeURIComponent(p.apiVersion)}`;
  const res = await fetch(url, {
    method: 'POST',
    signal: timeoutSignal(cfg.llm.requestTimeoutMs),
    headers: { 'content-type': 'application/json', 'api-key': apiKey },
    body: JSON.stringify({
      messages,
      temperature: cfg.llm.temperature,
      max_tokens: cfg.llm.maxTokens,
      response_format: { type: 'json_object' },
    }),
  });
  if (!res.ok) throw new Error(`azureOpenAI ${res.status}: ${await res.text()}`);
  const json = await res.json() as any;
  return { provider: 'azureOpenAI', model: p.model, content: json.choices?.[0]?.message?.content ?? '' };
}

async function callAnthropic(cfg: RepairConfig, messages: ChatMessage[]): Promise<LlmResponse> {
  const p = cfg.llm.anthropic;
  const apiKey = env(p?.apiKeyEnv);
  if (!p?.model || !apiKey) throw new Error('Anthropic config/key missing');
  const system = messages.find((m) => m.role === 'system')?.content ?? '';
  const rest = messages.filter((m) => m.role !== 'system').map((m) => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.content }));
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    signal: timeoutSignal(cfg.llm.requestTimeoutMs),
    headers: {
      'content-type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: p.model,
      system,
      messages: rest,
      temperature: cfg.llm.temperature,
      max_tokens: cfg.llm.maxTokens,
    }),
  });
  if (!res.ok) throw new Error(`anthropic ${res.status}: ${await res.text()}`);
  const json = await res.json() as any;
  const content = (json.content ?? []).map((c: any) => c.type === 'text' ? c.text : '').join('\n');
  return { provider: 'anthropic', model: p.model, content };
}

export async function chat(cfg: RepairConfig, messages: ChatMessage[]): Promise<LlmResponse> {
  const errors: string[] = [];
  for (const provider of cfg.llm.providerOrder) {
    try {
      if (provider === 'deepseek') {
        const p = cfg.llm.deepseek;
        const apiKey = env(p?.apiKeyEnv);
        if (!p?.baseUrl || !p.model || !apiKey) throw new Error('DeepSeek config/key missing');
        return await callOpenAICompatible('deepseek', p.baseUrl, apiKey, p.model, messages, cfg);
      }
      if (provider === 'openai') {
        const p = cfg.llm.openai;
        const apiKey = env(p?.apiKeyEnv);
        if (!p?.baseUrl || !p.model || !apiKey) throw new Error('OpenAI config/key missing');
        return await callOpenAICompatible('openai', p.baseUrl, apiKey, p.model, messages, cfg);
      }
      if (provider === 'azureOpenAI') return await callAzureOpenAI(cfg, messages);
      if (provider === 'anthropic') return await callAnthropic(cfg, messages);
    } catch (err) {
      errors.push(`${provider}: ${(err as Error).message}`);
    }
  }
  throw new Error(`No LLM provider succeeded. ${errors.join(' | ')}`);
}
