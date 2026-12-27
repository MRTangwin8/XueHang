type Answer = string[] | null
export type LocalAnswers = Record<number, Answer>
export type Cache = LocalAnswers & { pending?: LocalAnswers; bases?: LocalAnswers }

export function restoreAnswer(cache: Cache, id: number, server: Answer) {
  const pending = cache.pending ?? cache
  if (!Object.hasOwn(pending, id)) return
  const answer = pending[id]
  // 旧版全量缓存里的空值不是主动清空；没有基准的修改不能推断服务器没变。
  if (!cache.pending && !answer?.length) return
  if (JSON.stringify(answer) === JSON.stringify(server)) return
  const base = cache.bases?.[id]
  return { answer, base, conflict: JSON.stringify(base) !== JSON.stringify(server) }
}
