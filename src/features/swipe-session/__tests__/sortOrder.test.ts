import { makePhoto } from '@/test-utils/fixtures';

import { orderFixedList, readSortOrder, resumeCursor } from '../sortOrder';

const dated = (id: string, creationTime: number) => ({ ...makePhoto(id), creationTime });

describe('fixed list order', () => {
  const list = [dated('b', 200), dated('a', 100), dated('c', 300), dated('a2', 100)];

  it('sorts by date taken both ways, keeping ties in list order', () => {
    expect(orderFixedList(list, 'newest').map((p) => p.id)).toEqual(['c', 'b', 'a', 'a2']);
    expect(orderFixedList(list, 'oldest').map((p) => p.id)).toEqual(['a', 'a2', 'b', 'c']);
  });

  it('flips a month that was built oldest first', () => {
    // The timeline hands over a month's photos oldest first; "Newest first" must still reverse it.
    const month = [dated('jul-1', 1), dated('jul-15', 15), dated('jul-31', 31)];
    expect(orderFixedList(month, 'newest').map((p) => p.id)).toEqual(['jul-31', 'jul-15', 'jul-1']);
    expect(orderFixedList(month, 'oldest').map((p) => p.id)).toEqual(['jul-1', 'jul-15', 'jul-31']);
  });

  it('leaves lists ranked by size or length in their ranking', () => {
    expect(orderFixedList(list, 'newest', true).map((p) => p.id)).toEqual(['b', 'a', 'c', 'a2']);
    expect(orderFixedList(list, 'oldest', true).map((p) => p.id)).toEqual(['b', 'a', 'c', 'a2']);
  });

  it('never changes the list it was given', () => {
    orderFixedList(list, 'oldest');
    expect(list.map((p) => p.id)).toEqual(['b', 'a', 'c', 'a2']);
  });
});

describe('resuming', () => {
  it('resumes only in the order the spot was saved in', () => {
    const progress = { reviewedIds: ['x'], resumeAfterId: 'x', resumeOrder: 'oldest' as const };
    expect(resumeCursor(progress, 'oldest')).toBe('x');
    expect(resumeCursor(progress, 'newest')).toBeUndefined();
  });

  it('treats spots saved before ordering existed as newest first', () => {
    const legacy = { reviewedIds: ['x'], resumeAfterId: 'x' };
    expect(resumeCursor(legacy, 'newest')).toBe('x');
    expect(resumeCursor(legacy, 'oldest')).toBeUndefined();
    expect(resumeCursor(undefined, 'newest')).toBeUndefined();
  });

  it('reads anything unexpected as newest first', () => {
    expect(readSortOrder('oldest')).toBe('oldest');
    expect(readSortOrder(undefined)).toBe('newest');
    expect(readSortOrder('sideways')).toBe('newest');
  });
});
