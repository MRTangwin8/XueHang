<script setup lang="ts">
/** 月末核对：工资和课次对不上的地方 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import DictTag from '@/components/DictTag.vue'
import SessionDrawer from '@/modules/schedule/components/SessionDrawer.vue'
import { wageApi, type WageCheckItem, type WageCheckType } from '@/modules/service/api'
import { useAuth } from '@/stores/auth'
import { useIsMobile, wageMoney } from '@/utils/format'
import { fmtDateTime, fmtTime } from '@/utils/time'

const props = defineProps<{ month: string; campusId?: number | null; userId?: number | null }>()
const emit = defineEmits<{ claim: [userId: number]; counted: [n: number] }>()
const { t } = useI18n(), auth = useAuth(), mobile = useIsMobile()
const TYPES: WageCheckType[] = ['failed', 'unsettled', 'claim', 'missing']
const type = ref<WageCheckType>('failed'), page = ref(1), pageSize = 20
const items = ref<WageCheckItem[]>([]), counts = ref<Record<WageCheckType, number>>(), failed = ref(false), loading = ref(false), busy = ref(false)
const drawer = ref(false), session = ref<number | null>(null)
const clear = computed(() => !!counts.value && TYPES.every(k => !counts.value![k]))
const canRecalc = computed(() => auth.can('wage.rules') && !auth.me?.readOnly && ['failed', 'unsettled'].includes(type.value))

let seq = 0
async function load(pick = false) {
  const id = ++seq
  loading.value = true
  failed.value = false
  try {
    const r = await wageApi.check({ month: props.month, campusId: props.campusId || undefined, userId: props.userId || undefined, type: type.value, page: page.value, pageSize })
    if (id !== seq) return
    counts.value = r.counts
    emit('counted', r.counts.failed + r.counts.unsettled + r.counts.claim)
    // 打开时直接停在第一类有内容的
    const first = TYPES.find(k => r.counts[k])
    if (pick && first && !r.counts[type.value]) { type.value = first; return void load() }
    if (!r.items.length && page.value > 1) { page.value = Math.max(1, Math.ceil(r.total / pageSize)); return void load() }
    items.value = r.items
  } catch {
    if (id === seq) { failed.value = true; items.value = [] }
  } finally {
    if (id === seq) loading.value = false
  }
}
watch(() => [props.month, props.campusId, props.userId], () => { page.value = 1; void load(true) }, { immediate: true })
function choose(k: WageCheckType) { type.value = k; page.value = 1; items.value = []; void load() }
async function recalc(ids: number[]) {
  if (busy.value) return
  busy.value = true
  try {
    const r = await wageApi.recalc([...new Set(ids)])
    if (r.failed) ElMessage.warning(t('wage.check.recalcFailed', { n: r.failed }))
    else if (r.skipped) ElMessage.warning(t('wage.check.recalcSkipped', { n: r.done, skipped: r.skipped }))
    else ElMessage.success(t('wage.check.recalcDone', { n: r.done }))
  } finally {
    busy.value = false
    await load()
  }
}
</script>

<template>
  <div v-loading="loading" class="check">
    <el-empty v-if="failed" :description="t('wage.loadFailed')"><el-button @click="load()">{{ t('service.text.retry') }}</el-button></el-empty>
    <el-empty v-else-if="clear" :description="t('wage.check.clear')" />
    <template v-else-if="counts">
      <div class="types" role="tablist">
        <button v-for="k in TYPES" :key="k" type="button" role="tab" :aria-selected="type === k" :class="{ on: type === k, alert: k !== 'missing' && counts[k] }" @click="choose(k)">
          <strong>{{ counts[k] }}</strong><span>{{ t('wage.check.types.' + k) }}</span>
        </button>
      </div>
      <div class="intro">
        <p class="muted">{{ t('wage.check.hints.' + type) }}</p>
        <el-button v-if="canRecalc && items.length > 1" :loading="busy" @click="recalc(items.map(i => i.session.id))">{{ t('wage.check.recalcPage') }}</el-button>
      </div>
      <el-empty v-if="!items.length && !loading" :description="t('wage.check.none')" :image-size="60" />
      <div v-for="i in items" :key="i.claim?.id ?? i.session.id" class="item">
        <div class="what">
          <strong>{{ i.claim?.user.name ?? i.session.teacher?.name ?? '—' }}</strong>
          <span>{{ i.session.title }}</span>
          <small>{{ fmtDateTime(i.session.startAt) }}–{{ fmtTime(i.session.endAt) }}</small>
          <small v-if="i.reason">{{ i.reason === 'cancelled' ? t('wage.check.cancelled') : t('wage.check.teacher', { name: i.session.teacher?.name ?? '—' }) }}</small>
          <small v-if="i.attempts">{{ i.nextAt ? t('wage.check.retryAt', { n: i.attempts, time: fmtDateTime(i.nextAt) }) : t('wage.check.gaveUp', { n: i.attempts }) }}</small>
        </div>
        <div v-if="i.claim" class="claim"><span>#{{ i.claim.id }} · {{ wageMoney(i.claim.total) }}</span><DictTag dict="wageStatuses" :value="i.claim.status" /></div>
        <div class="ops">
          <el-button v-if="canRecalc" :disabled="busy" type="primary" plain @click="recalc([i.session.id])">{{ t('wage.check.recalc') }}</el-button>
          <el-button v-if="i.claim" @click="emit('claim', i.claim.user.id)">{{ t('wage.check.openClaims') }}</el-button>
          <el-button v-if="auth.can('schedule.view')" @click="session = i.session.id; drawer = true">{{ t('wage.check.openSession') }}</el-button>
        </div>
      </div>
      <el-pagination v-if="counts[type] > pageSize" v-model:current-page="page" :page-size="pageSize" :total="counts[type]" :pager-count="5"
        :layout="mobile ? 'prev, pager, next' : 'total, prev, pager, next'" @current-change="load()" />
    </template>
    <SessionDrawer v-model="drawer" :session-id="session" @changed="load()" />
  </div>
</template>

<style scoped>
.check { min-height: 160px; }
.types { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.types button { font: inherit; text-align: left; background: none; color: inherit; border: 1px solid var(--xh-border); border-radius: 10px; padding: 10px 12px; cursor: pointer; display: flex; flex-direction: column; gap: 2px; overflow-wrap: anywhere; }
.types strong { font-size: 20px; font-variant-numeric: tabular-nums; }
.types .alert strong { color: var(--el-color-danger); }
.types .on { border-color: var(--xh-primary); background: var(--xh-primary-soft); }
.intro { display: flex; gap: 12px; align-items: center; justify-content: space-between; flex-wrap: wrap; margin: 12px 0; }
.intro p { margin: 0; flex: 1 1 260px; }
.item { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; padding: 12px 0; border-top: 1px solid var(--xh-border); overflow-wrap: anywhere; }
.what { flex: 1 1 260px; display: flex; flex-direction: column; min-width: 0; }
.what small { color: var(--xh-text-2); }
.claim { display: flex; gap: 8px; align-items: center; font-variant-numeric: tabular-nums; }
.ops { display: flex; flex-wrap: wrap; gap: 8px; }
.ops .el-button { margin: 0; }
@media (max-width: 767px) { .types { grid-template-columns: repeat(2, minmax(0, 1fr)); } .el-button { min-height: 44px; height: auto; white-space: normal; } }
</style>
