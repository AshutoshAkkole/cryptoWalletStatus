import Decimal from 'decimal.js';
import { HyperliquidFill, PositionState } from '../types/hyperliquid';
import { DailyPnlRow, HyperliquidPnlResponse } from '../types/responses';
import { getDayKey, iterateDays, dateEndToMs, dateToMs } from '../utils/dates';
import { toDecimal, toNumber } from '../utils/decimal';

type FundingEntry = {
  time: number;
  delta: { usdc: string };
};

// Update position ledger after a single fill (weighted avg entry, long/short aware)
export function applyFill(positions: Map<string, PositionState>, fill: HyperliquidFill): void {
  const coin = fill.coin;
  const sz = toDecimal(fill.sz);
  const px = toDecimal(fill.px);
  const signedDelta = fill.side === 'B' ? sz : sz.negated(); // B = buy, A = sell

  const current = positions.get(coin) ?? {
    size: new Decimal(0),
    entryPrice: new Decimal(0),
  };

  const oldSize = current.size;
  const newSize = oldSize.plus(signedDelta);

  if (oldSize.isZero()) {
    positions.set(coin, { size: newSize, entryPrice: px });
    return;
  }

  if (newSize.isZero()) {
    positions.delete(coin);
    return;
  }

  const sameDirection =
    signedDelta.isZero() ||
    (oldSize.isPositive() && signedDelta.isPositive()) ||
    (oldSize.isNegative() && signedDelta.isNegative());

  if (sameDirection) {
    // Adding to position — recalculate weighted average entry
    const totalCost = oldSize.abs().times(current.entryPrice).plus(signedDelta.abs().times(px));
    const newEntry = totalCost.div(newSize.abs());
    positions.set(coin, { size: newSize, entryPrice: newEntry });
    return;
  }

  const flippedSide =
    !oldSize.isZero() && !newSize.isZero() && oldSize.isPositive() !== newSize.isPositive();

  if (flippedSide) {
    positions.set(coin, { size: newSize, entryPrice: px });
    return;
  }

  // Reducing position — entry price of remainder stays the same
  positions.set(coin, { size: newSize, entryPrice: current.entryPrice });
}

// Replay all fills up to a timestamp to get open positions at that moment
export function replayPositions(
  fills: HyperliquidFill[],
  upToMs: number,
): Map<string, PositionState> {
  const positions = new Map<string, PositionState>();

  for (const fill of fills) {
    if (fill.time > upToMs) {
      break;
    }
    applyFill(positions, fill);
  }

  return positions;
}

// Total unrealized PnL at end of day: sum of size × (close − entry) per open position
export function computeUnrealizedSnapshot(
  positions: Map<string, PositionState>,
  closePrices: Map<string, string>,
  dayKey: string,
): Decimal {
  let total = new Decimal(0);

  for (const [coin, pos] of positions) {
    if (pos.size.isZero()) {
      continue;
    }

    const closeStr = closePrices.get(`${coin}:${dayKey}`);
    if (!closeStr) {
      continue;
    }

    const closePrice = toDecimal(closeStr);
    const pnl = pos.size.times(closePrice.minus(pos.entryPrice));
    total = total.plus(pnl);
  }

  return total;
}

export function groupFillsByDay(fills: HyperliquidFill[]): Map<string, HyperliquidFill[]> {
  const grouped = new Map<string, HyperliquidFill[]>();

  for (const fill of fills) {
    const day = getDayKey(fill.time);
    const list = grouped.get(day) ?? [];
    list.push(fill);
    grouped.set(day, list);
  }

  return grouped;
}

export function groupFundingByDay(funding: FundingEntry[]): Map<string, Decimal> {
  const grouped = new Map<string, Decimal>();

  for (const entry of funding) {
    const day = getDayKey(entry.time);
    const current = grouped.get(day) ?? new Decimal(0);
    grouped.set(day, current.plus(toDecimal(entry.delta.usdc)));
  }

  return grouped;
}

export interface PnlCalculatorInput {
  wallet: string;
  start: string;
  end: string;
  fills: HyperliquidFill[];
  funding: FundingEntry[];
  closePricesByCoinDay: Map<string, string>;
  startingEquity: number;
  lastApiCall: string;
  notes?: string[];
}

export function calculateDailyPnl(input: PnlCalculatorInput): HyperliquidPnlResponse {
  const {
    wallet,
    start,
    end,
    fills,
    funding,
    closePricesByCoinDay,
    startingEquity,
    lastApiCall,
    notes = [],
  } = input;

  const days = iterateDays(new Date(dateToMs(start)), new Date(dateToMs(end)));
  const fillsByDay = groupFillsByDay(fills);
  const fundingByDay = groupFundingByDay(funding);

  const daily: DailyPnlRow[] = [];
  let equity = toDecimal(startingEquity);
  // Baseline unrealized at day before range start (for daily delta calculation)
  let prevUnrealized = computeUnrealizedSnapshot(
    replayPositions(fills, dateToMs(start) - 1),
    closePricesByCoinDay,
    days[0] ? getPreviousDayKey(days[0]) : start,
  );

  for (const day of days) {
    const dayFills = fillsByDay.get(day) ?? [];

    let realized = new Decimal(0);
    let fees = new Decimal(0);

    for (const fill of dayFills) {
      realized = realized.plus(toDecimal(fill.closedPnl));
      fees = fees.plus(toDecimal(fill.fee));
    }

    const fundingAmount = fundingByDay.get(day) ?? new Decimal(0);
    const endOfDayMs = dateEndToMs(day);
    const positions = replayPositions(fills, endOfDayMs);
    const currentUnrealized = computeUnrealizedSnapshot(positions, closePricesByCoinDay, day);
    const unrealizedChange = currentUnrealized.minus(prevUnrealized);

    // Assignment formula: net = realized + unrealized − fees + funding
    const net = realized.plus(unrealizedChange).minus(fees).plus(fundingAmount);
    equity = equity.plus(net);

    daily.push({
      date: day,
      realized_pnl_usd: toNumber(realized),
      unrealized_pnl_usd: toNumber(unrealizedChange),
      fees_usd: toNumber(fees),
      funding_usd: toNumber(fundingAmount),
      net_pnl_usd: toNumber(net),
      equity_usd: toNumber(equity),
    });

    prevUnrealized = currentUnrealized;
  }

  const summary = daily.reduce(
    (acc, row) => ({
      total_realized_usd: acc.total_realized_usd + row.realized_pnl_usd,
      total_unrealized_usd: acc.total_unrealized_usd + row.unrealized_pnl_usd,
      total_fees_usd: acc.total_fees_usd + row.fees_usd,
      total_funding_usd: acc.total_funding_usd + row.funding_usd,
      net_pnl_usd: acc.net_pnl_usd + row.net_pnl_usd,
    }),
    {
      total_realized_usd: 0,
      total_unrealized_usd: 0,
      total_fees_usd: 0,
      total_funding_usd: 0,
      net_pnl_usd: 0,
    },
  );

  Object.keys(summary).forEach((key) => {
    const k = key as keyof typeof summary;
    summary[k] = Number(summary[k].toFixed(4));
  });

  return {
    wallet,
    start,
    end,
    daily,
    summary,
    diagnostics: {
      data_source: 'hyperliquid_api',
      last_api_call: lastApiCall,
      notes:
        notes.length > 0
          ? notes.join(' ')
          : 'PnL calculated using daily close prices. Unrealized reflects daily mark-to-market change.',
    },
  };
}

function getPreviousDayKey(dayKey: string): string {
  const date = new Date(`${dayKey}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function getCoinsWithActivity(fills: HyperliquidFill[]): Set<string> {
  return new Set(fills.map((f) => f.coin));
}

export function buildClosePriceKey(coin: string, dayKey: string): string {
  return `${coin}:${dayKey}`;
}
