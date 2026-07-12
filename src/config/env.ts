import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

// Validate env at startup so misconfiguration fails fast
const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  HUGGINGFACE_API_KEY: z.string().optional(),
  HUGGINGFACE_MODEL: z.string().default('Qwen/Qwen2.5-7B-Instruct:fastest'),
  HUGGINGFACE_API_URL: z.string().default('https://router.huggingface.co/v1'),
  COINGECKO_BASE_URL: z.string().default('https://api.coingecko.com/api/v3'),
  HYPERLIQUID_API_URL: z.string().default('https://api.hyperliquid.xyz/info'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
