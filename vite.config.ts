import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import type { IncomingMessage, ServerResponse } from 'http';
import { defineConfig, loadEnv, type Plugin } from 'vite';

function readJsonBody(req: IncomingMessage): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > 64 * 1024) return reject(new Error('Request payload exceeds 64 KB.'));
      chunks.push(chunk);
    });
    req.on('end', () => {
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<string, unknown>); }
      catch { reject(new Error('Invalid JSON request body.')); }
    });
    req.on('error', reject);
  });
}

function localAiProxy(env: Record<string, string>): Plugin {
  const apiKey = env.SOVEREIGN_AI_API_KEY?.trim();
  const baseUrl = (env.SOVEREIGN_AI_BASE_URL || 'https://backend.sovereigneg.com/v1').replace(/\/+$/, '');
  const defaultModel = 'SovereignEG/Qwen3.8-27B-FP8';
  const allowedModels = new Set([defaultModel]);
  return {
    name: 'local-ai-phishing-proxy',
    configureServer(server) {
      server.middlewares.use('/api/ai-phishing-inspect', async (req, res, next) => {
        if (req.method !== 'POST') return next();
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        if (!apiKey) { res.statusCode = 503; res.end(JSON.stringify({ ok: false, error: 'Set SOVEREIGN_AI_API_KEY in .env.local.' })); return; }
        try {
          const body = await readJsonBody(req);
          const subject = typeof body.subject === 'string' ? body.subject.slice(0, 500) : '';
          const message = typeof body.body === 'string' ? body.body.slice(0, 10_000) : '';
          const language = body.language === 'ar' ? 'Arabic' : 'English';
          const model = typeof body.model === 'string' && allowedModels.has(body.model) ? body.model : defaultModel;
          if (!message.trim()) throw new Error('Message body is required.');
          const prompt = `You are a phishing analyst. Analyze the subject and body. Reply only as JSON with risk_band (High phishing risk, Review recommended, or Lower detected risk), confidence (0-1), tactics (array), summary, and recommendations (array). Write in ${language}.`;
          const upstream = await fetch(`${baseUrl}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }, body: JSON.stringify({ model, temperature: 0.1, max_tokens: 800, messages: [{ role: 'system', content: prompt }, { role: 'user', content: `Subject: ${subject || '(none)'}\n\nBody:\n${message}` }] }) });
          if (!upstream.ok) {
            if (upstream.status === 402) {
              throw new Error('The selected AI model is unavailable for this API account. Choose a model enabled for the account.');
            }
            throw new Error(`AI provider error (${upstream.status}).`);
          }
          const data = (await upstream.json()) as {
            choices?: Array<{ message?: { content?: unknown; reasoning_content?: unknown }; text?: unknown }>;
          };
          const choice = data.choices?.[0];
          const messageContent = choice?.message?.content;
          const content = typeof messageContent === 'string' && messageContent.trim()
            ? messageContent
            : choice?.message?.reasoning_content ?? choice?.text ?? '';
          // Some OpenAI-compatible providers return content as an array of blocks.
          const normalizedContent = Array.isArray(content)
            ? content.map((block) => typeof block === 'string' ? block : (block as { text?: string }).text || '').join('\n')
            : String(content);
          res.end(JSON.stringify({ ok: true, model, content: normalizedContent }));
        } catch (error) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: error instanceof Error ? error.message : 'AI review failed.' }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  return {
  plugins: [react(), tailwindcss(), localAiProxy(env)],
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
              id.includes('node_modules/react-dom')
            ) {
              return 'vendor-react';
            }
            if (id.includes('node_modules/motion')) {
              return 'vendor-motion';
            }
            if (id.includes('node_modules/lucide-react')) {
              return 'vendor-icons';
            }
            if (id.includes('/src/utils/crypto.ts') || id.includes('\\src\\utils\\crypto.ts')) {
              return 'crypto-engine';
            }
          },
        },
      },
    },
  };
});
