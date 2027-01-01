<script setup lang="ts">
/** 按课次申报：先看清每节课多少钱、交通费算在哪天，再提交 */
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { wageApi, type ClaimLine } from '@/modules/service/api'
import { requestId } from '@/modules/orders/charges'
import { useDialogWidth, wageMoney } from '@/utils/format'
import { fmtMonthDay, toApi } from '@/utils/time'

const props = defineProps<{ month: string }>()
const show = defineModel<boolean>({ default: false })
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n(), width = useDialogWidth('680px')

const lines = ref<ClaimLine[]>([]), rate = ref<number | null>(null), off = ref(new Set<number>())
const form = reactive({ fee: 0, fromStation: '', toStation: '' })
const loading = ref(false), saving = ref(false), failed = ref(false), changed = ref(false)
let submission = '', seq = 0

const picked = computed(() => lines.value.filter(l => !off.value.has(l.id)))
/** 当天第一节选中的课计交通费；当天已在别的申报里计过的不再计 */
const feeOn = computed(() => {
  const days = new Set<string>(), ids = new Set<number>()
  for (const l of picked.value) if (!l.dayPaid && !days.has(l.day)) { days.add(l.day); ids.add(l.id) }
  return ids
})
const days = computed(() => {
  const map = new Map<string, ClaimLine[]>()
  for (const l of lines.value) map.set(l.day, [...map.get(l.day) ?? [], l])
  return [...map].map(([day, rows]) => ({ day, rows }))
})
const wages = computed(() => picked.value.reduce((sum, l) => sum + l.amount, 0))
const fees = computed(() => feeOn.value.size * (form.fee || 0))

async function load(keep = false) {
  const id = ++seq
  loading.value = true
  failed.value = false
  try {
    const r = await wageApi.claimPreview(props.month)
    if (id !== seq) return
    const known = new Set(lines.value.map(l => l.id))
    // 刷新后新出现的课次先不勾，由老师自己决定
    off.value = new Set(keep ? r.items.filter(l => off.value.has(l.id) || !known.has(l.id)).map(l => l.id) : [])
    lines.value = r.items
    rate.value = r.hourlyRate
    if (!keep) form.fee = r.transportFee
  } catch {
    if (id === seq) failed.value = true
  } finally {
    if (id === seq) loading.value = false
  }
}
watch(show, visible => {
  if (!visible) return void seq++
  lines.value = []
  changed.value = false
  Object.assign(form, { fee: 0, fromStation: '', toStation: '' })
  submission = requestId()
  void load()
})
// 改过内容就是另一次提交
watch([off, form], () => { submission = requestId() }, { deep: true })

function toggle(rows: ClaimLine[], on: boolean) {
  const next = new Set(off.value)
  for (const l of rows) on ? next.delete(l.id) : next.add(l.id)
  off.value = next
}
async function save() {
  if (saving.value || !picked.value.length) return
  saving.value = true
  changed.value = false
  try {
    const { created } = await wageApi.fromSessions({
      month: props.month, items: picked.value.map(l => ({ id: l.id, version: l.version })), total: wages.value + fees.value, requestId: submission,
      transportFee: form.fee || 0, fromStation: form.fromStation || undefined, toStation: form.toStation || undefined,
    })
    ElMessage.success(t('wage.created', { month: props.month, n: created }))
    show.value = false
    emit('saved')
  } catch (err: any) {
    if (err.response?.status !== 409) throw err
    await load(true)
    changed.value = true
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog v-model="show" :width="width" :title="t('wage.claim.title', { month })" :close-on-click-modal="false">
    <div v-if="loading && !lines.length" v-loading="true" style="min-height: 120px" />
    <el-empty v-else-if="failed" :description="t('wage.loadFailed')"><el-button @click="load()">{{ t('service.text.retry') }}</el-button></el-empty>
    <el-empty v-else-if="!lines.length" :description="t('wage.noSessions')" />
    <div v-else v-loading="loading">
      <el-alert v-if="changed" type="warning" show-icon :closable="false" :title="t('wage.claim.changed')" class="tip" />
      <el-alert v-if="rate == null" type="warning" show-icon :closable="false" :title="t('wage.claim.noRate')" class="tip" />
      <div class="list">
      <section v-for="d in days" :key="d.day">
        <el-checkbox v-if="d.rows.length > 1" class="day" :model-value="d.rows.every(l => !off.has(l.id))" :indeterminate="d.rows.some(l => off.has(l.id)) && d.rows.some(l => !off.has(l.id))"
          @change="on => toggle(d.rows, !!on)"><strong>{{ fmtMonthDay(toApi(d.day)) }}</strong></el-checkbox>
        <label v-for="l in d.rows" :key="l.id" class="lesson" :class="{ sub: d.rows.length > 1 }">
          <el-checkbox :model-value="!off.has(l.id)" :aria-label="l.title" @change="on => toggle([l], !!on)" />
          <span class="what">
            <span>{{ l.title }}</span>
            <small><template v-if="d.rows.length === 1">{{ fmtMonthDay(toApi(d.day)) + ' ' }}</template>{{ l.time }} · {{ t('wage.claim.minutes', { n: l.minutes }) }}<template v-if="l.status !== 'CONFIRMED'"> · {{ t('wage.claim.unconfirmed') }}</template></small>
          </span>
          <span class="money">
            <span>{{ rate == null ? '—' : wageMoney(l.amount) }}</span>
            <small v-if="feeOn.has(l.id) && form.fee">{{ t('wage.claim.plusFee', { n: wageMoney(form.fee) }) }}</small>
          </span>
        </label>
        <small v-if="d.rows[0]!.dayPaid" class="paid">{{ t('wage.claim.feePaid') }}</small>
      </section>
      </div>
      <div class="extra">
        <label>{{ t('wage.claim.dayFee') }}<el-input-number v-model="form.fee" :min="0" :precision="0" :controls="false" /></label>
        <label>{{ t('service.text.departureStation') }}<el-input v-model="form.fromStation" maxlength="100" /></label>
        <label>{{ t('service.text.arrivalStation') }}<el-input v-model="form.toStation" maxlength="100" /></label>
      </div>
      <p v-if="rate != null" class="sum">{{ t('wage.claim.sum', { wage: wageMoney(wages), fee: wageMoney(fees) }) }}</p>
    </div>
    <template #footer>
      <el-button @click="show = false">{{ t('common.cancel') }}</el-button>
      <el-button v-if="lines.length" type="primary" :loading="saving" :disabled="loading || failed || rate == null || !picked.length" @click="save">
        {{ t('wage.claim.submit', { n: picked.length, total: wageMoney(rate == null ? 0 : wages + fees) }) }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.tip { margin-bottom: 12px; }
.list { max-height: 46vh; overflow-y: auto; padding-right: 8px; }
section { border-top: 1px solid var(--xh-border); padding: 4px 0; }
section:first-of-type { border-top: 0; }
.lesson { display: flex; align-items: center; gap: 10px; padding: 6px 0; cursor: pointer; min-height: 44px; }
.sub { padding-left: 24px; }
.what { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.what, .money { display: flex; flex-direction: column; line-height: 1.5; }
.money { align-items: flex-end; font-variant-numeric: tabular-nums; flex-shrink: 0; max-width: 45%; text-align: right; }
small { color: var(--xh-text-2); }
.paid { display: block; padding-left: 24px; }
.extra { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; align-items: end; border-top: 1px solid var(--xh-border); padding-top: 12px; }
.extra label { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.extra .el-input-number { width: 100%; }
.sum { text-align: right; margin: 12px 0 0; font-variant-numeric: tabular-nums; }
@media (max-width: 767px) { .extra { grid-template-columns: minmax(0, 1fr); } :deep(.el-dialog__footer) .el-button { white-space: normal; height: auto; min-height: 44px; } }
</style>
