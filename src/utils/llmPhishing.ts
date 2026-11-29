export type LlmRiskBand = 'High phishing risk' | 'Review recommended' | 'Lower detected risk';

export interface LlmPhishingResult {
  model: string;
  riskBand: LlmRiskBand;
  confidence: number;
  tactics: string[];
  summary: string;
  recommendations: string[];
  latencyMs: number;
}

export interface LlmProxyStatus {
  proxyAvailable: boolean;
  localEnvConfigured: boolean;
  baseUrl: string;
  defaultModel: string;
}

export const DEFAULT_SOVEREIGN_BASE_URL = 'https://backend.sovereigneg.com/v1';
export const DEFAULT_SOVEREIGN_MODEL = 'SovereignEG/Qwen3.8-27B-FP8';

const ALLOWED_BANDS: ReadonlySet<LlmRiskBand> = new Set([
  'High phishing risk',
  'Review recommended',
  'Lower detected risk',
]);

export function parseLlmPhishingResponse(
  rawContent: string,
  model: string,
  latencyMs: number
): LlmPhishingResult {
  if (typeof rawContent !== 'string' || !rawContent.trim()) {
    throw new Error('The AI provider returned an empty response.');
  }

  let cleaned = rawContent.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }

  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error('The AI response did not contain a valid JSON object.');
  }

  const jsonSlice = cleaned.slice(firstBrace, lastBrace + 1);
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(jsonSlice) as Record<string, unknown>;
  } catch {
    throw new Error('Unable to parse structured JSON from the AI response.');
  }

  const rawBand = String(parsed.risk_band ?? '').trim();
  const riskBand: LlmRiskBand = ALLOWED_BANDS.has(rawBand as LlmRiskBand)
    ? (rawBand as LlmRiskBand)
    : 'Review recommended';

  const rawConf = Number(parsed.confidence);
  const confidence = Number.isFinite(rawConf)
    ? Math.min(1, Math.max(0, Math.round(rawConf * 1000) / 1000))
    : 0.5;

  const tactics = Array.isArray(parsed.tactics)
    ? parsed.tactics.map((t) => String(t).trim()).filter(Boolean).slice(0, 6)
    : [];

  const recommendations = Array.isArray(parsed.recommendations)
    ? parsed.recommendations.map((r) => String(r).trim()).filter(Boolean).slice(0, 5)
    : [];

  const summary = typeof parsed.summary === 'string' && parsed.summary.trim()
    ? parsed.summary.trim()
    : 'AI semantic analysis completed.';

  return {
    model,
    riskBand,
    confidence,
    tactics,
    summary,
    recommendations,
    latencyMs: Math.max(1, Math.round(latencyMs)),
  };
}

export function buildPhishingSystemPrompt(language: 'en' | 'ar'): string {
  const responseLanguage = language === 'ar' ? 'Arabic' : 'English';
  return [
    'You are a cybersecurity phishing and social-engineering analyst inside CipherSentinel.',
    'Analyze the email subject and body for credential harvesting, BEC wire fraud, artificial urgency, spoofing, malicious links, and deceptive intent.',
    `Write "tactics", "summary", and "recommendations" clearly and concisely in ${responseLanguage}.`,
    'Keep "tactics" to 3-4 short bullet strings, "summary" to 2 sentences max, and "recommendations" to 2-3 short strings.',
    'Respond ONLY with a single valid JSON object matching these exact keys:',
    '{"risk_band":"High phishing risk | Review recommended | Lower detected risk","confidence":0.95,"tactics":["..."],"summary":"...","recommendations":["..."]}',
  ].join(' ');
}

export async function checkLlmProxyStatus(): Promise<LlmProxyStatus> {
  try {
    const res = await fetch('/api/ai-phishing-status');
    if (!res.ok) {
      return {
        proxyAvailable: false,
        localEnvConfigured: false,
        baseUrl: DEFAULT_SOVEREIGN_BASE_URL,
        defaultModel: DEFAULT_SOVEREIGN_MODEL,
      };
    }
    return (await res.json()) as LlmProxyStatus;
  } catch {
    return {
      proxyAvailable: false,
      localEnvConfigured: false,
      baseUrl: DEFAULT_SOVEREIGN_BASE_URL,
      defaultModel: DEFAULT_SOVEREIGN_MODEL,
    };
  }
}

export interface RunLlmInspectionParams {
  subject: string;
  body: string;
  language: 'en' | 'ar';
  apiKey?: string;
  model?: string;
  baseUrl?: string;
}

export async function runLlmPhishingInspection(
  params: RunLlmInspectionParams
): Promise<LlmPhishingResult> {
  const startedAt = performance.now();
  const model = params.model?.trim() || DEFAULT_SOVEREIGN_MODEL;
  const baseUrl = (params.baseUrl?.trim() || DEFAULT_SOVEREIGN_BASE_URL).replace(/\/+$/, '');
  const trimmedKey = params.apiKey?.trim() || '';

  // 1. Prefer the local Vite dev proxy so .env.local keys never enter browser JS
  try {
    const proxyRes = await fetch('/api/ai-phishing-inspect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subject: params.subject,
        body: params.body,
        language: params.language,
        apiKey: trimmedKey || undefined,
        model,
        baseUrl,
      }),
    });

    if (proxyRes.status !== 404) {
      const payload = (await proxyRes.json()) as {
        ok?: boolean;
        content?: string;
        model?: string;
        error?: string;
      };
      if (!proxyRes.ok || !payload.ok || !payload.content) {
        throw new Error(payload.error || `AI inspection request failed (${proxyRes.status}).`);
      }
      return parseLlmPhishingResponse(
        payload.content,
        payload.model || model,
        performance.now() - startedAt
      );
    }
  } catch (err) {
    if (err instanceof Error && !err.message.includes('Failed to fetch')) {
      throw err;
    }
  }

  // 2. Fallback for static builds when the user explicitly enters an API key in the UI
  if (!trimmedKey) {
    throw new Error(
      'Enter your SovereignEG API key in the optional key field (or run locally via start.bat / npm run dev with .env.local configured).'
    );
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${trimmedKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      max_tokens: 1500,
      messages: [
        { role: 'system', content: buildPhishingSystemPrompt(params.language) },
        {
          role: 'user',
          content: `Subject: ${params.subject || '(none)'}\n\nBody:\n${params.body}`,
        },
      ],
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`AI provider error (${response.status}): ${errText.slice(0, 180)}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = data.choices?.[0]?.message?.content ?? '';
  return parseLlmPhishingResponse(content, model, performance.now() - startedAt);
}
