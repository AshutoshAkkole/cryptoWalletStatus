import { extractJsonFromText, parseInsightResponse, insightSchema } from '../src/services/huggingface';

describe('huggingfaceParser', () => {
  describe('extractJsonFromText', () => {
    it('parses raw JSON', () => {
      const raw = '{"reasoning": "Stable market.", "sentiment": "Neutral"}';
      const parsed = extractJsonFromText(raw);
      expect(parsed).toEqual({ reasoning: 'Stable market.', sentiment: 'Neutral' });
    });

    it('extracts JSON from markdown fences', () => {
      const raw = 'Here is the analysis:\n```json\n{"reasoning": "Strong momentum.", "sentiment": "Bullish"}\n```';
      const parsed = extractJsonFromText(raw);
      expect(parsed).toEqual({ reasoning: 'Strong momentum.', sentiment: 'Bullish' });
    });

    it('throws on missing JSON', () => {
      expect(() => extractJsonFromText('no json here')).toThrow('AI response did not contain valid JSON');
    });
  });

  describe('parseInsightResponse', () => {
    it('validates sentiment enum', () => {
      const result = parseInsightResponse('{"reasoning": "Test", "sentiment": "Bearish"}');
      expect(result.sentiment).toBe('Bearish');
    });

    it('rejects invalid sentiment', () => {
      expect(() =>
        parseInsightResponse('{"reasoning": "Test", "sentiment": "Maybe"}'),
      ).toThrow('AI response failed validation');
    });
  });

  describe('insightSchema', () => {
    it('requires non-empty reasoning', () => {
      const result = insightSchema.safeParse({ reasoning: '', sentiment: 'Neutral' });
      expect(result.success).toBe(false);
    });
  });
});
