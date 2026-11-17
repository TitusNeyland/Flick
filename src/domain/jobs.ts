export class CancelToken {
  private cancelledFlag = false;
  private listeners = new Set<() => void>();

  get cancelled(): boolean {
    return this.cancelledFlag;
  }

  cancel(): void {
    if (this.cancelledFlag) {
      return;
    }
    this.cancelledFlag = true;
    this.listeners.forEach((listener) => listener());
    this.listeners.clear();
  }

  onCancel(listener: () => void): () => void {
    if (this.cancelledFlag) {
      listener();
      return () => undefined;
    }
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
}

export type JobOutcome = 'done' | 'cancelled';

export interface BatchOptions {
  token: CancelToken;
  batchSize: number;
  onProgress?: (done: number, total: number) => void;
  /** While this returns true the runner waits between batches (e.g. the user is swiping). */
  shouldYield?: () => boolean;
  yieldMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Runs `worker` over `items` in fixed-size batches. Work already persisted by completed batches
 * survives cancellation, so the next run resumes from whatever is still unprocessed.
 */
export async function runInBatches<T>(
  items: readonly T[],
  worker: (batch: T[]) => Promise<void>,
  options: BatchOptions,
): Promise<JobOutcome> {
  const sleep = options.sleep ?? defaultSleep;
  const yieldMs = options.yieldMs ?? 400;
  let done = 0;
  options.onProgress?.(0, items.length);

  for (let start = 0; start < items.length; start += options.batchSize) {
    while (options.shouldYield?.() && !options.token.cancelled) {
      await sleep(yieldMs);
    }
    if (options.token.cancelled) {
      return 'cancelled';
    }
    const batch = items.slice(start, start + options.batchSize);
    await worker(batch);
    done += batch.length;
    options.onProgress?.(done, items.length);
  }

  return options.token.cancelled ? 'cancelled' : 'done';
}
