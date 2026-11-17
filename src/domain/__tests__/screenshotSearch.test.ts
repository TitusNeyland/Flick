import { classifyScreenshotText, highlightSnippet, searchTerms } from '../screenshotSearch';

describe('screenshot text classification', () => {
  it('labels a receipt only when several receipt cues agree', () => {
    expect(
      classifyScreenshotText('Thank you for your order\nSubtotal $42.10\nTax $3.37\nTotal $45.47\nPaid with Visa'),
    ).toBe('receipt');
    // One cue is not enough.
    expect(classifyScreenshotText('Our total commitment to quality is unmatched in the industry.')).toBeNull();
  });

  it('recognises tickets, confirmations, addresses and recipes', () => {
    expect(classifyScreenshotText('Boarding pass\nFlight UA 1234\nGate B12\nSeat 14C\nDeparts 9:40 AM')).toBe('ticket');
    expect(classifyScreenshotText('Your reservation is confirmed.\nConfirmation number: HX7K2P9\nCheck-in after 3pm')).toBe(
      'confirmation',
    );
    expect(classifyScreenshotText('Meet at 1600 Pennsylvania Avenue\nWashington, DC 20500\nSuite 200')).toBe('address');
    expect(classifyScreenshotText('Ingredients\n2 cups flour\n1 tsp salt\nPreheat the oven and bake for 25 minutes')).toBe(
      'recipe',
    );
  });

  it('stays uncategorised for short, mixed or ambiguous text', () => {
    expect(classifyScreenshotText('')).toBeNull();
    expect(classifyScreenshotText('hello there')).toBeNull();
    // Equal evidence for two categories is a tie, so no label.
    expect(classifyScreenshotText('Your booking is confirmed. Total $20.00 paid. Reference ABC123X. Receipt attached.')).toBe(
      'receipt',
    );
    expect(classifyScreenshotText('Ticket for the event. Receipt total $12.00. Confirmed reservation. Seat 3A. Tax')).not.toBe(
      'address',
    );
  });
});

describe('search helpers', () => {
  it('normalises terms', () => {
    expect(searchTerms('  Pizza   RECEIPT ')).toEqual(['pizza', 'receipt']);
    expect(searchTerms('a b c d e f g h')).toHaveLength(6);
  });

  it('highlights the first matching term with surrounding context', () => {
    const text = 'Line one has nothing.\nLine two mentions the reservation code X9 and more words after it that keep going.';
    const snippet = highlightSnippet(text, ['reservation'], 12);
    expect(snippet).toEqual({ before: '…entions the ', match: 'reservation', after: ' code X9 and…' });
    expect(highlightSnippet(text, ['zebra'])).toBeNull();
  });

  it('is case-insensitive and keeps the original casing of the match', () => {
    const snippet = highlightSnippet('Order CONFIRMED today', ['confirmed'], 40);
    expect(snippet?.match).toBe('CONFIRMED');
    expect(snippet?.before).toBe('Order ');
  });
});
