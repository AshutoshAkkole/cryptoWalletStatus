// Typed HTTP error with status code for the global error handler
export class AppError extends Error {
  constructor(
    message: string,
    public statusCode: number,
    public details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export interface TokenMarketData {
  current_price_usd: number;
  market_cap_usd: number;
  total_volume_usd: number;
  price_change_percentage_24h: number;
}

export interface TokenInsightResponse {
  source: 'coingecko';
  token: {
    id: string;
    symbol: string;
    name: string;
    market_data: TokenMarketData;
  };
  insight: {
    reasoning: string;
    sentiment: 'Bullish' | 'Bearish' | 'Neutral';
  };
  model: {
    provider: string;
    model: string;
  };
}

export interface DailyPnlRow {
  date: string;
  realized_pnl_usd: number;
  unrealized_pnl_usd: number;
  fees_usd: number;
  funding_usd: number;
  net_pnl_usd: number;
  equity_usd: number;
}

export interface HyperliquidPnlResponse {
  wallet: string;
  start: string;
  end: string;
  daily: DailyPnlRow[];
  summary: {
    total_realized_usd: number;
    total_unrealized_usd: number;
    total_fees_usd: number;
    total_funding_usd: number;
    net_pnl_usd: number;
  };
  diagnostics: {
    data_source: string;
    last_api_call: string;
    notes: string;
  };
}
