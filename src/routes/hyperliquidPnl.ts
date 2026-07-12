import { Router } from 'express';
import { z } from 'zod';
import { AppError } from '../types/responses';
import { asyncHandler } from '../middleware/errorHandler';
import { normalizeWalletAddress } from '../utils/wallet';
import { parseDateParam, daysBetween, dateToMs, dateEndToMs } from '../utils/dates';
import {
  fetchUserFillsByTime,
  fetchUserFunding,
  fetchClearinghouseState,
  fetchDailyClosePrices,
} from '../services/hyperliquid';
import {
  calculateDailyPnl,
  getCoinsWithActivity,
  buildClosePriceKey,
} from '../services/pnlCalculator';
import { toDecimal, toNumber } from '../utils/decimal';

const MAX_RANGE_DAYS = 90;
const LOOKBACK_MS = 365 * 24 * 60 * 60 * 1000; // fetch older fills to reconstruct positions at range start

const querySchema = z.object({
  start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const router = Router();

// GET /api/hyperliquid/:wallet/pnl?start=&end= — daily PnL breakdown
router.get(
  '/:wallet/pnl',
  asyncHandler(async (req, res) => {
    const wallet = normalizeWalletAddress(String(req.params.wallet));
    const query = querySchema.parse(req.query);

    const startDate = parseDateParam(query.start);
    const endDate = parseDateParam(query.end);

    if (startDate > endDate) {
      throw new AppError('start date must be before or equal to end date', 400);
    }

    if (daysBetween(startDate, endDate) > MAX_RANGE_DAYS) {
      throw new AppError(`Date range cannot exceed ${MAX_RANGE_DAYS} days`, 400);
    }

    const startMs = dateToMs(query.start);
    const endMs = dateEndToMs(query.end);
    const fetchStartMs = Math.max(0, startMs - LOOKBACK_MS);
    const lastApiCall = new Date().toISOString();

    // Parallel fetch: trades, funding, and current account value
    const [fills, funding, clearinghouse] = await Promise.all([
      fetchUserFillsByTime(wallet, fetchStartMs, endMs),
      fetchUserFunding(wallet, startMs, endMs),
      fetchClearinghouseState(wallet),
    ]);

    const rangeFills = fills.filter((f) => f.time >= startMs && f.time <= endMs);

    // 404 when wallet has no activity and no account balance
    if (rangeFills.length === 0 && funding.length === 0) {
      const hasAccountValue = toDecimal(clearinghouse.marginSummary.accountValue).gt(0);
      if (!hasAccountValue) {
        throw new AppError('No trading activity found for this wallet in the date range', 404, {
          wallet,
          start: query.start,
          end: query.end,
        });
      }
    }

    const coins = getCoinsWithActivity(fills);
    const closePricesByCoinDay = new Map<string, string>();
    const notes: string[] = [];

    if (fills.length >= 10000) {
      notes.push('HyperLiquid returns at most 10,000 recent fills; older activity may be omitted.');
    }

    // Fetch daily close prices per coin for unrealized PnL mark-to-market
    const candleStartMs = fetchStartMs;
    await Promise.all(
      [...coins].map(async (coin) => {
        try {
          const prices = await fetchDailyClosePrices(coin, candleStartMs, endMs);
          for (const [dayKey, price] of prices) {
            closePricesByCoinDay.set(buildClosePriceKey(coin, dayKey), price);
          }
        } catch {
          notes.push(`Could not fetch candle data for ${coin}; unrealized PnL may be incomplete.`);
        }
      }),
    );

    const currentEquity = toDecimal(clearinghouse.marginSummary.accountValue);

    // First pass with zero equity to compute total net PnL in the range
    const preliminary = calculateDailyPnl({
      wallet,
      start: query.start,
      end: query.end,
      fills,
      funding,
      closePricesByCoinDay,
      startingEquity: 0,
      lastApiCall,
      notes,
    });

    // Back-calculate starting equity: current value minus net change over range
    const totalNetInRange = toDecimal(preliminary.summary.net_pnl_usd);
    const startingEquity = toNumber(currentEquity.minus(totalNetInRange));

    // Second pass with correct starting equity for rolling equity_usd
    const result = calculateDailyPnl({
      wallet,
      start: query.start,
      end: query.end,
      fills,
      funding,
      closePricesByCoinDay,
      startingEquity,
      lastApiCall,
      notes: [
        ...notes,
        'Equity baseline back-calculated from current account value minus net PnL over the requested range.',
      ],
    });

    res.json(result);
  }),
);

export default router;
