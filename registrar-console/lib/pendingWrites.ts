// One localStorage entry per save avoids losing another tab's queued changes.
export type PendingWrite<T> = { before: T | null; after: T };
export class PendingWrites<T> {
  private active: Promise<void> | null = null;
  private retryAt = 0;
  private failures = 0;
  private sequence = 0;
  constructor(private prefix: string, private send: (item: PendingWrite<T>) => Promise<void>) {}
  entries() {
    if (typeof localStorage === "undefined") return [];
    return Object.keys(localStorage).filter(key => key.startsWith(this.prefix)).sort()
      .map(key => {
        try { return { key, item: JSON.parse(localStorage.getItem(key)!) as PendingWrite<T> }; }
        catch { return { key, item: null }; }
      });
  }
  add(item: PendingWrite<T>) {
    const key = this.prefix + String(Date.now()).padStart(16, "0") + "-" + String(this.sequence++).padStart(6, "0") + "-" + crypto.randomUUID();
    localStorage.setItem(key, JSON.stringify(item)); // Fail before reporting the change as saved.
    this.changed();
  }
  private changed() {
    if (typeof window !== "undefined") window.dispatchEvent(new Event("pending-writes"));
  }
  flush(force = false): Promise<void> {
    if (this.active) return this.active;
    const run = async () => {
      if (!force && Date.now() < this.retryAt) return;
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      try {
        for (const { key, item } of this.entries()) {
          if (!item || !item.after) throw new Error("Recovery data needs attention");
          await this.send(item);
          localStorage.removeItem(key); // Only acknowledge after every table write succeeded.
          this.changed();
        }
        this.failures = 0;
        this.retryAt = 0;
      } catch (error) {
        this.retryAt = Date.now() + Math.min(60000, 2000 * 2 ** Math.min(this.failures++, 5));
        throw error; // Retain this and every subsequent operation, in order.
      }
    };
    const locked = async () => {
      if (typeof navigator !== "undefined" && navigator.locks) {
        await navigator.locks.request(this.prefix, run);
      } else await run();
    };
    this.active = locked().finally(() => { this.active = null; });
    return this.active;
  }
}
