export class CooldownManager {
    private readonly buckets = new Map<string, number>();

    /**
     * Checks and sets a cooldown for a key.
     * Returns remaining milliseconds if still cooling down, or 0 if allowed.
     */
    check(key: string, durationMs: number): number {
        const now = Date.now();
        const expiresAt = this.buckets.get(key) ?? 0;
        if (expiresAt > now) {
            return expiresAt - now;
        }
        this.buckets.set(key, now + durationMs);
        if (this.buckets.size > 5000) {
            this.prune(now);
        }
        return 0;
    }

    private prune(now: number): void {
        for (const [k, exp] of this.buckets) {
            if (exp <= now) this.buckets.delete(k);
        }
    }
}
