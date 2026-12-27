<script setup lang="ts">
import { computed, reactive } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import DictSelect from '@/components/DictSelect.vue'
import FileUpload from '@/components/FileUpload.vue'
import { useDict } from '@/stores/dict'
import { useAuth } from '@/stores/auth'
import { today, toApi, fmtDate } from '@/utils/time'
import { useIsMobile } from '@/utils/format'
import type { OrderInput, OrderDetail, Quote, Line } from '../api'
import { paymentDefault } from '../charges'
import LineEditor from './LineEditor.vue'
import PricePanel from './PricePanel.vue'
import Installments from './Installments.vue'

const { t } = useI18n()
const props = defineProps<{ campusId?: number | null; initial?: Quote | OrderDetail; quoting?: boolean; editing?: boolean; disabled?: boolean }>()
const dict = useDict()
const auth = useAuth()
dict.load()
const mobile = useIsMobile()
const src = props.initial
const order = src && 'access' in src ? src : undefined
const form = reactive({
  items: (src?.items ?? []).map((i):Line => ({ ...i, teacherIds: [...(i.teacherIds ?? [])], expireAt: fmtDate(i.expireAt) || null })),
  installments: (src?.installments ?? []).map(({dueDate,amount})=>({dueDate,amount})),
  currency: src?.currency ?? 'JPY', discountAmount: src?.discountAmount ?? 0, discountReason: src?.discountReason ?? null as string | null,
  signedAt: today() as string | null, expireAt: fmtDate(order?.expireAt) || null as string | null, note: src?.note ?? '',
  withPayment: false,
  payment: { amount: null as number | null, method: paymentDefault(dict.options('paymentMethods'), '\u94f6\u884c\u8f6c\u8d26'),
    kind: paymentDefault(dict.options('paymentKinds'), '\u62a5\u540d\u7f34\u8d39'), paidAt: today() as string | null,
    note: '', receiptUrl: null as string | null },
})


const sum = computed(()=>form.items.reduce((s,i)=>s+(i.amount||0),0))
const list = computed(()=>Math.max(sum.value,form.items.reduce((s,i)=>s+(i.listPrice==null ? (i.amount||0) : Math.round(i.listPrice*(i.hours??i.quantity))),0)))
const payable = computed(()=>sum.value-(form.discountAmount||0))
const withPayment = computed(()=>auth.can('order.pay') && form.withPayment)
const paid = computed(()=>order ? order.paidAmount-order.refundedAmount : withPayment.value ? form.payment.amount||0 : 0)
const packageName = computed(()=>form.items.map(i=>i.name).join(' / '))
function warning(key:string) { ElMessage.warning(t(key)); return false }
function validate() {
  const rows = form.installments
  if (!form.items.length || form.items.some(i=>!i.name.trim() || !Number.isInteger(i.price) || !Number.isInteger(i.amount) || !i.quantity || (i.kind==='VIP' && (!i.hours)))) return warning('orders.f.invalid')
  if (list.value>2147483647 || form.items.some(i=>i.amount>2147483647)) return warning('orders.f.range')
  if (payable.value<0) return warning('orders.messages.theDiscountCannotExceedTheAmountDue')
  if (form.discountAmount && !form.discountReason) return warning('orders.messages.selectADiscountReason')
  if (withPayment.value && !form.payment.amount) return warning('orders.messages.enterTheInitialPaymentAmount')
  // 已多收的订单仍可改备注等内容，只是不能再把应收改低
  if (paid.value>payable.value && (!order || payable.value<order.payableAmount)) return warning(order?'orders.f.floor':'orders.f.excess')
  if (rows.length && (rows.some(r=>!r.dueDate||!r.amount) || new Set(rows.map(r=>r.dueDate)).size!==rows.length || rows.reduce((s,r)=>s+r.amount,0)!==payable.value)) return warning('orders.f.badPlan')
  return true
}
function charges() {
  return { currency:form.currency, items:form.items.map(({id,productId,kind,name,price,quantity,hours,amount,subject,teacherIds,expireAt})=>({
    id:order || props.quoting ? id : undefined, productId, kind, name, price, quantity, hours, amount, subject, teacherIds, expireAt:expireAt?toApi(expireAt):null,
  })), installments:form.installments, discountAmount:form.discountAmount||0, discountReason:form.discountAmount?form.discountReason:null,
    note:form.note||null, expireAt:form.expireAt?toApi(form.expireAt):null }
}
function payload(studentId:number): OrderInput {
  return { ...charges(), studentId, ...(src && 'title' in src && {quoteId:src.id,quoteVersion:src.version}), signedAt:form.signedAt?toApi(form.signedAt):null,
    firstPayment:withPayment.value?{ ...form.payment, paidAt:form.payment.paidAt?toApi(form.payment.paidAt,'12:00'):null }:null }
}
defineExpose({validate,payload,packageName,charges,withPayment})
</script>
<template>
  <el-form :disabled="disabled" :inert="disabled" label-position="top" class="order-form" :class="{mobile}">
    <div class="main">
      <el-row :gutter="12">
        <el-col v-if="!editing" :xs="24" :sm="8"><el-form-item :label="t('orders.messages.currency')"><DictSelect v-model="form.currency" dict="currencies" radio /></el-form-item></el-col>
        <el-col v-if="!editing && !quoting" :xs="12" :sm="8"><el-form-item :label="t('orders.messages.contractDate')"><el-date-picker v-model="form.signedAt" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item></el-col>
        <el-col v-if="!quoting" :xs="12" :sm="8"><el-form-item :label="t('orders.messages.validUntil')"><el-date-picker v-model="form.expireAt" value-format="YYYY-MM-DD" style="width:100%" /></el-form-item></el-col>
      </el-row>
      <LineEditor v-model="form.items" :campus-id="campusId" :currency="form.currency" />
      <Installments v-model="form.installments" :due="payable" :currency="form.currency" />
      <el-form-item :label="t('common.remark')"><el-input v-model="form.note" type="textarea" :rows="2" /></el-form-item>
    <section v-if="!editing && !quoting && auth.can('order.pay')" class="of-section">
      <h4 class="of-title">
        <el-icon><Wallet /></el-icon>
        {{ t('orders.messages.initialPayment') }}
        <el-switch v-model="form.withPayment" :aria-label="t('orders.messages.initialPayment')" style="margin-left: 8px" />
        <span class="muted" style="font-weight: 400">{{ form.withPayment ? '' : t('orders.messages.canBeRecordedLaterInTheOrder') }}</span>
      </h4>
      <el-row v-if="form.withPayment" :gutter="16">
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('orders.messages.amount')" required>
            <el-input-number v-model="form.payment.amount" :min="1" :precision="0" :max="2147483647" :controls="false" style="width: 100%" />
            <el-button link type="primary" size="small" @click="form.payment.amount = payable > 0 ? payable : null">
              {{ t('orders.messages.fullAmount') }}
            </el-button>
          </el-form-item>
        </el-col>
        <el-col :xs="12" :sm="12" :md="6">
          <el-form-item :label="t('orders.messages.method')">
            <DictSelect v-model="form.payment.method" dict="paymentMethods" :clearable="false" style="width: 100%" />
          </el-form-item>
        </el-col>
        <el-col :xs="12" :sm="12" :md="6">
          <el-form-item :label="t('orders.messages.category')">
            <DictSelect v-model="form.payment.kind" dict="paymentKinds" :clearable="false" style="width: 100%" />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :sm="12" :md="6">
          <el-form-item :label="t('orders.messages.paymentDate')">
            <el-date-picker v-model="form.payment.paidAt" type="date" value-format="YYYY-MM-DD" style="width: 100%" />
          </el-form-item>
        </el-col>
        <el-col :xs="24" :md="12"><el-form-item :label="t('orders.messages.paymentNotes')"><el-input v-model="form.payment.note" /></el-form-item></el-col>
        <el-col :xs="24" :md="12">
          <el-form-item :label="t('orders.messages.receipt')">
            <FileUpload kind="image" :button-text="t('orders.messages.uploadReceiptImage')" @uploaded="(f) => (form.payment.receiptUrl = f.url)" />
          </el-form-item>
        </el-col>
      </el-row>
    </section>

    </div>
    <PricePanel v-model:discount="form.discountAmount" v-model:reason="form.discountReason" :currency="form.currency" :sum="sum" :list="list" :paid="quoting?undefined:paid" :editing="!!editing" />
  </el-form>
</template>
<style scoped>
.order-form {display:grid;grid-template-columns:minmax(0,1fr) 250px;gap:18px;align-items:start}
.order-form.mobile {grid-template-columns:minmax(0,1fr)}
.main {min-width:0}
.el-collapse {margin:16px 0}
.of-title {display:flex;align-items:center;gap:8px;flex-wrap:wrap;color:var(--xh-primary)}
.order-form :deep(.el-form-item){margin-bottom:12px}
@media(max-width:940px){.order-form{grid-template-columns:minmax(0,1fr)}}
</style>
