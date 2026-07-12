import { env } from '../config/env';
import { AppError } from '../types/responses';
import {
  HyperliquidFill,
  HyperliquidCandle,
  HyperliquidClearinghouseState,
} from '../types/hyperliquid';

interface UserFundingResponse {
  time: number;
  hash: string;
  delta: {
    type: string;
    coin: string;
    usdc: string;
    szi: string;
    fundingRate: string;
  };
}

// All HyperLiquid read queries go through POST /info with a type field
async function postInfo<T>(body: Record<string, unknown>): Promise<T> {
  let response: Response;

  try {
    response = await fetch(env.HYPERLIQUID_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (error) {
    throw new AppError('Failed to connect to HyperLiquid API', 502, {
      cause: error instanceof Error ? error.message : String(error),
    });
  }

  if (response.status === 422) {
    throw new AppError('Invalid request to HyperLiquid API', 400);
  }

  if (!response.ok) {
    throw new AppError(`HyperLiquid API error: ${response.statusText}`, 502);
  }

  return response.json() as Promise<T>;
}

// Paginate fills — API returns max 2000 per batch, 10000 total
export async function fetchUserFillsByTime(
  user: string,
  startTime: number,
  endTime: number,
): Promise<HyperliquidFill[]> {
  const allFills: HyperliquidFill[] = [];
  let cursor = startTime;

  while (cursor <= endTime) {
    const batch = await postInfo<HyperliquidFill[]>({
      type: 'userFillsByTime',
      user,
      startTime: cursor,
      endTime,
    });

    if (batch.length === 0) {
      break;
    }

    allFills.push(...batch);

    if (batch.length < 2000) {
      break;
    }

    const lastTime = batch[batch.length - 1].time;
    if (lastTime <= cursor) {
      break;
    }
    cursor = lastTime + 1;

    if (allFills.length >= 10000) {
      break;
    }
  }

  return allFills.sort((a, b) => a.time - b.time);
}

export async function fetchUserFunding(
  user: string,
  startTime: number,
  endTime: number,
): Promise<UserFundingResponse[]> {
  return postInfo<UserFundingResponse[]>({
    type: 'userFunding',
    user,
    startTime,
    endTime,
  });
}

export async function fetchClearinghouseState(
  user: string,
): Promise<HyperliquidClearinghouseState> {
  return postInfo<HyperliquidClearinghouseState>({
    type: 'clearinghouseState',
    user,
  });
}

export async function fetchCandleSnapshot(
  coin: string,
  startTime: number,
  endTime: number,
  interval = '1d',
): Promise<HyperliquidCandle[]> {
  return postInfo<HyperliquidCandle[]>({
    type: 'candleSnapshot',
    req: { coin, interval, startTime, endTime },
  });
}

// Build map of YYYY-MM-DD → daily close price for a coin
export async function fetchDailyClosePrices(
  coin: string,
  startTime: number,
  endTime: number,
): Promise<Map<string, string>> {
  const candles = await fetchCandleSnapshot(coin, startTime, endTime, '1d');
  const priceMap = new Map<string, string>();

  for (const candle of candles) {
    const dayKey = new Date(candle.T).toISOString().slice(0, 10);
    priceMap.set(dayKey, candle.c);
  }

  return priceMap;
}

export type { UserFundingResponse };
