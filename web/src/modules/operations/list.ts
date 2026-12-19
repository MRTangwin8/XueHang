import { ref, shallowRef } from 'vue'
import { useRoute } from 'vue-router'
import { api, type Paged } from '@/api/http'

export function useList<T, M>(name: string, filters: () => object) {
  const due = ref(useRoute().query.due === '1'), q = ref(''), page = ref(1), loading = ref(false)
  const result = shallowRef<Paged<T> & M>()
  let version = 0
  async function load(p = 1) {
    const revision = ++version
    loading.value = true
    try {
      const data = await api.get<Paged<T> & M>(`/operations/${name}`, { page: p, pageSize: 20, q: q.value.trim() || undefined, due: due.value ? 1 : undefined, ...filters() })
      if (version !== revision) return
      if (!data.items.length && p > 1) return void load(1)
      page.value = p; result.value = data
    } catch { if (version === revision) result.value = undefined }
    finally { if (version === revision) loading.value = false }
  }
  return { due, q, page, loading, result, load }
}
