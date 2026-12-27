<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** VIP 课时包远程选择（显示学生与剩余课时）。选中后通过 change 抛出完整对象 */
import { onMounted, ref, watch } from 'vue'
import { scheduleApi, type VipPackage } from '../api'
import { fmtDay, today } from '@/utils/time'

const { t } = useI18n()

const props = defineProps<{ campusId?: number | null; disabled?: boolean }>()
const model = defineModel<number | null | undefined>()
const emit = defineEmits<{ picked: [pkg: VipPackage | null] }>()
const list = ref<VipPackage[]>([])
const loading = ref(false)

let request = 0
async function search(q = '') {
  const seq = ++request
  loading.value = true
  try {
    const items = await scheduleApi.vipOptions({ q: q || undefined, campusId: props.campusId })
    if (seq !== request) return
    list.value = items
    await ensureSelected()
  } finally {
    if (seq === request) loading.value = false
  }
}
async function ensureSelected() {
  if (model.value && !list.value.some((p) => p.id === model.value)) {
    const seq = request, id = model.value
    const extra = await scheduleApi.vipOptions({ ids: String(model.value) })
    if (seq !== request || id !== model.value) return
    list.value = [...extra, ...list.value]
  }
  emit('picked', list.value.find((p) => p.id === model.value) ?? null)
}
/** 外部刷新剩余课时 */
defineExpose({ reload: () => search() })
onMounted(() => search())
watch(model, ensureSelected)
watch(() => props.campusId, () => search())
</script>

<template>
  <el-select
    v-model="model"
    filterable
    remote
    :remote-method="search"
    :loading="loading"
    clearable
    :disabled="disabled"
    :placeholder="t('schedule.searchStudentNameLessonPackage')"
  >
    <el-option v-for="p in list" :key="p.id" :value="p.id" :label="`${p.student.name} · ${p.name}`">
      <div class="opt">
        <span>{{ p.student.name }} · {{ p.name }}</span>
        <span v-if="p.expireAt" :class="{ 'text-danger': fmtDay(p.expireAt) < today() }">
          {{ t(fmtDay(p.expireAt) < today() ? 'schedule.packExpired' : 'schedule.validUntil') }} {{ fmtDay(p.expireAt) }}
        </span>
        <span class="muted" :class="{ 'text-danger': p.remaining <= 0 }">{{ t('schedule.hLeft', { p0: p.remaining }) }}</span>
      </div>
    </el-option>
  </el-select>
</template>

<style scoped>
.opt { display: flex; justify-content: space-between; gap: 12px; }
</style>
