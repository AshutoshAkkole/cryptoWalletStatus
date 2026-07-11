import {
  applyFill,
  replayPositions,
  computeUnrealizedSnapshot,
  groupFillsByDay,
  groupFundingByDay,
  calculateDailyPnl,
  buildClosePriceKey,
} from '../src/services/pnlCalculator';
import { HyperliquidFill } from '../src/types/hyperliquid';
import fillsFixture from './fixtures/fills.json';
import fundingFixture from './fixtures/funding.json';

const fills = fillsFixture as HyperliquidFill[];

describe('pnlCalculator', () => {
  describe('applyFill', () => {
    it('opens a long position', () => {
      const positions = new Map();
      applyFill(positions, fills[0]);

      const btc = positions.get('BTC');
      expect(btc.size.toNumber()).toBe(0.1);
      expect(btc.entryPrice.toNumber()).toBe(50000);
    });

    it('reduces position on close', () => {
      const positions = new Map();
      applyFill(positions, fills[0]);
      applyFill(positions, fills[1]);

      const btc = positions.get('BTC');
      expect(btc.size.toNumber()).toBe(0.05);
    });
  });

  describe('groupFillsByDay', () => {
    it('groups fills by UTC day', () => {
      const grouped = groupFillsByDay(fills);
      expect(grouped.get('2024-08-01')?.length).toBe(1);
      expect(grouped.get('2024-08-02')?.length).toBe(1);
    });
  });

  describe('groupFundingByDay', () => {
    it('sums funding by day', () => {
      const grouped = groupFundingByDay(fundingFixture);
      expect(grouped.get('2024-08-01')?.toNumber()).toBe(-0.5);
      expect(grouped.get('2024-08-02')?.toNumber()).toBe(-0.3);
    });
  });

  describe('computeUnrealizedSnapshot', () => {
    it('computes mark-to-market unrealized', () => {
      const positions = replayPositions(fills, fills[0].time);
      const prices = new Map<string, string>();
      prices.set(buildClosePriceKey('BTC', '2024-08-01'), '51000');

      const unrealized = computeUnrealizedSnapshot(positions, prices, '2024-08-01');
      expect(unrealized.toNumber()).toBe(100);
    });
  });

  describe('calculateDailyPnl', () => {
    it('produces daily rows with correct net pnl formula', () => {
      const closePrices = new Map<string, string>();
      closePrices.set(buildClosePriceKey('BTC', '2024-07-31'), '49000');
      closePrices.set(buildClosePriceKey('BTC', '2024-08-01'), '51000');
      closePrices.set(buildClosePriceKey('BTC', '2024-08-02'), '51500');

      const result = calculateDailyPnl({
        wallet: '0xabc',
        start: '2024-08-01',
        end: '2024-08-02',
        fills,
        funding: fundingFixture,
        closePricesByCoinDay: closePrices,
        startingEquity: 10000,
        lastApiCall: '2025-01-01T00:00:00Z',
      });

      expect(result.daily).toHaveLength(2);
      expect(result.daily[0].realized_pnl_usd).toBe(0);
      expect(result.daily[0].fees_usd).toBe(2.5);
      expect(result.daily[0].funding_usd).toBe(-0.5);
      expect(result.daily[1].realized_pnl_usd).toBe(100);
      expect(result.daily[1].fees_usd).toBe(1.3);
      expect(result.summary.total_realized_usd).toBe(100);
    });

    it('rolls equity forward from starting equity', () => {
      const closePrices = new Map<string, string>();
      closePrices.set(buildClosePriceKey('BTC', '2024-07-31'), '49000');
      closePrices.set(buildClosePriceKey('BTC', '2024-08-01'), '51000');
      closePrices.set(buildClosePriceKey('BTC', '2024-08-02'), '51500');

      const result = calculateDailyPnl({
        wallet: '0xabc',
        start: '2024-08-01',
        end: '2024-08-02',
        fills,
        funding: fundingFixture,
        closePricesByCoinDay: closePrices,
        startingEquity: 10000,
        lastApiCall: '2025-01-01T00:00:00Z',
      });

      const day1Net = result.daily[0].net_pnl_usd;
      expect(result.daily[0].equity_usd).toBe(Number((10000 + day1Net).toFixed(4)));
    });
  });
});
