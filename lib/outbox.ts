export function backoffSeconds(attempts: number): number {
  const base = Math.min(60 * 60, Math.pow(2, Math.max(1, attempts)) * 60);
  return base;
}

export function isRetryable(attempts: number, maxAttempts: number): boolean {
  return attempts < maxAttempts;
}

export type RetryPlan = { status: "pending" | "failed"; delaySeconds: number };

/**
 * Decide what an outbox row does after a failed attempt. A permanent provider
 * error (bad request, missing recipient) fails immediately; a transient one is
 * retried with exponential backoff until `maxAttempts`.
 */
export function planRetry(attempts: number, maxAttempts: number, retryable: boolean): RetryPlan {
  if (!retryable || !isRetryable(attempts, maxAttempts)) {
    return { status: "failed", delaySeconds: 0 };
  }
  return { status: "pending", delaySeconds: backoffSeconds(attempts) };
}