import { z } from 'zod';
import { env } from '../config/env';
import { AppError } from '../types/responses';

// Assignment-required insight shape
export const insightSchema = z.object({
  reasoning: z.string().min(1),
  sentiment: z.enum(['Bullish', 'Bearish', 'Neutral']),
});

export type TokenInsight = z.infer<typeof insightSchema>;

// Extract JSON from raw model text (handles markdown code fences)
export function extractJsonFromText(text: string): unknown {
  const trimmed = text.trim();

  const fencedMatch = /```(?:json)?\s*([\s\S]*?)```/.exec(trimmed);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;

  const jsonMatch = /\{[\s\S]*\}/.exec(candidate);
  if (!jsonMatch) {
    throw new AppError('AI response did not contain valid JSON', 502);
  }

  try {
    return JSON.parse(jsonMatch[0]);
  } catch {
    throw new AppError('AI response contained malformed JSON', 502);
  }
}

export function parseInsightResponse(raw: string): TokenInsight {
  const parsed = extractJsonFromText(raw);
  const result = insightSchema.safeParse(parsed);

  if (!result.success) {
    throw new AppError('AI response failed validation', 502, result.error.flatten());
  }

  return result.data;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

interface HFChatCompletionResponse {
  choices?: Array<{
    message?: {
      content?: string;
    };
  }>;
  error?: string;
  estimated_time?: number;
}

export async function generateInsight(prompt: string): Promise<{ insight: TokenInsight; model: string }> {
  if (!env.HUGGINGFACE_API_KEY) {
    throw new AppError('Hugging Face API key not configured', 500);
  }

  const model = env.HUGGINGFACE_MODEL;
  const url = `${env.HUGGINGFACE_API_URL}/chat/completions`;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    let response: Response;

    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${env.HUGGINGFACE_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: 'system',
              content:
                'You are a crypto market analyst. Respond with only valid JSON matching the requested schema.',
            },
            { role: 'user', content: prompt },
          ],
          max_tokens: 256,
          temperature: 0.3,
        }),
      });
    } catch (error) {
      throw new AppError('Failed to connect to Hugging Face API', 502, {
        cause: error instanceof Error ? error.message : String(error),
      });
    }

    // Model cold-start — wait and retry
    if (response.status === 503) {
      let body: HFChatCompletionResponse = {};
      try {
        body = (await response.json()) as HFChatCompletionResponse;
      } catch {
        // ignore parse errors on retryable response
      }
      const waitMs = (body.estimated_time ?? 10) * 1000;
      lastError = new AppError('AI model is loading. Please retry shortly.', 503);
      await sleep(Math.min(waitMs, 20000));
      continue;
    }

    if (!response.ok) {
      const body = await response.text();
      throw new AppError(`Hugging Face API error: ${response.status}`, 502, body);
    }

    const data = (await response.json()) as HFChatCompletionResponse;
    const generated = data.choices?.[0]?.message?.content;

    if (!generated) {
      throw new AppError('Empty response from AI model', 502);
    }

    const insight = parseInsightResponse(generated);
    return { insight, model };
  }

  throw lastError ?? new AppError('AI model unavailable after retries', 503);
}
