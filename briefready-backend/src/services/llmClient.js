import { AppError } from '../utils/errors.js';
import { logger } from '../utils/logger.js';

/**
 * Call the configured LLM provider and return raw text (expected to be JSON).
 * Supports OpenAI, OpenAI-compatible endpoints, Google Gemini, and Anthropic.
 * Never logs API keys or credentials.
 */
export async function callLlmJson({ systemPrompt, userPrompt, config, fetchFn = fetch }) {
  if (!config.hasApiKey) {
    throw new AppError(
      503,
      'MISSING_API_KEY',
      `No API key configured for LLM provider "${config.provider}". Set LLM_API_KEY (or provider-specific key) in backend environment variables.`
    );
  }

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), config.timeoutMs);

  try {
    if (config.provider === 'openai' || config.provider === 'openai-compatible') {
      const base = config.baseUrl || 'https://api.openai.com/v1';
      const res = await fetchFn(`${base}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${config.apiKey}`,
        },
        body: JSON.stringify({
          model: config.model,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
        signal: ctl.signal,
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        logger.warn('OpenAI-compatible upstream error', { status: res.status, provider: config.provider });
        throw new AppError(
          502,
          'LLM_UPSTREAM_ERROR',
          `AI provider responded with HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 180)}` : ''}`
        );
      }

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (!content) {
        throw new AppError(502, 'INVALID_LLM_OUTPUT', 'AI provider returned no message content.');
      }
      return content;
    }

    if (config.provider === 'gemini') {
      const base = config.baseUrl || 'https://generativelanguage.googleapis.com/v1beta';
      const url = `${base}/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;
      const res = await fetchFn(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
        signal: ctl.signal,
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        logger.warn('Gemini upstream error', { status: res.status });
        throw new AppError(
          502,
          'LLM_UPSTREAM_ERROR',
          `Gemini provider responded with HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 180)}` : ''}`
        );
      }

      const data = await res.json();
      const content = data?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!content) {
        throw new AppError(502, 'INVALID_LLM_OUTPUT', 'Gemini returned no candidate text.');
      }
      return content;
    }

    if (config.provider === 'anthropic') {
      const base = config.baseUrl || 'https://api.anthropic.com/v1';
      const res = await fetchFn(`${base}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': config.apiKey,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify({
          model: config.model,
          max_tokens: 4096,
          temperature: 0.1,
          system: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
        }),
        signal: ctl.signal,
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => '');
        logger.warn('Anthropic upstream error', { status: res.status });
        throw new AppError(
          502,
          'LLM_UPSTREAM_ERROR',
          `Anthropic provider responded with HTTP ${res.status}${errBody ? `: ${errBody.slice(0, 180)}` : ''}`
        );
      }

      const data = await res.json();
      const content = data?.content?.find((c) => c.type === 'text')?.text;
      if (!content) {
        throw new AppError(502, 'INVALID_LLM_OUTPUT', 'Anthropic returned no text content.');
      }
      return content;
    }

    throw new AppError(400, 'UNSUPPORTED_PROVIDER', `Unsupported LLM_PROVIDER "${config.provider}".`);
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (err.name === 'AbortError') {
      throw new AppError(504, 'LLM_TIMEOUT', `AI request timed out after ${config.timeoutMs}ms.`);
    }
    logger.error('LLM network error', { error: err.message, provider: config.provider });
    throw new AppError(502, 'LLM_NETWORK_ERROR', `Failed to reach AI provider: ${err.message}`);
  } finally {
    clearTimeout(timer);
  }
}

