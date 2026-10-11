import assert from 'node:assert/strict'

// Explicit offline SDK double: unexpected reads/writes fail immediately.
// This records SDK contracts, not RLS, database transactions, or storage health.
export function scriptedDatabase(steps = [], uploads = [], rpcs = [], removals = []) {
  const pending = [...steps], pendingUploads = [...uploads], pendingRpcs = [...rpcs], pendingRemovals = [...removals], queries = [], storageCalls = [], rpcCalls = []
  const db = {
    async rpc(name, args) {
      const step = pendingRpcs.shift()
      assert.ok(step, 'Unexpected RPC: ' + name)
      if (step.name) assert.equal(step.name, name)
      rpcCalls.push({ name, args })
      if (step.reject) throw step.reject
      return { data: step.data ?? null, error: step.error ?? null }
    },
    from(table) {
      const step = pending.shift()
      assert.ok(step, `Unexpected database access: ${table}`)
      assert.equal(table, step.table)
      const query = { table, steps: [] }
      queries.push(query)
      const chain = {}
      for (const method of ['select', 'eq', 'neq', 'or', 'in', 'order', 'insert', 'single', 'maybeSingle', 'limit', 'delete', 'update', 'gte', 'is', 'range', 'upsert']) {
        chain[method] = (...args) => {
          query.steps.push([method, ...args.map(value => typeof value === 'string' && method === 'select' ? value.replace(/\s+/g, ' ').trim() : value)])
          return chain
        }
      }
      chain.then = (resolve, reject) => step.reject
        ? Promise.reject(step.reject).then(resolve, reject)
        : Promise.resolve({ data: step.data ?? null, error: step.error ?? null, count: step.count ?? null }).then(resolve, reject)
      return chain
    },
    storage: {
      from(bucket) {
        return {
          async upload(storagePath, file) {
            const step = pendingUploads.shift()
            assert.ok(step, 'Unexpected storage upload')
            storageCalls.push(['upload', bucket, storagePath, file])
            return { error: step.error ?? null }
          },
          getPublicUrl(storagePath) {
            storageCalls.push(['getPublicUrl', bucket, storagePath])
            return { data: { publicUrl: `https://storage.invalid/${bucket}/${storagePath}` } }
          },
          async remove(paths) {
            const step = pendingRemovals.shift()
            assert.ok(step, 'Unexpected storage removal')
            storageCalls.push(['remove', bucket, paths])
            if (step.reject) throw step.reject
            return { error: step.error ?? null }
          },
        }
      },
    },
  }
  return { db, queries, storageCalls, rpcCalls, done() { assert.equal(pending.length, 0, 'Unused database response'); assert.equal(pendingUploads.length, 0, 'Unused storage response'); assert.equal(pendingRpcs.length, 0, 'Unused RPC response'); assert.equal(pendingRemovals.length, 0, 'Unused storage removal') } }
}
