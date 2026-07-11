import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  HUGGINGFACE_API_KEY: z.string().optional(),
  HUGGINGFACE_MODEL: z.string().default('HuggingFaceH4/zephyr-7b-beta'),
  COINGECKO_BASE_URL: z.string().default('https://api.coingecko.com/api/v3'),
  HYPERLIQUID_API_URL: z.string().default('https://api.hyperliquid.xyz/info'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
