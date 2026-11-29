import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import type { IncomingMessage, ServerResponse } from 'http';
import { defineConfig, loadEnv, type Plugin } from 'vite';

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;
    req.on('data', (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > 64 * 1024) {
        reject(new Error('Request payload exceeds 64 KB limit.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? (JSON.parse(raw) as Record<string, unknown>) : {});
      } catch {
        reject(new Error('Invalid JSON request body.'));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res: ServerResponse, statusCode: number, payload: unknown) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(payload));
}

function createSovereignAiDevProxy(env: Record<string, string>): Plugin {
  const defaultBaseUrl = (env.SOVEREIGN_AI_BASE_URL || 'https://backend.sovereigneg.com/v1').replace(/\/+$/, '');
  const defaultModel = env.SOVEREIGN_AI_MODEL || 'SovereignEG/Qwen3.8-27B-FP8';

  return {
    name: 'sovereign-ai-dev-proxy',
    configureServer(server) {
      server.middlewares.use('/api/ai-phishing-status', (req, res, next) => {
        if (req.method !== 'GET') {
          next();
          return;
        }
        sendJson(res, 200, {
          proxyAvailable: true,
          localEnvConfigured: Boolean(env.SOVEREIGN_AI_API_KEY?.trim()),
          baseUrl: defaultBaseUrl,
          defaultModel,
        });
      });

      server.middlewares.use('/api/ai-phishing-inspect', async (req, res, next) => {
        if (req.method !== 'POST') {
          next();
          return;
        }
        try {
          const body = await readJsonBody(req);
          const subject = typeof body.subject === 'string' ? body.subject.slice(0, 500) : '';
          const messageBody = typeof body.body === 'string' ? body.body.slice(0, 10000) : '';
          const language = body.language === 'ar' ? 'ar' : 'en';
          const model =
            typeof body.model === 'string' && body.model.trim() ? body.model.trim() : defaultModel;
          const baseUrl =
            typeof body.baseUrl === 'string' && /^https:\/\/[a-zA-Z0-9.-]+/.test(body.baseUrl.trim())
              ? body.baseUrl.trim().replace(/\/+$/, '')
              : defaultBaseUrl;
          const apiKey =
            typeof body.apiKey === 'string' && body.apiKey.trim()
              ? body.apiKey.trim()
              : env.SOVEREIGN_AI_API_KEY?.trim() || '';

          if (!messageBody.trim()) {
            sendJson(res, 400, { ok: false, error: 'Message body is required for AI inspection.' });
            return;
          }
          if (!apiKey) {
            sendJson(res, 400, {
              ok: false,
              error: 'No API key configured in .env.local or provided in the request.',
            });
            return;
          }

          const responseLanguage = language === 'ar' ? 'Arabic' : 'English';
          const systemPrompt = [
            'You are a cybersecurity phishing and social-engineering analyst inside CipherSentinel.',
            'Analyze the email subject and body for credential harvesting, BEC wire fraud, artificial urgency, spoofing, malicious links, and deceptive intent.',
            `Write "tactics", "summary", and "recommendations" clearly and concisely in ${responseLanguage}.`,
            'Keep "tactics" to 3-4 short bullet strings, "summary" to 2 sentences max, and "recommendations" to 2-3 short strings.',
            'Respond ONLY with a single valid JSON object matching these exact keys:',
            '{"risk_band":"High phishing risk | Review recommended | Lower detected risk","confidence":0.95,"tactics":["..."],"summary":"...","recommendations":["..."]}',
          ].join(' ');

          const upstreamRes = await fetch(`${baseUrl}/chat/completions`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              temperature: 0.1,
              max_tokens: 1500,
              messages: [
                { role: 'system', content: systemPrompt },
                {
                  role: 'user',
                  content: `Subject: ${subject || '(none)'}\n\nBody:\n${messageBody}`,
                },
              ],
            }),
          });

          if (!upstreamRes.ok) {
            const errText = await upstreamRes.text();
            sendJson(res, upstreamRes.status, {
              ok: false,
              error: `AI provider error (${upstreamRes.status}): ${errText.slice(0, 180)}`,
            });
            return;
          }

          const data = (await upstreamRes.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const content = data.choices?.[0]?.message?.content ?? '';
          sendJson(res, 200, { ok: true, model, content });
        } catch (err: unknown) {
          sendJson(res, 500, {
            ok: false,
            error: err instanceof Error ? err.message : 'AI inspection proxy error.',
          });
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
    plugins: [react(), tailwindcss(), createSovereignAiDevProxy(env)],
    server: {
      watch: {
        ignored: ['**/Thmanyah-Font-Family/**'],
      },
    },
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (
              id.includes('node_modules/react') ||
              id.includes('node_modules/react-dom') ||
              id.includes('node_modules/motion')
            ) {
              return 'vendor-react-motion';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
          },
        },
      },
    },
  };
});
