<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/** 教室选择，按楼栋分组。<RoomSelect v-model="form.roomId" :campus-id="form.campusId" /> */
import { computed, onMounted, ref, watch } from 'vue'
import { api } from '@/api/http'

const { t } = useI18n()

export interface RoomOpt { id: number; name: string; building: string | null; kind: string; campusId: number; capacity: number; allowVip: boolean }
const props = defineProps<{ campusId?: number | null; multiple?: boolean; vipOnly?: boolean; placeholder?: string; availability?: { id: number; busy: number }[] }>()
const model = defineModel<number | number[] | null | undefined>()
const list = ref<RoomOpt[]>([])

async function load() {
  list.value = await api.get<RoomOpt[]>('/common/rooms', { campusId: props.campusId || undefined })
}
const busy = computed(() => new Map(props.availability?.map(r => [r.id, r.busy])))
const groups = computed(() => {
  const m = new Map<string, RoomOpt[]>()
  for (const r of list.value) {
    if (props.vipOnly && !r.allowVip) continue
    const k = r.building || t('common.other')
    m.set(k, [...(m.get(k) ?? []), r])
  }
  if (props.availability) for (const rooms of m.values()) rooms.sort((a, b) => (busy.value.get(a.id) ?? 0) - (busy.value.get(b.id) ?? 0))
  return [...m.entries()]
})
onMounted(load)
watch(() => props.campusId, load)
// 切到 VIP 时，原来选的教室若不可用于 VIP 就清空
watch(() => props.vipOnly, on => { if (on && list.value.some(r => r.id === model.value && !r.allowVip)) model.value = null })
</script>

<template>
  <el-select v-model="model" :multiple="multiple" filterable clearable :placeholder="placeholder ?? t('select.room')">
    <el-option-group v-for="[b, rooms] in groups" :key="b" :label="b">
      <el-option v-for="r in rooms" :key="r.id" :value="r.id" :label="r.name">
        {{ r.name }}
        <span v-if="busy.has(r.id)" style="float:right;margin-left:16px" :class="busy.get(r.id) ? 'muted' : 'text-success'">
          {{ busy.get(r.id) ? t('schedule.roomBusy', { n: busy.get(r.id) }) : t('schedule.available') }}
        </span>
      </el-option>
    </el-option-group>
  </el-select>
</template>
