export type AuthPreparePhase = 'initializing' | 'ready' | 'failed' | 'retrying';

export type AuthLifecycleState = AuthPreparePhase | 'authenticated';

/**
 * Cache an async initialization so concurrent callers share the in-flight
 * attempt and resolved calls stay memoized, while a rejected attempt clears
 * the cache so a subsequent retry actually runs again.
 */
export function createRetryableOnce(run: () => Promise<void>): () => Promise<void> {
  let current: Promise<void> | null = null;
  return () => {
    if (current) return current;
    let raw: Promise<void>;
    try {
      raw = run();
    } catch (error) {
      return Promise.reject(error);
    }
    const guarded = raw.catch((error: unknown) => {
      if (current === guarded) current = null;
      throw error;
    });
    current = guarded;
    return guarded;
  };
}

export function deriveAuthLifecycleState(
  preparePhase: AuthPreparePhase,
  hasUser: boolean,
): AuthLifecycleState {
  if (preparePhase === 'ready' && hasUser) return 'authenticated';
  return preparePhase;
}

export function canStartGoogleLogin(state: AuthLifecycleState): boolean {
  return state === 'ready' || state === 'authenticated';
}

export function isAuthRetryState(state: AuthLifecycleState): boolean {
  return state === 'failed' || state === 'retrying';
}
