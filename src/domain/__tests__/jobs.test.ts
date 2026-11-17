import { CancelToken, runInBatches } from '../jobs';

const noSleep = async () => undefined;

describe('scan cancellation', () => {
  it('stops between batches and keeps completed work', async () => {
    const token = new CancelToken();
    const processed: number[] = [];
    const outcome = await runInBatches(
      [1, 2, 3, 4, 5, 6],
      async (batch) => {
        processed.push(...batch);
        if (processed.length >= 2) {
          token.cancel();
        }
      },
      { token, batchSize: 2, sleep: noSleep },
    );
    expect(outcome).toBe('cancelled');
    expect(processed).toEqual([1, 2]);
  });

  it('resumes with only the unprocessed items on the next run', async () => {
    const done = new Set<number>([1, 2]);
    const remaining = [1, 2, 3, 4, 5].filter((n) => !done.has(n));
    const progress: [number, number][] = [];
    const outcome = await runInBatches(
      remaining,
      async (batch) => batch.forEach((n) => done.add(n)),
      { token: new CancelToken(), batchSize: 2, sleep: noSleep, onProgress: (d, t) => progress.push([d, t]) },
    );
    expect(outcome).toBe('done');
    expect([...done].sort()).toEqual([1, 2, 3, 4, 5]);
    expect(progress).toEqual([
      [0, 3],
      [2, 3],
      [3, 3],
    ]);
  });

  it('waits while the user is busy and can be cancelled during the wait', async () => {
    const token = new CancelToken();
    let waits = 0;
    const worker = jest.fn(async () => undefined);
    const outcome = await runInBatches([1, 2], worker, {
      token,
      batchSize: 1,
      shouldYield: () => true,
      sleep: async () => {
        waits += 1;
        if (waits === 3) {
          token.cancel();
        }
      },
    });
    expect(outcome).toBe('cancelled');
    expect(worker).not.toHaveBeenCalled();
  });

  it('notifies cancel listeners once, including late subscribers', () => {
    const token = new CancelToken();
    const early = jest.fn();
    token.onCancel(early);
    token.cancel();
    token.cancel();
    const late = jest.fn();
    token.onCancel(late);
    expect(early).toHaveBeenCalledTimes(1);
    expect(late).toHaveBeenCalledTimes(1);
  });
});
