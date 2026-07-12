# DappLooker Token Insight & HyperLiquid PnL Backend

Backend API for crypto token AI insights (CoinGecko + Hugging Face) and HyperLiquid wallet daily PnL analytics.

## Prerequisites

- Node.js 20+
- Docker & Docker Compose (optional)
- Free [Hugging Face](https://huggingface.co) account and API token

## Setup

1. Clone the repository and install dependencies:

```bash
npm install
```

2. Copy environment file and configure:

```bash
cp .env.example .env
```

3. Add your Hugging Face API token to `.env`:

```env
HUGGINGFACE_API_KEY=hf_your_token_here
HUGGINGFACE_MODEL=Qwen/Qwen2.5-7B-Instruct:fastest
HUGGINGFACE_API_URL=https://router.huggingface.co/v1
```

### Hugging Face setup

1. Create a free account at [huggingface.co](https://huggingface.co)
2. Generate an API token at [huggingface.co/settings/tokens](https://huggingface.co/settings/tokens) (enable **Make calls to Inference Providers**)
3. If using a gated model, accept the model license on its Hugging Face page
4. Paste the token into `.env` as `HUGGINGFACE_API_KEY`

The app uses Hugging Face's current **Inference Providers** router (`router.huggingface.co`), not the deprecated `api-inference.huggingface.co` endpoint.

**Note:** Free-tier models may take 10–20 seconds to load on first request (503 response with retry).

## Running locally

```bash
# Development (hot reload)
npm run dev

# Production build
npm run build
npm start
```

Server starts at `http://localhost:3000`.

## Docker

```bash
cp .env.example .env
# Edit .env with your HF token
docker compose up --build
```

## API Endpoints

### Health check

```bash
curl http://localhost:3000/health
```

### Token Insight

Combines CoinGecko market data with AI-generated sentiment analysis.

```bash
curl -X POST http://localhost:3000/api/token/chainlink/insight \
  -H "Content-Type: application/json" \
  -d '{"vs_currency": "usd", "history_days": 30}'
```

**Response:**

```json
{
  "source": "coingecko",
  "token": {
    "id": "chainlink",
    "symbol": "link",
    "name": "Chainlink",
    "market_data": {
      "current_price_usd": 7.23,
      "market_cap_usd": 3500000000,
      "total_volume_usd": 120000000,
      "price_change_percentage_24h": -1.2
    }
  },
  "insight": {
    "reasoning": "Generic market comment",
    "sentiment": "Neutral"
  },
  "model": {
    "provider": "huggingface",
    "model": "Qwen/Qwen2.5-7B-Instruct:fastest"
  }
}
```

### HyperLiquid Daily PnL

Fetches wallet activity and computes daily realized/unrealized PnL, fees, funding, and equity.

**Example wallet:** The address below appears in [HyperLiquid's public API documentation](https://hyperliquid.gitbook.io/hyperliquid-docs/for-developers/api/info-endpoint) (sample `vaultDetails` response). It is a publicly listed example address on the HyperLiquid network — safe to use for testing this endpoint; no private keys or personal data are involved.

```bash
curl "http://localhost:3000/api/hyperliquid/0x005844b2ffb2e122cf4244be7dbcb4f84924907c/pnl?start=2025-01-01&end=2025-01-07"
```

**Query parameters:**

| Param | Format | Description |
|-------|--------|-------------|
| `start` | `YYYY-MM-DD` | Start date (inclusive) |
| `end` | `YYYY-MM-DD` | End date (inclusive, max 90 days) |

**Response:**

```json
{
  "wallet": "0xabc123...",
  "start": "2025-08-01",
  "end": "2025-08-03",
  "daily": [
    {
      "date": "2025-08-01",
      "realized_pnl_usd": 120.5,
      "unrealized_pnl_usd": -15.3,
      "fees_usd": 2.1,
      "funding_usd": -0.5,
      "net_pnl_usd": 102.6,
      "equity_usd": 10102.6
    }
  ],
  "summary": {
    "total_realized_usd": 120.5,
    "total_unrealized_usd": -25.3,
    "total_fees_usd": 3.3,
    "total_funding_usd": -0.8,
    "net_pnl_usd": 91.1
  },
  "diagnostics": {
    "data_source": "hyperliquid_api",
    "last_api_call": "2025-09-22T12:00:00Z",
    "notes": "PnL calculated using daily close prices"
  }
}
```

## PnL calculation

For each day in the requested range:

- **Realized PnL** — sum of `closedPnl` from closed trades
- **Unrealized PnL** — daily change in mark-to-market value of open positions (using daily close prices)
- **Fees** — sum of trading fees from fills
- **Funding** — sum of funding payments
- **Net PnL** — `realized + unrealized − fees + funding`
- **Equity** — rolling account value from back-calculated starting equity

## Tests

```bash
npm test
```

## Known limitations

- **HyperLiquid fills:** API returns at most 10,000 most recent fills per wallet
- **CoinGecko:** Free tier has rate limits (~10–30 req/min)
- **Hugging Face:** First request to a cold model may return 503; the service retries automatically
- **Equity baseline:** Back-calculated from current account value; deposits/withdrawals outside fill data may cause minor drift

## Project structure

```
src/
├── routes/          # Express route handlers
├── services/        # CoinGecko, HuggingFace, HyperLiquid, PnL logic
├── middleware/      # Error handling
├── utils/           # Dates, decimals, wallet validation
└── types/           # TypeScript interfaces
```

## Postman

Import [`postman/collection.json`](postman/collection.json) for ready-made requests.
