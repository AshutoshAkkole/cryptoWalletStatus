import { z } from 'zod';
import { AppError } from '../types/responses';
import { asyncHandler } from '../middleware/errorHandler';
import { fetchTokenData, buildInsightPrompt } from '../services/coingecko';
import { generateInsight } from '../services/huggingface';
import { Router } from 'express';

const insightBodySchema = z.object({
  vs_currency: z.string().default('usd'),
  history_days: z.number().int().min(0).max(365).default(30),
});

const router = Router();

// POST /api/token/:id/insight — CoinGecko data + AI sentiment
router.post(
  '/:id/insight',
  asyncHandler(async (req, res) => {
    const tokenId = String(req.params.id);
    if (!tokenId) {
      throw new AppError('Token id is required', 400);
    }

    const body = insightBodySchema.parse(req.body ?? {});

    // Step 1: fetch market data from CoinGecko
    const tokenData = await fetchTokenData(tokenId, body.vs_currency, body.history_days);
    // Step 2: build prompt and call Hugging Face
    const prompt = buildInsightPrompt(tokenData);
    const { insight, model } = await generateInsight(prompt);

    res.json({
      source: 'coingecko',
      token: {
        id: tokenData.id,
        symbol: tokenData.symbol,
        name: tokenData.name,
        market_data: tokenData.market_data,
      },
      insight,
      model: {
        provider: 'huggingface',
        model,
      },
    });
  }),
);

export default router;
