export async function mapBatches<T, R>(
  items: readonly T[],
  size: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const batches: T[][] = []
  for (let start = 0; start < items.length; start += size) {
    batches.push(items.slice(start, start + size))
  }
  return batches.reduce<Promise<R[]>>(async (prev, batch) => {
    const done = await prev
    const next = await Promise.all(batch.map(work))
    return [...done, ...next]
  }, Promise.resolve([]))
}
