<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/**
 * 教职工选择。identity="TEACHER" 只列教师（担当老师 / 签约老师 / 任课老师）。
 * <UserSelect v-model="form.mainTeacherId" identity="TEACHER" />
 * <UserSelect v-model="form.teacherIds" multiple identity="TEACHER" />
 */
import { ref, watch } from 'vue'
import { api } from '@/api/http'

const { t } = useI18n()

interface U { id: number; name: string; staffNo: string; identity: string; campusId: number | null }
const props = defineProps<{
  identity?: 'TEACHER' | 'STAFF' | 'OTHER'
  campusId?: number | null
  multiple?: boolean
  placeholder?: string
  clearable?: boolean
}>()
const model = defineModel<number | number[] | null | undefined>()
const list = ref<U[]>([])

let revision = 0
let query = ''
async function load(q = '') {
  query = q
  const seq = ++revision
  const filter = { identity: props.identity, campusId: props.campusId || undefined }
  const rows = await api.get<U[]>('/common/users', { ...filter, q: q.trim() || undefined })
  if (seq !== revision) return
  const selected = Array.isArray(model.value) ? model.value : model.value ? [model.value] : []
  const missing = selected.filter(id => !rows.some(u => u.id === id))
  const extra = missing.length ? await api.get<U[]>('/common/users', { ...filter, ids: missing.join(',') }) : []
  if (seq === revision) list.value = [...rows, ...extra]
}
watch(() => [props.identity, props.campusId], () => load(), { immediate: true })
watch(model, () => load(query), { deep: true })
</script>

<template>
  <el-select
    v-model="model"
    :multiple="multiple"
    filterable remote :remote-method="load"
    @visible-change="open => { if (open && query) load() }"
    :clearable="clearable !== false"
    :placeholder="placeholder ?? (identity === 'TEACHER' ? t('select.teacher') : t('select.staff'))"
  >
    <el-option v-for="u in list" :key="u.id" :value="u.id" :label="u.name">
      <span>{{ u.name }}</span><span class="muted" style="float: right">{{ u.staffNo }}</span>
    </el-option>
  </el-select>
</template>
