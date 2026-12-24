/** Gives up on work that takes too long. The work itself cannot be stopped, but nobody waits for it any more. */
export async function within<T>(milliseconds: number, work: Promise<T>): Promise<T> {
  const { promise: limit, reject } = Promise.withResolvers<never>();
  const timer = setTimeout(() => reject(new Error("The database did not answer in time.")), milliseconds);
  try {
    return await Promise.race([work, limit]);
  } finally {
    clearTimeout(timer);
  }
}

/** Runs work whose failure must not reach the visitor. The log names the error, never the visit. */
export async function quietly(work: () => Promise<unknown>): Promise<void> {
  try {
    await work();
  } catch (error) {
    console.error("Counting failed:", error instanceof Error ? error.message : "unknown error");
  }
}
