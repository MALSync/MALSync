import type { xhrResponseI } from '../messageInterface';

export function isAniListRequest(url: string) {
  return /^https:\/\/graphql\.anilist\.co\/?(?:\?|$)/i.test(url);
}

// One queue in the extension background coordinates popup, tabs and daily sync.
// Stay below AniList's degraded 30 requests/minute limit and avoid bursts.
export class AniListRateLimiter {
  private queue: Promise<unknown> = Promise.resolve();

  private nextRequest = 0;

  private interval = 2100;

  constructor(
    private now = () => Date.now(),
    private wait = (ms: number) =>
      new Promise<void>(resolve => {
        setTimeout(resolve, ms);
      }),
  ) {}

  request(send: () => Promise<xhrResponseI>, rateLimited: (active: boolean) => void) {
    const result = this.queue.then(async () => {
      let limited = false;
      const startedAt = this.now();
      try {
        for (let attempt = 0; ; attempt++) {
          while (this.nextRequest > this.now()) {
            // eslint-disable-next-line no-await-in-loop
            await this.wait(this.nextRequest - this.now());
          }
          // eslint-disable-next-line no-await-in-loop
          const response = await send();
          const headers = response.rateLimitHeaders ?? {};
          const limit = Number(headers['x-ratelimit-limit']);
          if (limit > 0) this.interval = Math.max(2100, Math.ceil(60000 / limit) + 100);
          this.nextRequest = this.now() + this.interval;

          if (response.status === 429 || headers['x-ratelimit-remaining'] === '0') {
            const retryAfter = headers['retry-after'];
            const seconds = retryAfter ? Number(retryAfter) : NaN;
            const retryAt = Number.isFinite(seconds)
              ? this.now() + seconds * 1000
              : Date.parse(retryAfter ?? '');
            const resetAt = Number(headers['x-ratelimit-reset']) * 1000;
            const deadlines = [retryAt, resetAt].filter(
              time => Number.isFinite(time) && time > this.now(),
            );
            // Missing/expired headers must not cause another burst of retries.
            const cooldown = deadlines.length ? Math.max(...deadlines) : this.now() + 60000;
            this.nextRequest = Math.max(this.nextRequest, cooldown + 1000);
          }

          if (response.status !== 429 || attempt >= 4 || this.nextRequest - startedAt > 180000) {
            return response;
          }
          limited = true;
          rateLimited(true);
        }
      } finally {
        if (limited) rateLimited(false);
      }
    });
    // A failed request must never poison the rest of the queue.
    this.queue = result.catch(() => {});
    return result;
  }
}
