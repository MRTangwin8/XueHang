<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useIsMobile } from '@/utils/format'
import { academic, type Change, type Schedule, type Section } from '../api'
import { local, useTerms, weekday } from '../useAcademic'
import TermSelect from '../components/TermSelect.vue'
import SyllabusDetail from '../components/SyllabusDetail.vue'

const props = defineProps<{ portal?: boolean; preview?: boolean }>()
const { t } = useI18n()
const { term, termId, terms, route, query } = useTerms(props.portal)
const mobile = useIsMobile()
const data = ref<Schedule>({ sections: [], changes: [], periods: [] })
const selected = ref<Section>(), loading = ref(false)
const zone = computed(() => term.value?.campus.timezone)
const sections = computed(() => data.value.sections)
const changes = computed(() => data.value.changes)
const icons: Record<string, string> = { CANCELLED: 'CircleClose', MAKEUP: 'CirclePlus', TIME: 'Clock', ROOM: 'Location' }
const filters = ['teacher', 'room', 'section'] as const
const labels = { teacher: 'teacher', room: 'room', section: 'sections' }
const options = computed(() => {
  const room = new Map<number, string>(), teacher = new Map<number, string>(), section = new Map<number, string>()
  for (const s of sections.value) {
    if (s.teacher) teacher.set(s.teacher.id, s.teacher.name)
    section.set(s.id, s.name)
    for (const p of s.slots) if (p.roomId && p.roomName) room.set(p.roomId, p.roomName)
  }
  for (const c of changes.value) if (c.roomId && c.roomName) room.set(c.roomId, c.roomName)
  return { teacher, room, section }
})
const chosen = (key: typeof filters[number]) => props.portal ? undefined : Number(route.query[key]) || undefined
const matches = (s: Section) => (!chosen('teacher') || s.teacher?.id === chosen('teacher')) && (!chosen('section') || chosen('section') === s.id)
const visible = computed(() => sections.value.filter(matches))
const visibleChanges = computed(() => changes.value.filter(c => visible.value.some(s => s.id === c.sectionId)
  && (!chosen('room') || c.roomId === chosen('room') || c.plannedRoomId === chosen('room'))))
const cells = computed(() => visible.value.flatMap(row => row.slots.filter(p => !chosen('room') || p.roomId === chosen('room')).map(slot => ({
  row, slot, flags: [...new Set(visibleChanges.value.filter(c => c.termSlot === slot.id).flatMap(c => c.marks))],
}))).sort((a, b) => a.slot.period - b.slot.period))
const days = computed(() => Array.from({ length: 7 }, (_, i) => i + 1).filter(d => !mobile.value || cells.value.some(c => c.slot.weekday === d)))
function original(c: Change) {
  return [c.marks.includes('TIME') && local(c.plannedStartAt, zone.value), c.marks.includes('ROOM') && c.plannedRoomName].filter(Boolean).join(' · ')
}
watch(termId, async id => {
  selected.value = undefined
  data.value = { sections: [], changes: [], periods: [] }
  if (!id) return
  loading.value = true
  try {
    const result = await academic.timetable(!!props.portal, id)
    if (termId.value === id) data.value = result
  } finally { if (termId.value === id) loading.value = false }
})
</script>
<template>
  <div class="page" v-loading="loading">
    <div class="page-card">
      <h3 v-if="portal" class="page-title">{{ t('academic.mine') }}</h3>
      <div v-if="!preview" class="toolbar">
        <TermSelect v-model="termId" :terms="terms" />
        <template v-if="!portal">
          <el-select v-for="key in filters" :key="key" filterable clearable :model-value="chosen(key)" style="width:175px"
            :placeholder="t('academic.' + labels[key])" @change="(id?: number) => query({ [key]: id })">
            <el-option v-for="[id, name] in options[key]" :key="id" :label="name" :value="id" />
          </el-select>
        </template>
      </div>
      <el-empty v-if="!cells.length && !loading" :description="t(term ? 'academic.noSlots' : 'academic.noTerm')" />
      <template v-if="term && cells.length">
        <p class="hint">{{ t('academic.zone', { zone }) }} · {{ t('academic.scheduleHint') }}</p>
        <div class="scroll"><div class="grid" :class="{ mobile }">
          <template v-if="!mobile">
            <b class="heading" style="grid-area:1/1">{{ t('academic.period') }}</b>
            <div v-for="p in data.periods" :key="p.no" class="axis" :style="{ gridArea: (p.no + 1) + ' / 1' }">
              <b>{{ p.no }}</b><small>{{ p.start }}–{{ p.end }}</small>
            </div>
          </template>
          <template v-for="d in days" :key="d">
            <b class="heading" :style="mobile ? {} : { gridArea: '1 / ' + (d + 1) }">{{ weekday(d) }}</b>
            <template v-for="p in data.periods" :key="p.no">
              <div v-if="!mobile || cells.some(c => c.slot.weekday === d && c.slot.period === p.no)" class="cell"
                :style="mobile ? {} : { gridArea: (p.no + 1) + ' / ' + (d + 1) }">
                <button v-for="c in cells.filter(c => c.slot.weekday === d && c.slot.period === p.no)" :key="c.slot.id" @click="selected = c.row">
                  <small v-if="mobile">{{ t('academic.periodNo', { n: p.no }) }} · {{ p.start }}–{{ p.end }}</small>
                  <strong>{{ c.row.course.name }}</strong>
                  {{ c.row.teacher?.name }} · {{ c.slot.roomName }}
                  <div v-if="c.flags.length"><el-icon v-for="flag in c.flags" :key="flag" :title="t('academic.marks.' + flag)"><component :is="icons[flag]" /></el-icon></div>
                </button>
              </div>
            </template>
          </template>
        </div></div>
      </template>
    </div>
    <div v-if="term" class="page-card">
      <h3 class="page-title">{{ t('academic.changes') }}</h3>
      <p v-if="!visibleChanges.length" class="hint">{{ t('academic.noChanges') }}</p>
      <article v-for="c in visibleChanges" :key="c.id">
        <div><el-tag v-for="flag in c.marks" :key="flag" :type="flag === 'CANCELLED' ? 'danger' : flag === 'MAKEUP' ? 'success' : 'warning'">
          <el-icon><component :is="icons[flag]" /></el-icon> {{ t('academic.marks.' + flag) }}
        </el-tag></div>
        <div><strong>{{ sections.find(s => s.id === c.sectionId)?.course.name }}</strong> · {{ c.teacher?.name }}
          <div>{{ local(c.startAt, zone) }}–{{ local(c.endAt, zone, 'HH:mm') }} · {{ c.roomName || '—' }}</div>
          <small v-if="original(c)">{{ t('academic.original') }} · {{ original(c) }}</small>
        </div>
      </article>
    </div>
    <SyllabusDetail v-if="selected" :row="selected" :periods="data.periods" @close="selected = undefined" />
  </div>
</template>
<style scoped>
.hint, small { color:var(--xh-text-2); font-size:13px }
.scroll { overflow:auto }
.grid { display:grid; grid-template-columns:96px repeat(7,minmax(100px,1fr)); gap:1px; background:var(--xh-border); border:1px solid var(--xh-border); border-radius:10px; overflow:hidden; min-width:804px }
.heading, .axis, .cell { background:var(--el-bg-color); padding:6px; text-align:center }
.heading, .axis { background:var(--el-fill-color-light); padding:12px 4px }
.axis small, button strong { display:block }
.cell { min-height:64px }
button { border:0; border-left:3px solid var(--xh-primary); border-radius:6px; background:var(--xh-kind-class-bg); color:var(--xh-kind-class); width:100%; padding:8px; text-align:left; cursor:pointer; overflow-wrap:anywhere; line-height:1.6 }
button:hover { box-shadow:inset 0 0 0 1px var(--xh-primary) }
button + button { margin-top:6px }
.mobile { display:block; min-width:0; background:transparent; border:0 }
.mobile .heading { display:block; text-align:left; padding:8px; border-radius:6px }
.mobile .cell { padding:6px 0 }
article { display:flex; gap:12px; align-items:baseline; flex-wrap:wrap; padding:12px 0; border-top:1px solid var(--xh-border); line-height:1.7; overflow-wrap:anywhere }
.el-tag { margin-right:6px }
.el-icon { vertical-align:middle }
</style>
