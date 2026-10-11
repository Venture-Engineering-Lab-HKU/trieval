import { after } from 'next/server'

/** Attach asynchronous work to Next's request lifetime. This is NOT a durable
 * queue: host timeouts/process loss still require a worker/recovery strategy. */
export function dispatchEvaluation(work: () => Promise<void>, onFailure: (error: unknown) => void | Promise<void>) {
  after(async () => {
    try { await work() } catch (error) { await onFailure(error) }
  })
}
