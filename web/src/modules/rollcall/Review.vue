<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import CampusSelect from '@/components/CampusSelect.vue'
import UserSelect from '@/components/UserSelect.vue'
import RollCallDialog from '@/modules/service/components/RollCallDialog.vue'

import SessionDrawer from '@/modules/schedule/components/SessionDrawer.vue'

type Lesson = { id: number; key: string; name: string; campus: string; teacher: { id: number; name: string; staffNo: string } | null; time: string; confirmed: boolean; missing: number; missingNames: string[]; recorded: number; last: string | null; remindedAt: string | null; cooldownMs: number; canView: boolean; canRollCall: boolean }
type Group = { sessions: Lesson[] }
const drawer = ref(false), detail = ref<number | null>(null), expanded = ref(new Set<number>())
const elapsed = ref(0)
let loadedAt = 0
const timer = setInterval(() => { elapsed.value = Date.now() - loadedAt }, 1000)
onUnmounted(() => clearInterval(timer))
const { t, locale } = useI18n(), auth = useAuth(), route = useRoute(), router = useRouter()
const separator = computed(() => ['zh-CN', 'ja'].includes(locale.value) ? '、' : ', ')
const all = computed(() => auth.can('schedule.edit'))
const month = ref(String(route.query.month ?? '')), teacherId = ref(Number(route.query.teacherId) || undefined), campusId = ref(Number(route.query.campusId) || undefined)
const groups = ref<Group[]>([]), loading = ref(false), sending = ref(false), session = ref<number | null>(null)
const filters = () => ({ month: month.value || undefined, teacherId: all.value ? teacherId.value || undefined : undefined, campusId: campusId.value || undefined })
let seq = 0
async function load() {
  const id = ++seq
  loading.value = true
  try {
    const result = await api.get<Group[]>('/rollcall/review', filters())
    if (id === seq) { loadedAt = Date.now(); elapsed.value = 0; groups.value = result }
  } finally { if (id === seq) loading.value = false }
}
watch([month, campusId, teacherId], () => {
  void router.replace({ query: filters() })
  expanded.value.clear()
  groups.value = []
  void load()
}, { immediate: true })
const teachers = computed(() => {
  const byTeacher = new Map<number, Lesson[]>()
  for (const g of groups.value) for (const r of g.sessions) {
    const id = r.teacher?.id ?? 0
    if (!byTeacher.has(id)) byTeacher.set(id, [])
    byTeacher.get(id)!.push(r)
  }
  return [...byTeacher].map(([id, rows]) => {
    const missing = rows.filter(r => r.missing)
    const latest = rows.reduce((a, b) => (a.remindedAt ?? '') > (b.remindedAt ?? '') ? a : b)
    return { id, teacher: rows[0]!.teacher, count: rows.length, last: latest.last, missing,
      rows: expanded.value.has(id) ? rows : rows.slice(0, 5) }
  })
})
async function remind(id: number) {
  if (sending.value) return
  sending.value = true
  try {
    const { count } = await api.post<{ count: number }>('/rollcall/remind', { ...filters(), teacherId: id })
    ElMessage.info(t('rollcall.sent', { n: count }))
    await load()
  } finally { sending.value = false }
}
</script>
<template>
  <div class="page">
    <el-tabs model-value="review" @tab-change="key => router.push({ path: '/service/attendance', query: { tab: String(key) } })">
      <el-tab-pane name="roll" :label="t('service.text.takeAttendance')" />
      <el-tab-pane name="stats" :label="t('service.text.attendanceStatistics2')" />
      <el-tab-pane name="review" :label="t('rollcall.title')" />
    </el-tabs>
    <div v-loading="loading" class="page-card">
      <div class="toolbar">
        <el-date-picker v-model="month" type="month" value-format="YYYY-MM" :placeholder="t('rollcall.range')" style="width:220px" />
        <CampusSelect v-model="campusId" style="width:180px" />
        <UserSelect v-if="all" v-model="teacherId" :placeholder="t('service.text.allTeachers')" style="width:180px" />
      </div>
      <p v-if="!loading && !teachers.some(g => g.missing.length)" class="done">{{ t('rollcall.done') }}</p>
      <section v-for="g in teachers" :key="g.id">
        <header class="line">
          <strong>{{ g.teacher ? g.teacher.name + ' (' + g.teacher.staffNo + ')' : t('rollcall.unassigned') }}</strong>
          <span>{{ t('rollcall.lessons', { n: g.missing.length }) }}</span>
          <small>{{ t('rollcall.last', { time: g.last ?? '—' }) }}</small>
          <el-button v-if="all && !auth.me?.readOnly && g.id && g.missing.length" plain type="primary"
            :disabled="sending || !g.missing.some(r => r.cooldownMs <= elapsed)" @click="remind(g.id)">{{ t('rollcall.remind') }}</el-button>
        </header>
        <template v-for="(r, i) in g.rows" :key="r.id">
          <strong v-if="r.key !== g.rows[i-1]?.key">{{ r.name }} · {{ r.campus }}</strong>
          <div class="line lesson">
            <span>{{ r.time }}</span>
            <span v-if="r.missing" class="names">{{ t(r.recorded ? 'rollcall.partial' : 'rollcall.none', { n: r.missing }) }}: {{ r.missingNames.slice(0, 8).join(separator) }}{{ r.missingNames.length > 8 ? ' …' : '' }}</span>
            <el-tag v-if="!r.confirmed" type="warning">{{ t('rollcall.unconfirmed') }}</el-tag>
            <el-button v-if="r.missing && r.canRollCall" type="primary" plain @click="session = r.id">{{ t('service.text.takeAttendance') }}</el-button>
            <el-button v-else-if="!r.missing && r.canView" plain @click="detail = r.id; drawer = true">{{ t('rollcall.view') }}</el-button>
          </div>
        </template>
        <el-button v-if="g.count > 5" link type="primary" @click="expanded.has(g.id) ? expanded.delete(g.id) : expanded.add(g.id)">
          {{ expanded.has(g.id) ? t('schedule.collapse') : t('rollcall.more', { n: g.count - 5 }) }}
        </el-button>
      </section>
    </div>
    <SessionDrawer v-model="drawer" :session-id="detail" @changed="load" />
    <RollCallDialog :session-id="session" missing-first @close="session = null" @saved="load" />
  </div>
</template>
<style scoped>
.line { display:flex; flex-wrap:wrap; gap:10px; align-items:center; margin:8px 0; overflow-wrap:anywhere }
.line .el-button { margin:0; white-space:normal; height:auto; max-width:100%; overflow-wrap:anywhere }
section { border-top:1px solid var(--xh-border); padding:12px 0; overflow-wrap:anywhere }
header small, .done { color:var(--xh-text-2) }
.line .el-button { margin-left:auto }
.names { flex:1 1 200px; color:var(--el-color-danger) }
.lesson { padding:10px; background:var(--el-fill-color-light); border-radius:8px }
.toolbar { gap:12px }
@media (max-width:767px) { .toolbar { flex-direction:column; align-items:stretch } .toolbar > :deep(*) { max-width:100% } }
</style>
