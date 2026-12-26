import { createHash } from 'node:crypto';

type Entry = { priority: number; limit: number; start: () => void };
class Quota {
  remaining = 60;
  reset = Date.now() + 60000;
  blocked = 0;
  active = 0;
  queue: Entry[] = [];
  timer?: ReturnType<typeof setTimeout>;
  constructor(readonly key: string) {}
  acquire(priority: number, limit: number, signal: AbortSignal) {
    signal.throwIfAborted();
    pools.set(this.key, this);
    return new Promise<() => void>((resolve, reject) => {
      const abort = () => {
        this.queue = this.queue.filter((e) => e !== entry);
        reject(signal.reason);
        this.pump();
      };
      const entry = {
        priority,
        limit,
        start: () => {
          signal.removeEventListener('abort', abort);
          this.active++;
          this.remaining--;
          resolve(() => {
            this.active--;
            this.pump();
          });
        },
      };
      signal.addEventListener('abort', abort, { once: true });
      this.queue.push(entry);
      this.queue.sort((a, b) => a.priority - b.priority);
      this.pump();
    });
  }
  pump() {
    clearTimeout(this.timer);
    const now = Date.now();
    if (now >= this.reset) {
      this.remaining = 60;
      this.reset = now + 60000;
    }
    while (this.queue.length && now >= this.blocked) {
      const first = this.queue[0]!;
      if (this.active >= first.limit || this.remaining <= (first.priority === 2 ? 5 : 0)) break;
      this.queue.shift()!.start();
    }
    if (!this.queue.length && !this.active) {
      const expiry = Math.max(this.blocked, this.reset);
      this.timer = setTimeout(
        () => {
          if (pools.get(this.key) === this) pools.delete(this.key);
        },
        Math.min(2147483647, Math.max(1, expiry - now)),
      );
      this.timer.unref();
    } else if (this.queue.length) {
      this.timer = setTimeout(
        () => this.pump(),
        Math.min(2147483647, Math.max(1, Math.max(this.blocked, this.reset) - now)),
      );
      if (this.blocked > now && this.blocked < this.reset) {
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.pump(), this.blocked - now);
      }
    }
  }
  observe(response: Response) {
    const headers = response.headers;
    const reset = Number(headers.get('x-ratelimit-reset')) * 1000;
    const remaining = Number(headers.get('x-ratelimit-remaining'));
    if (
      reset > Date.now() &&
      Number.isFinite(reset) &&
      headers.has('x-ratelimit-remaining') &&
      remaining >= 0
    ) {
      this.reset = Math.min(Date.now() + 61000, reset);
      this.remaining = Math.min(this.remaining, remaining);
    }
    if (response.status === 429) {
      const raw = headers.get('retry-after');
      const until =
        raw === null ? NaN : /^\d+$/.test(raw) ? Date.now() + Number(raw) * 1000 : Date.parse(raw);
      this.blocked = Math.max(this.blocked, Number.isFinite(until) ? until : this.reset);
    }
  }
}
const pools = new Map<string, Quota>();
export function quota(base: string, token: string) {
  const key = createHash('sha256')
    .update(base + '\0' + token)
    .digest('hex');
  return pools.get(key) ?? new Quota(key);
}
