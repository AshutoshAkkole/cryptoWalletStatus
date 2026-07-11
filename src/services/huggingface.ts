import { z } from 'zod';
import { env } from '../config/env';
import { AppError } from '../types/responses';

export const insightSchema = z.object({
  reasoning: z.string().min(1),
  sentiment: z.enum(['Bullish', 'Bearish', 'Neutral']),
});

export type TokenInsight = z.infer<typeof insightSchema>;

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

interface HFTextGenerationResponse {
  generated_text?: string;
  error?: string;
  estimated_time?: number;
}

export async function generateInsight(prompt: string): Promise<{ insight: TokenInsight; model: string }> {
  if (!env.HUGGINGFACE_API_KEY) {
    throw new AppError('Hugging Face API key not configured', 500);
  }

  const model = env.HUGGINGFACE_MODEL;
  const url = `https://api-inference.huggingface.co/models/${model}`;

  let lastError: Error | null = null;

  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${env.HUGGINGFACE_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        inputs: prompt,
        parameters: {
          max_new_tokens: 256,
          return_full_text: false,
          temperature: 0.3,
        },
      }),
    });

    if (response.status === 503) {
      const body = (await response.json()) as HFTextGenerationResponse;
      const waitMs = (body.estimated_time ?? 10) * 1000;
      lastError = new AppError('AI model is loading. Please retry shortly.', 503);
      await sleep(Math.min(waitMs, 20000));
      continue;
    }

    if (!response.ok) {
      const body = await response.text();
      throw new AppError(`Hugging Face API error: ${response.status}`, 502, body);
    }

    const data = (await response.json()) as HFTextGenerationResponse[] | HFTextGenerationResponse;
    const generated =
      Array.isArray(data) ? data[0]?.generated_text : data.generated_text;

    if (!generated) {
      throw new AppError('Empty response from AI model', 502);
    }

    const insight = parseInsightResponse(generated);
    return { insight, model };
  }

  throw lastError ?? new AppError('AI model unavailable after retries', 503);
}
