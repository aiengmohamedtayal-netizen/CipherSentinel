export interface LlmPhishingResult {
  model: string;
  riskBand: 'High phishing risk' | 'Review recommended' | 'Lower detected risk';
  confidence: number;
  summary: string;
  tactics: string[];
  recommendations: string[];
}

export const QWEN_PHISHING_MODEL = 'SovereignEG/Qwen3.8-27B-FP8';

const ALLOWED_BANDS = new Set<LlmPhishingResult['riskBand']>([
  'High phishing risk',
  'Review recommended',
  'Lower detected risk',
]);

export async function inspectWithLocalAi(params: {
  subject: string;
  body: string;
  language: 'ar' | 'en';
  model: string;
}): Promise<LlmPhishingResult> {
  const response = await fetch('/api/ai-phishing-inspect', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const payload = (await response.json()) as { ok?: boolean; content?: string; model?: string; error?: string };
  if (!response.ok || !payload.ok || !payload.content) {
    throw new Error(payload.error || 'AI review is unavailable. Configure SOVEREIGN_AI_API_KEY in .env.local.');
  }

  const rawContent = typeof payload.content === 'string'
    ? payload.content
    : JSON.stringify(payload.content);
  const fenced = rawContent.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1] ?? rawContent;
  const first = fenced.indexOf('{');
  const last = fenced.lastIndexOf('}');
  let parsed: Record<string, unknown> | null = null;
  try {
    if (first >= 0 && last > first) {
      parsed = JSON.parse(fenced.slice(first, last + 1)) as Record<string, unknown>;
    }
  } catch {
    parsed = null;
  }
  if (!parsed) {
    const summary = rawContent
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/```(?:json)?/gi, '')
      .trim()
      .slice(0, 1500);
    return {
      model: payload.model || params.model,
      riskBand: 'Review recommended',
      confidence: 0.5,
      summary: summary || 'Qwen completed the review but returned no readable content.',
      tactics: [],
      recommendations: [],
    };
  }
  const requestedBand = String(parsed.risk_band ?? 'Review recommended') as LlmPhishingResult['riskBand'];
  const confidence = Number(parsed.confidence);

  return {
    model: payload.model || params.model,
    riskBand: ALLOWED_BANDS.has(requestedBand) ? requestedBand : 'Review recommended',
    confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0.5,
    summary: typeof parsed.summary === 'string' ? parsed.summary.slice(0, 1000) : 'AI review completed.',
    tactics: Array.isArray(parsed.tactics) ? parsed.tactics.map(String).filter(Boolean).slice(0, 6) : [],
    recommendations: Array.isArray(parsed.recommendations) ? parsed.recommendations.map(String).filter(Boolean).slice(0, 6) : [],
  };
}
