import { env } from '../config/env';
import { AppError } from '../types/responses';
import {
  CoinGeckoCoinResponse,
  CoinGeckoMarketChartResponse,
} from '../types/coingecko';
import { TokenMarketData } from '../types/responses';

export interface TokenData {
  id: string;
  symbol: string;
  name: string;
  market_data: TokenMarketData;
  historySummary?: {
    days: number;
    start_price: number;
    end_price: number;
    min_price: number;
    max_price: number;
    change_pct: number;
  };
}

async function fetchJson<T>(url: string): Promise<T> {
  let response: Response;

  try {
    response = await fetch(url);
  } catch (error) {
    throw new AppError('Failed to connect to CoinGecko API', 502, {
      cause: error instanceof Error ? error.message : String(error),
    });
  }

  if (response.status === 404) {
    throw new AppError('Token not found on CoinGecko', 404);
  }

  if (response.status === 429) {
    throw new AppError('CoinGecko rate limit exceeded. Please retry later.', 429);
  }

  if (!response.ok) {
    throw new AppError(`CoinGecko API error: ${response.statusText}`, 502);
  }

  return response.json() as Promise<T>;
}

// Map CoinGecko response to assignment response shape
function mapMarketData(data: CoinGeckoCoinResponse, vsCurrency: string): TokenMarketData {
  const md = data.market_data;
  return {
    current_price_usd: md.current_price[vsCurrency] ?? 0,
    market_cap_usd: md.market_cap[vsCurrency] ?? 0,
    total_volume_usd: md.total_volume[vsCurrency] ?? 0,
    price_change_percentage_24h: md.price_change_percentage_24h ?? 0,
  };
}

// Summarize price history for the AI prompt
function summarizeHistory(chart: CoinGeckoMarketChartResponse, days: number) {
  const prices = chart.prices.map(([, price]) => price);
  if (prices.length === 0) {
    return undefined;
  }

  const startPrice = prices[0];
  const endPrice = prices[prices.length - 1];
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const changePct = startPrice === 0 ? 0 : ((endPrice - startPrice) / startPrice) * 100;

  return {
    days,
    start_price: startPrice,
    end_price: endPrice,
    min_price: minPrice,
    max_price: maxPrice,
    change_pct: Number(changePct.toFixed(2)),
  };
}

export async function fetchTokenData(
  tokenId: string,
  vsCurrency = 'usd',
  historyDays = 30,
): Promise<TokenData> {
  const baseUrl = env.COINGECKO_BASE_URL;
  // Trim payload — skip tickers, community, developer data
  const coinUrl = `${baseUrl}/coins/${encodeURIComponent(tokenId)}?localization=false&tickers=false&community_data=false&developer_data=false`;
  const coin = await fetchJson<CoinGeckoCoinResponse>(coinUrl);

  let historySummary: TokenData['historySummary'];
  if (historyDays > 0) {
    const chartUrl = `${baseUrl}/coins/${encodeURIComponent(tokenId)}/market_chart?vs_currency=${vsCurrency}&days=${historyDays}&interval=daily`;
    const chart = await fetchJson<CoinGeckoMarketChartResponse>(chartUrl);
    historySummary = summarizeHistory(chart, historyDays);
  }

  return {
    id: coin.id,
    symbol: coin.symbol,
    name: coin.name,
    market_data: mapMarketData(coin, vsCurrency),
    historySummary,
  };
}

// Structured prompt instructing the model to return JSON only
export function buildInsightPrompt(token: TokenData): string {
  const { market_data: md, historySummary } = token;

  const historyBlock = historySummary
    ? `
Historical trend (${historySummary.days} days):
- Start price: $${historySummary.start_price}
- End price: $${historySummary.end_price}
- Min/Max: $${historySummary.min_price} / $${historySummary.max_price}
- Period change: ${historySummary.change_pct}%`
    : '';

  return `You are a crypto market analyst. Analyze the following token and respond with ONLY valid JSON (no markdown, no extra text).

Token: ${token.name} (${token.symbol.toUpperCase()})
ID: ${token.id}
Current price (USD): $${md.current_price_usd}
Market cap (USD): $${md.market_cap_usd}
24h volume (USD): $${md.total_volume_usd}
24h price change: ${md.price_change_percentage_24h}%
${historyBlock}

Respond with this exact JSON schema:
{"reasoning": "<2-3 sentence market analysis>", "sentiment": "Bullish" | "Bearish" | "Neutral"}`;
}
