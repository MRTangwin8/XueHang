<script setup lang="ts">
import OrderForm from './OrderForm.vue'
import IssueDialog from '../../billing/IssueDialog.vue'
import { useBilling } from '../../billing/useBilling'
import { useI18n } from 'vue-i18n'
/** 订单详情抽屉：明细 / 缴费记录 / 登记到账 / 退费 / 调整 / 作废。<OrderDrawer v-model="show" :order-id="id" @changed="reload" /> */
import { computed, h, reactive, ref, watch } from 'vue'
import { api } from '@/api/http'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import DictTag from '@/components/DictTag.vue'
import DictSelect from '@/components/DictSelect.vue'
import FileUpload from '@/components/FileUpload.vue'
import { useDict } from '@/stores/dict'
import { financeMoney as money } from '../financeMoney'
import { hours, useIsMobile, useDialogWidth } from '@/utils/format'
import { fmtDate, fmtDateTime, today, toApi } from '@/utils/time'
import { ordersApi, type OrderDetail } from '../api'
import { originalSubmission, outstanding, paymentDefault, requestId, submission } from '../charges'

const { t } = useI18n()

const props = defineProps<{ orderId: number | null; payDue?: string; invoiceId?: number }>()
const emit = defineEmits<{ changed: [] }>()
const visible = defineModel<boolean>({ default: false })
const router = useRouter()
const dict = useDict()
const isMobile = useIsMobile()
const dlgWidth = useDialogWidth('480px')
const o = ref<OrderDetail | null>(null)
const { dialog, docs, docsReady, canIssue, canInvoice, stale, unpaid, existing, receipt, print } = useBilling(o, visible)
const loading = ref(false)

let revision = 0
const failed = ref(false)
async function load() {
  const id = ++revision
  failed.value = false
  if (!props.orderId) return
  loading.value = true
  try {
    const order = await ordersApi.get(props.orderId)
    if (id !== revision || props.orderId !== order.id || !visible.value) return
    o.value = order
    return order
  } catch {
    if (id === revision) { failed.value = true; o.value = null }
  } finally {
    if (id === revision) loading.value = false
  }
}
const legacy = computed(()=>o.value?.vipPackages.filter(v=>!o.value?.items.some(i=>i.vipPackage?.id===v.id)) ?? [])
const cur = computed(() => o.value?.currency ?? 'JPY')
const balance = computed(() => (o.value ? outstanding(o.value) : 0))
const refundable = computed(() => (o.value ? o.value.paidAmount - o.value.refundedAmount : 0))
function changed() {
  load()
  emit('changed')
}

// ---------- 登记到账 ----------
const payDlg = ref(false)
const original = ref<ReturnType<typeof originalSubmission>>()
const previousPay = computed(() => o.value?.payments.find(p => p.id === original.value?.id))
const previousRefund = computed(() => o.value?.refunds.find(r => r.id === original.value?.id))
let payRequest: string
const pay = reactive({ amount: null as number | null, method: '', kind: '', paidAt:
  today() as string | null, note: '', receiptUrl: null as string | null })
const invoice = ref<any>()
const partDue = ref<string>()
const earlierUnpaid = computed(() => {
  const due = partDue.value
  return due && o.value?.installments.some(r => r.dueDate < due && unpaid(r.dueDate) > 0)
})
function startPay(due?: string, doc?: any) {
  if (due && (stale.value || !unpaid(due))) return ElMessage.warning(t('orders.ux.checkPlan'))
  openPay(due ? unpaid(due) : balance.value, doc, due)
}
async function refreshPay(due?: string) {
  const order = await load()
  if (order?.access.canPay) startPay(due)
}
function openPay(amount: number, doc?: any, due?: string) {
  original.value = undefined
  payRequest = requestId()
  invoice.value = doc
  partDue.value = due
  Object.assign(pay, { amount: amount > 0 ? amount : null, method: paymentDefault(dict.options('paymentMethods'), '\u94f6\u884c\u8f6c\u8d26'),
    kind: paymentDefault(dict.options('paymentKinds'), o.value?.payments.length ? '\u62a5\u540d\u7f34\u8d39\u8865\u6b3e' : '\u62a5\u540d\u7f34\u8d39'),
    paidAt: today(), note: '', receiptUrl: null })
  payDlg.value = true
}
async function submitPay(withReceipt = false) {
  if (!o.value) return
  if (!pay.amount || pay.amount <= 0) return ElMessage.warning(t('orders.messages.enterAPaymentAmount'))
  const over = refundable.value + pay.amount - o.value.payableAmount
  const orderId = o.value.id
  const payload = submission({ ...pay, requestId: payRequest, updatedAt: o.value.updatedAt, allowOver: over > 0, paidAt: pay.paidAt ? toApi(pay.paidAt, '12:00') : null, note: pay.note || null })
  if (over > 0) await ElMessageBox.confirm(t('orders.f.overPay', { over: money(over, cur.value) }), t('orders.messages.recordPayment'), { type: 'warning' })
  const { payment } = await ordersApi.pay(orderId, payload)
  ElMessage.success(t('orders.messages.paymentRecorded'))
  payDlg.value = false
  changed()
  if (withReceipt) {
    if (!dialog.value || !visible.value) return ElMessage.warning(t('orders.ux.unissued'))
    await dialog.value.open(orderId, undefined, payment.id, undefined, true)
  }
}

// ---------- 退费 ----------
const refundDlg = ref(false)
let refundRequest: string
const rf = reactive({ amount: null as number | null, method: null as string | null, refundedAt: today() as string | null, reason: '', finishVipIds: [] as number[] })
const activeVip = computed(() => (o.value?.vipPackages ?? []).filter(v => v.status === 'ACTIVE'))
function packLabel(v: OrderDetail['vipPackages'][number]) {
  return [v.name + ' #' + v.id, v.subject, t('orders.f.vipBalance', {
    left: hours(v.totalHours - v.usedHours - v.pendingHours), pending: hours(v.pendingHours),
  })].filter(Boolean).join(' · ')
}
async function openRefund() {
  const order = await load()
  if (!order?.access.canRefund) return
  original.value = undefined
  refundRequest = requestId()
  Object.assign(rf, { amount: null, method: paymentDefault(dict.options('paymentMethods'), '\u94f6\u884c\u8f6c\u8d26') || null, refundedAt: today(), reason: '', finishVipIds: [] })
  refundDlg.value = true
}
async function submitRefund() {
  if (!o.value) return
  if (!rf.amount || rf.amount <= 0) return ElMessage.warning(t('orders.messages.enterARefundAmount'))
  if (rf.amount > refundable.value) return ElMessage.warning(t('orders.messages.maximumRefund', { p1: money(refundable.value, cur.value) }))
  const message = t('orders.ux.refundConfirm', { name: o.value.student.name, amount: money(rf.amount, cur.value),
    total: money(o.value.refundedAmount + rf.amount, cur.value), net: money(refundable.value - rf.amount, cur.value) })
  const selected = activeVip.value.filter(v => rf.finishVipIds.includes(v.id))
  const order = o.value
  const payload = submission({ ...rf, requestId: refundRequest, finishVipIds: selected.map(v => v.id), updatedAt: order.updatedAt, packVersion: order.packVersion,
    refundedAt: rf.refundedAt ? toApi(rf.refundedAt, '12:00') : null, reason: rf.reason || null })
  const detail = activeVip.value.length ? h('div', [message, h('p', t(selected.length ? 'orders.f.closePacks' : 'orders.f.keepPacks')),
    ...selected.map(v => h('div', packLabel(v)))]) : message
  await ElMessageBox.confirm(detail, t('orders.messages.confirmRefund'), { type: 'warning' })
  await ordersApi.refund(order.id, payload)
  ElMessage.success(t('orders.messages.refundRecorded'))
  refundDlg.value = false
  changed()
}

// ---------- 调整（优惠 / 有效期 / 备注） ----------
const editingItems = ref(false)
const editor = ref<InstanceType<typeof OrderForm>>()
const busy = ref(false)
async function run(fn:()=>Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  try { await fn() } catch (err:any) {
    const previous = originalSubmission(err)
    if (previous && (payDlg.value || refundDlg.value)) {
      original.value = previous
      if (payDlg.value) payRequest = requestId()
      else refundRequest = requestId()
      await load()
      emit('changed')
      return
    }
    if (err.response?.status===409 && !editDlg.value && !payDlg.value && !refundDlg.value) changed()
  } finally { busy.value=false }
}
const editDlg = ref(false)
const ed = reactive({ discountAmount: 0, discountReason: null as string | null, expireAt: null as string | null, note: '' })
function openEdit(items=false) {
  editingItems.value=items
  if (!o.value) return
  Object.assign(ed, { discountAmount: o.value.discountAmount, discountReason: o.value.discountReason, expireAt: o.value.expireAt ?
    fmtDate(o.value.expireAt) : null, note: o.value.note ?? '' })
  editDlg.value = true
}
async function submitEdit() {
  if (!o.value) return
  const updatedAt = o.value.updatedAt
  if (editingItems.value) {
    if (!editor.value || !await editor.value.validate()) return
    const { currency, ...changes } = editor.value.charges()
    await ordersApi.update(o.value.id,{ ...changes, updatedAt })
  } else {
    const discountChanged = ed.discountAmount !== o.value.discountAmount || ed.discountReason !== o.value.discountReason
    if (discountChanged && ed.discountAmount && !ed.discountReason) return ElMessage.warning(t('orders.messages.selectADiscountReason'))
    await ordersApi.update(o.value.id,{ note: ed.note, updatedAt, expireAt: ed.expireAt ? toApi(ed.expireAt) : null,
      ...(discountChanged && { discountAmount: ed.discountAmount || 0, discountReason: ed.discountAmount ? ed.discountReason : null }) })
  }
  ElMessage.success(t('common.saved'))
  editDlg.value = false
  changed()
}

async function cancelOrder() {
  if (!o.value) return
  await ElMessageBox.confirm(t('orders.messages.voidedOrdersCannotBeRestoredVipHour'), t('orders.messages.voidOrder'), { type: 'warning' })
  await ordersApi.cancel(o.value.id)
  ElMessage.success(t('orders.messages.orderVoided'))
  changed()
}

async function deletePayment(pid: number) {
  await ElMessageBox.confirm(t('orders.messages.deleteThisPaymentRecordOnlyRecordsEntered'), t('orders.messages.deletePayment'), { type: 'warning' })
  await ordersApi.deletePayment(pid)
  ElMessage.success(t('common.deleted'))
  changed()
}
watch(
  () => [visible.value, props.orderId],
  async () => {
    ++revision
    payDlg.value = refundDlg.value = editDlg.value = false
    if (!visible.value) return
    o.value = null
    const order = await load()
    if (!order?.access.canPay) return
    if (props.invoiceId) {
      const id = revision
      loading.value = true
      let doc
      try { [doc] = await api.get<any[]>('/billing/documents', { ids: props.invoiceId }) }
      catch { if (id === revision) failed.value = true; return }
      finally { if (id === revision) loading.value = false }
      if (id !== revision || !visible.value || doc?.orderId !== order.id) return
      if (!['OPEN','OVERDUE'].includes(doc.state) || doc.student.deletedAt) {
        ElMessage.info(t('billing.state.'+doc.state))
        return emit('changed')
      }
      const source = doc.snapshot?.source
      if (source === 'installment' && doc.dueOn) startPay(doc.dueOn, doc)
      else if (balance.value > 0) openPay(source === 'balance' ? balance.value : 0, doc)
    } else if (props.payDue) startPay(props.payDue)
  },
  { immediate: true, flush: 'post' },
)

</script>

<template>
  <el-drawer v-model="visible" :size="isMobile ? '100%' : '720px'" :header-class="$style.orderHeader" destroy-on-close append-to-body>
    <template #header>
      <div class="dr-head">
        <span>{{ t('orders.messages.order', { p1: o?.orderNo }) }}</span>
        <DictTag v-if="o" dict="orderStatuses" :value="o.status" />
      </div>
    </template>
    <div v-loading="loading" class="dr-body">
      <el-alert v-if="failed" type="error" :closable="false" :title="t('orders.ux.failed')" />
      <template v-if="o">
        <div class="actions">
          <el-button v-if="canInvoice" @click="dialog?.open(o.id)">{{ t('billing.issue') }}</el-button>
          <el-button v-if="o.access.canPay" type="primary" icon="Wallet" @click="refreshPay()">{{ t('orders.messages.recordPayment') }}</el-button>
          <el-button v-if="o.access.canRefund" icon="RefreshLeft" @click="openRefund">{{ t('orders.messages.refund') }}</el-button>
          <el-button v-if="o.access.canEditItems" icon="Edit" @click="openEdit(true)">{{ t('orders.f.edit') }}</el-button>
          <el-button v-if="o.access.canEdit && (!o.access.canEditItems || !o.items.length)" icon="Edit" @click="openEdit()">{{ t('orders.messages.adjustDiscountNotes') }}</el-button>
          <el-button v-if="o.access.canCancel" type="danger" plain icon="CircleClose" :loading="busy" @click="run(cancelOrder)">{{ t('orders.messages.void') }}</el-button>
        </div>
        <div v-if="docs.length" class="actions"><el-button v-for="d in docs" :key="d.id" :disabled="d.state==='OUTDATED'" link type="primary" @click="print(d.id)">{{ d.serial }} · {{ t('billing.state.'+d.state) }}</el-button></div>
        <div class="money-grid">
          <div><span>{{ t('orders.messages.amountDue') }}</span><b>{{ money(o.payableAmount, cur) }}</b></div>
          <div><span>{{ t('orders.messages.paid') }}</span><b class="text-success">{{ money(o.paidAmount, cur) }}</b></div>
          <div><span>{{ t('orders.messages.outstanding') }}</span><b :class="{ 'text-danger': balance > 0 }">{{ money(Math.max(balance, 0), cur) }}</b></div>
          <div v-if="o.refundedAmount"><span>{{ t('orders.messages.refunded') }}</span><b>{{ money(o.refundedAmount, cur) }}</b></div>
          <div><span>{{ t('orders.f.netPaid') }}</span><b>{{ money(refundable, cur) }}</b></div>
        </div>
        <el-descriptions :column="isMobile ? 1 : 2" border size="small" class="desc">
          <el-descriptions-item :label="t('orders.messages.student')">
            <el-button link type="primary" @click="router.push(`/students/${o.student.id}`)">{{ o.student.name }}（{{ o.student.studentNo }}）</el-button>
          </el-descriptions-item>
          <el-descriptions-item :label="t('common.campus')">{{ o.campus?.name }}</el-descriptions-item>
          <el-descriptions-item v-if="o.package" :label="t('orders.messages.tuitionPackage')">{{ o.package.name }}</el-descriptions-item>
          <el-descriptions-item :label="t('orders.messages.classAssignment')">{{ dict.label('classModes', o.classMode) }}</el-descriptions-item>
          <el-descriptions-item v-if="o.classMode !== 'CLASS'" :label="t('orders.messages.vipHours')">{{ hours(o.vipHours) }}</el-descriptions-item>
          <el-descriptions-item v-if="o.classMode !== 'CLASS' && o.vipContent" :label="t('orders.messages.vipContent')">{{ o.vipContent }}</el-descriptions-item>
          <el-descriptions-item :label="t('orders.messages.listPriceTotal')">{{ money(o.listAmount, cur) }}</el-descriptions-item>
          <el-descriptions-item :label="t('orders.messages.discount')">
            {{ o.discountAmount ? `${money(o.discountAmount, cur)}（${o.discountReason ?? ''}）` : '—' }}
          </el-descriptions-item>
          <el-descriptions-item :label="t('orders.messages.contractDate')">{{ fmtDate(o.signedAt) }}</el-descriptions-item>
          <el-descriptions-item :label="t('orders.messages.validUntil')">{{ fmtDate(o.expireAt) || '—' }}</el-descriptions-item>
          <el-descriptions-item :label="t('orders.messages.sales')">{{ o.sales?.name ?? '—' }}</el-descriptions-item>
          <el-descriptions-item :label="t('orders.messages.currency')">{{ dict.label('currencies', o.currency) }}</el-descriptions-item>
          <el-descriptions-item v-if="o.note" :label="t('common.remark')" :span="2">{{ o.note }}</el-descriptions-item>
        </el-descriptions>
        <h3 class="page-title sec">{{ t('orders.messages.orderItems') }}</h3>
        <div v-for="i in o.items" :key="i.id" class="detail-line">
          <div><b>{{ i.name }}</b> · {{ money(i.price,cur) }} × {{ i.hours ?? i.quantity }} {{ i.kind==='VIP'?t('orders.f.hours'):'' }}
            <div v-if="i.kind==='VIP'" class="muted">{{ [i.subject,i.teachers?.map(u=>u.name).join('、'),fmtDate(i.expireAt||o.expireAt)].filter(Boolean).join(' · ') }}</div>
            <div v-if="i.vipPackage" class="muted">{{ i.vipPackage.deletedAt?t('orders.f.removed'):t('orders.f.progress',{n:i.vipPackage.totalHours})+' · '+t('orders.f.used',i.vipPackage) }}
              <DictTag v-if="i.vipPackage.status==='FINISHED' && !i.vipPackage.deletedAt" dict="vipStatuses" value="FINISHED" />
            </div>
          </div><b>{{ money(i.amount,cur) }}</b>
        </div>
        <h3 v-if="o.installments.length" class="page-title sec">{{ t('orders.f.schedule') }}</h3>
        <div v-if="canInvoice && stale" class="text-danger">{{ t('billing.stale') }}</div>
        <div v-for="r in o.installments" :key="r.dueDate" class="detail-line">{{ r.dueDate }}<b>{{ money(r.amount,cur) }}</b>
          <el-button v-if="o.access.canPay && !stale && unpaid(r.dueDate)" link type="primary" @click="refreshPay(r.dueDate)">{{ t('orders.f.payPart') }}</el-button>
          <el-button v-if="canInvoice && !stale && unpaid(r.dueDate)" link type="primary" @click="dialog?.open(o.id,r.dueDate)">{{ t('billing.issue') }}</el-button>
        </div>
        <template v-if="legacy.length">
          <h3 class="page-title sec">{{ t('orders.messages.vipHourPackages') }}</h3>
          <div v-if="isMobile">
            <div v-for="v in legacy" :key="v.id" class="payment-card">
              <b>{{ v.name }}</b><div v-if="v.subject">{{ v.subject }}</div>
              <div>{{ t('orders.messages.totalUsedPending') }} {{ hours(v.totalHours) }} / {{ hours(v.usedHours) }} / {{ hours(v.pendingHours) }}</div>
            </div>
          </div>
          <el-table v-else :data="legacy" size="small">
            <el-table-column prop="name" :label="t('orders.messages.name')" min-width="160" />
            <el-table-column prop="subject" :label="t('orders.messages.content')" min-width="120" />
            <el-table-column :label="t('orders.messages.totalUsedPending')" width="150">
              <template #default="{ row }: any">
                {{ hours(row.totalHours) }}
                /
                {{ hours(row.usedHours) }}
                /
                {{ hours(row.pendingHours) }}
              </template>
            </el-table-column>
          </el-table>
        </template>
        <h3 class="page-title sec">{{ t('orders.messages.paymentHistory') }}</h3>
        <div v-if="isMobile">
          <p v-if="!o.payments.length" class="muted">{{ t('orders.messages.noPayments') }}</p>
          <div v-for="p in o.payments" :key="p.id" class="payment-card">
            <b>{{ money(p.amount,p.currency) }}</b> · {{ fmtDate(p.paidAt) }}
            <div>{{ dict.label('paymentKinds',p.kind) }} · {{ dict.label('paymentMethods',p.method) }} · {{ p.payee?.name }}</div>
            <el-button v-if="docsReady && (canIssue || existing(p.id))" link type="primary" @click="receipt(p.id)">{{ t(existing(p.id) ? 'orders.ux.printReceipt' : 'orders.ux.issueReceipt') }}</el-button>
            <el-link v-if="p.receiptUrl" :href="p.receiptUrl" target="_blank">{{ t('orders.ux.proof') }}</el-link>
            <el-button v-if="p.deletable" link type="danger" :loading="busy" @click="run(()=>deletePayment(p.id))">{{ t('common.delete') }}</el-button>
          </div>
        </div>
        <el-table v-else :data="o.payments" size="small" :empty-text="t('orders.messages.noPayments')">
          <el-table-column :label="t('orders.messages.date')" width="100"><template #default="{ row }: any">{{ fmtDate(row.paidAt) }}</template></el-table-column>
          <el-table-column :label="t('orders.messages.category')" min-width="110">
            <template #default="{ row }: any">{{ dict.label('paymentKinds', row.kind) }}</template>
          </el-table-column>
          <el-table-column :label="t('orders.messages.method')" width="90">
            <template #default="{ row }: any">{{ dict.label('paymentMethods', row.method) }}</template>
          </el-table-column>
          <el-table-column :label="t('orders.messages.amount')" width="134" align="right">
            <template #default="{ row }: any">
              {{ money(row.amount, row.currency) }}
            </template>
          </el-table-column>
          <el-table-column :label="t('orders.messages.handledBy')" width="80"><template #default="{ row }: any">{{ row.payee?.name }}</template></el-table-column>
          <el-table-column label="" width="130">
            <template #default="{ row }: any">
              <el-button v-if="docsReady && (canIssue || existing(row.id))" link type="primary" @click="receipt(row.id)">{{ t(existing(row.id) ? 'orders.ux.printReceipt' : 'orders.ux.issueReceipt') }}</el-button>
              <el-link v-if="row.receiptUrl" :href="row.receiptUrl" target="_blank" type="primary" :underline="false">
                {{ t('orders.ux.proof') }}
              </el-link>
              <el-button v-if="row.deletable" link type="danger" size="small" :loading="busy" @click="run(()=>deletePayment(row.id))">{{ t('common.delete') }}</el-button>
            </template>
          </el-table-column>
        </el-table>
        <template v-if="o.refunds.length">
          <h3 class="page-title sec">{{ t('orders.messages.refundHistory') }}</h3>
          <div v-if="isMobile">
            <div v-for="r in o.refunds" :key="r.id" class="payment-card">
              <b>{{ money(r.amount, r.currency) }}</b> · {{ fmtDate(r.refundedAt) }}
              <div>{{ dict.label('paymentMethods', r.method) }} · {{ r.operator?.name ?? '—' }}</div>
              <div v-if="r.reason">{{ t('orders.messages.reason') }}：{{ r.reason }}</div>
            </div>
          </div>
          <el-table v-else :data="o.refunds" size="small">
            <el-table-column :label="t('orders.messages.date')" width="100">
              <template #default="{ row }: any">
                {{ fmtDate(row.refundedAt) }}
              </template>
            </el-table-column>
            <el-table-column :label="t('orders.messages.amount')" width="134" align="right">
              <template #default="{ row }: any">
                {{ money(row.amount, row.currency) }}
              </template>
            </el-table-column>
            <el-table-column :label="t('orders.messages.method')" width="90">
              <template #default="{ row }: any">{{ dict.label('paymentMethods', row.method) }}</template>
            </el-table-column>
            <el-table-column prop="reason" :label="t('orders.messages.reason')" min-width="140" />
            <el-table-column :label="t('orders.messages.operator')" width="80">
              <template #default="{ row }: any">
                {{ row.operator?.name }}
              </template>
            </el-table-column>
          </el-table>
        </template>
        <div class="muted foot">{{ t('orders.messages.created', { p1: fmtDateTime(o.createdAt) }) }}</div>
      </template>
    </div>
    <IssueDialog ref="dialog" @changed="changed" />
    <!-- 登记到账 -->
    <el-dialog v-model="payDlg" :before-close="done => !busy && done()" :title="t('orders.messages.recordPayment')" :width="dlgWidth" append-to-body>
      <el-alert v-if="original" type="warning" :closable="false" :title="original.message">
        #{{ original.id }} <template v-if="previousPay">· {{ money(previousPay.amount, cur) }} · {{ dict.label('paymentMethods', previousPay.method) }} · {{ fmtDateTime(previousPay.paidAt) }} {{ previousPay.note }}</template>
      </el-alert>
      <p v-if="o" class="pay-summary"><b>{{ o.student.name }} · {{ o.student.studentNo }}</b> · {{ o.orderNo }}<br>
        <template v-if="invoice">{{ invoice.serial }} · {{ t('billing.print.amount') }} {{ money(invoice.amount, invoice.currency) }}<br></template>
        <template v-if="partDue">{{ t('billing.part',{n:o.installments.findIndex(r=>r.dueDate===partDue)+1}) }} · {{ t('orders.messages.outstanding') }} {{ money(unpaid(partDue),cur) }} · </template>
        <template v-if="partDue || invoice?.dueOn">{{ t('billing.print.due') }} {{ partDue || invoice.dueOn }}</template>
      </p>
      <p v-if="earlierUnpaid" class="muted">{{ t('orders.f.earlierUnpaid') }}</p>
      <el-form :disabled="busy" :inert="busy" label-position="top" class="pay-form">
        <el-form-item :label="t('orders.messages.amount') + ' · ' + dict.label('currencies',cur) + ' ' + cur" required>
          <el-input-number :precision="0" v-model="pay.amount" :min="1" :step="1000" :controls="false" style="width: 100%" />
          <div v-if="!partDue || unpaid(partDue) !== balance" class="muted">{{ t('billing.balance') }} {{ money(Math.max(balance, 0), cur) }}</div>
        </el-form-item>
        <el-form-item :label="t('orders.messages.method')">
          <DictSelect v-model="pay.method" dict="paymentMethods" :clearable="false" style="width: 100%" />
        </el-form-item>
        <el-form-item :label="t('orders.messages.category')">
          <DictSelect v-model="pay.kind" dict="paymentKinds" :clearable="false" style="width: 100%" />
        </el-form-item>
        <el-form-item :label="t('orders.messages.date')">
          <el-date-picker v-model="pay.paidAt" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item :label="t('common.remark')"><el-input v-model="pay.note" /></el-form-item>
        <el-form-item :label="t('orders.messages.receipt')">
          <FileUpload kind="image" :button-text="t('orders.messages.uploadReceiptImage')" @uploaded="(f) => (pay.receiptUrl = f.url)" />
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button v-if="!isMobile" :disabled="busy" @click="payDlg = false">{{ t('common.cancel') }}</el-button>
        <el-button class="pay-action" :type="canIssue ? 'default' : 'primary'" :loading="busy" @click="run(()=>submitPay())">{{ t(canIssue ? 'orders.ux.onlyPay' : 'orders.messages.recordPayment') }}</el-button>
        <el-button v-if="canIssue" class="pay-action" type="primary" :loading="busy" @click="run(()=>submitPay(true))">{{ t('orders.ux.payReceipt') }}</el-button>
      </template>
    </el-dialog>
    <!-- 退费 -->
    <el-dialog v-model="refundDlg" :before-close="done => !busy && done()" :title="t('orders.messages.refund')" :width="dlgWidth" append-to-body>
      <el-alert v-if="original" type="warning" :closable="false" :title="original.message">
        #{{ original.id }} <template v-if="previousRefund">· {{ money(previousRefund.amount, cur) }} · {{ fmtDateTime(previousRefund.refundedAt) }} {{ previousRefund.reason }}</template>
      </el-alert>
      <p v-if="o"><b>{{ o.student.name }} · {{ o.student.studentNo }}</b> · {{ o.orderNo }}<br>
        {{ t('orders.messages.paid') }} {{ money(o.paidAmount,cur) }} · {{ t('orders.messages.refunded') }} {{ money(o.refundedAmount,cur) }}
      </p>
      <el-form :disabled="busy" :inert="busy" label-width="80px" :label-position="isMobile ? 'top' : 'right'">
        <el-form-item :label="t('orders.messages.amount') + ' · ' + dict.label('currencies',cur) + ' ' + cur" label-position="top" required>
          <el-input-number :precision="0" v-model="rf.amount" :min="1" :controls="false" style="width: 100%" />
          <div class="muted">{{ t('orders.messages.maximumRefund', { p1: money(refundable, cur) }) }}</div>
        </el-form-item>
        <el-form-item :label="t('orders.messages.method')"><DictSelect v-model="rf.method" dict="paymentMethods" style="width: 100%" /></el-form-item>
        <el-form-item :label="t('orders.messages.date')">
          <el-date-picker v-model="rf.refundedAt" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item :label="t('orders.messages.reason')"><el-input v-model="rf.reason" type="textarea" :rows="2" /></el-form-item>
        <el-form-item v-if="activeVip.length" :label="t('orders.f.finishVip')" label-position="top">
          <div v-if="rf.amount === refundable">
            {{ t('orders.f.fullRefund') }}
            <el-button link type="primary" @click="rf.finishVipIds = activeVip.map(v => v.id)">{{ t('orders.f.selectAllPacks') }}</el-button>
          </div>
          <el-checkbox-group v-model="rf.finishVipIds" style="width: 100%">
            <el-checkbox v-for="v in activeVip" :key="v.id" :value="v.id" style="display: flex; height: auto; white-space: normal; margin: 6px 0">{{ packLabel(v) }}</el-checkbox>
          </el-checkbox-group>
        </el-form-item>
      </el-form>
      <template #footer>
        <el-button :disabled="busy" @click="refundDlg = false">{{ t('common.cancel') }}</el-button>
        <el-button type="danger" :loading="busy" @click="run(submitRefund)">{{ t('orders.messages.confirmRefund2') }}</el-button>
      </template>
    </el-dialog>
    <!-- 调整 -->
    <el-dialog v-model="editDlg" :title="t(editingItems?'orders.f.edit':'orders.messages.adjustOrder')" :width="editingItems?'min(1100px, 96vw)':dlgWidth" append-to-body destroy-on-close :close-on-click-modal="false">
      <OrderForm v-if="editingItems && o" ref="editor" editing :disabled="busy" :initial="o" :campus-id="o.campus?.id" />
      <el-form v-else label-width="80px" :label-position="isMobile ? 'top' : 'right'">
        <el-form-item :label="t('orders.messages.discountAmount')">
          <el-input-number :precision="0" v-model="ed.discountAmount" :min="0" :step="1000" :controls="false" style="width: 100%" />
        </el-form-item>
        <el-form-item :label="t('orders.messages.discountReason')">
          <DictSelect v-model="ed.discountReason" dict="discountReasons" style="width: 100%" />
        </el-form-item>
        <el-form-item :label="t('orders.messages.validUntil')">
          <el-date-picker v-model="ed.expireAt" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
        </el-form-item>
        <el-form-item :label="t('common.remark')"><el-input v-model="ed.note" type="textarea" :rows="2" /></el-form-item>
      </el-form>
      <template #footer>
        <el-button @click="editDlg = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="busy" @click="run(submitEdit)">{{ t('common.save') }}</el-button>
      </template>
    </el-dialog>
  </el-drawer>
</template>

<style module>
.orderHeader { margin-bottom: 0; }
</style>
<style scoped>
.pay-summary { margin: 0 0 14px; line-height: 1.6; overflow-wrap: anywhere; }
@media(min-width:768px){
  .pay-form { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); column-gap:16px }
  .pay-form .el-form-item:first-child,.pay-form .el-form-item:last-child { grid-column:1/-1 }
}
.payment-card { padding:12px; margin-bottom:10px; border:1px solid var(--xh-border); border-radius:10px; overflow-wrap:anywhere; line-height:1.7 }
.payment-card :is(.el-button,.el-link) { min-height:44px; margin-right:10px }
.pay-action { white-space:normal; height:auto; max-width:100%; margin:3px }
@media(max-width:767px){
  .detail-line,.dr-head { flex-wrap:wrap }
  .actions .el-button,.pay-action,.detail-line .el-button,.desc .el-button { min-height:44px;height:auto;white-space:normal;margin:0;max-width:100% }
  .pay-action.el-button--primary { width:100% }
}
.detail-line {display:flex;justify-content:space-between;gap:12px;padding:10px 0;border-bottom:1px solid var(--xh-border);overflow-wrap:anywhere}
.dr-head { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 650; color: var(--xh-text); }
.dr-body { min-height: 200px; }
.actions { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
.actions .el-button { margin-left: 0; }
.money-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%,160px), 1fr)); gap: 10px; margin-bottom: 14px; font-variant-numeric:tabular-nums }
.money-grid > div { background: #f7f8fc; border-radius: 10px; padding: 10px 12px; display: flex; flex-direction: column; gap: 2px; }
.money-grid span { color: var(--xh-text-2); font-size: 12px; }
.money-grid b { font-size: 16px; white-space:nowrap }
.desc { margin-bottom: 6px; }
.sec { margin-top: 18px; }
.foot { margin-top: 14px; text-align: right; }
</style>
