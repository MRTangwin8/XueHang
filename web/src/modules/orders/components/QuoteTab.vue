<script setup lang="ts">
import { ref, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { money, useDialogWidth } from '@/utils/format'
import { fmtDate, fmtDateTime, toApi } from '@/utils/time'
import { ordersApi, type Quote } from '../api'
import OrderForm from './OrderForm.vue'
const { t } = useI18n()
const props = defineProps<{ customerId:number; campusId:number | null; editable:boolean; enroll:boolean }>()
const router = useRouter()
const list = ref<Quote[]>([]), current = ref<Quote>()
const visible = ref(false), busy = ref(false), title = ref(''), until = ref('')
const form = ref<InstanceType<typeof OrderForm>>()
const width = useDialogWidth('min(1100px,96vw)')
async function load() { list.value=await ordersApi.quotes(props.customerId) }
onMounted(load)
function open(q?:Quote) {
  current.value=q
  title.value=q?.title ?? ''
  until.value=fmtDate(q?.validUntil)
  visible.value=true
}
async function run(fn:()=>Promise<unknown>) {
  if (busy.value) return
  busy.value=true
  try {
    await fn()
    visible.value=false
    await load()
  } catch (e:any) {
    if (e.response?.status===409) { visible.value=false; await load() }
  } finally { busy.value=false }
}
async function save() {
  if (!title.value.trim()) return ElMessage.warning(t('orders.f.required'))
  if (!form.value || !await form.value.validate()) return
  const { expireAt, ...charges } = form.value.charges()
  await run(()=>ordersApi.saveQuote({ ...charges, customerId:props.customerId, title:title.value,
    validUntil:until.value?toApi(until.value):null, version:current.value?.version },current.value?.id))
}
async function remove(q:Quote) {
  await ElMessageBox.confirm(t('orders.f.remove',{title:q.title}),t('common.delete'),{type:'warning'})
  await ordersApi.deleteQuote(q.id)
}
</script>
<template>
  <el-button v-if="editable" type="primary" icon="Plus" @click="open()">{{ t('orders.f.new') }}</el-button>
  <el-empty v-if="!list.length" :description="t('orders.f.empty')" :image-size="70" />
  <article v-for="q in list" :key="q.id">
    <div class="row"><strong>{{ q.title }}</strong><el-tag :type="q.status==='ACCEPTED'?'success':'info'">{{ t('orders.f.'+q.status) }}</el-tag>
      <b>{{ t('orders.messages.amountDue') }} {{ money(q.payableAmount,q.currency) }}</b></div>
    <div class="muted">{{ t('orders.messages.validUntil') }} {{ fmtDate(q.validUntil)||'—' }} {{ q.expired?t('orders.f.expired'):'' }} · {{ t('orders.f.updated',{time:fmtDateTime(q.updatedAt)}) }}</div>
    <details><summary>{{ q.items.map(i=>i.name).join(' / ') }}</summary>
      <p v-for="(i,k) in q.items" :key="k">{{ i.name }} · {{ money(i.price,q.currency) }} × {{ i.hours??i.quantity }} · {{ money(i.amount,q.currency) }} {{ i.subject }}</p>
      <p v-if="q.discountAmount">{{ t('orders.messages.discount') }} {{ money(q.discountAmount,q.currency) }} · {{ q.discountReason }}</p>
      <p v-for="r in q.installments" :key="r.dueDate">{{ r.dueDate }} · {{ money(r.amount,q.currency) }}</p>
      <p>{{ q.note }}</p>
    </details>
    <div v-if="q.orderNo">{{ t('orders.messages.order',{p1:q.orderNo}) }}</div>
    <div v-if="editable" class="row">
      <el-button link type="primary" :loading="busy" @click="run(()=>ordersApi.copyQuote(q.id))">{{ t('orders.f.copy') }}</el-button>
      <template v-if="q.status!=='CONVERTED'">
        <el-button link type="primary" :disabled="busy" @click="open(q)">{{ t('common.edit') }}</el-button>
        <el-button v-if="q.status==='DRAFT'" link type="success" :loading="busy" @click="run(()=>ordersApi.quoteStatus(q,'ACCEPTED'))">{{ t('orders.f.ACCEPTED') }}</el-button>
        <el-button v-else link :loading="busy" @click="run(()=>ordersApi.quoteStatus(q,'DRAFT'))">{{ t('orders.f.restore') }}</el-button>
        <el-button v-if="q.status!=='VOID'" link :loading="busy" @click="run(()=>ordersApi.quoteStatus(q,'VOID'))">{{ t('orders.messages.void') }}</el-button>
        <el-button link type="danger" :loading="busy" @click="run(()=>remove(q))">{{ t('common.delete') }}</el-button>
        <el-button v-if="enroll && q.status!=='VOID'" type="primary" size="small" :disabled="busy" @click="router.push({path:'/students/enroll',query:{customerId,quoteId:q.id}})">{{ t('orders.f.enroll') }}</el-button>
      </template>
    </div>
  </article>
  <el-dialog v-model="visible" append-to-body destroy-on-close :width="width" top="4vh" :close-on-click-modal="false" :title="t(current?'orders.f.quotes':'orders.f.new')">
    <div class="row"><el-input v-model="title" style="flex:1;min-width:150px" :placeholder="t('orders.f.title')" /><el-date-picker v-model="until" value-format="YYYY-MM-DD" :placeholder="t('orders.messages.validUntil')" /></div>
    <OrderForm v-if="visible" ref="form" quoting :initial="current" :campus-id="campusId" />
    <template #footer><el-button @click="visible=false">{{ t('common.cancel') }}</el-button><el-button type="primary" :loading="busy" @click="save">{{ t('common.save') }}</el-button></template>
  </el-dialog>
</template>
<style scoped>
article {padding:16px 0;border-bottom:1px solid var(--xh-border);overflow-wrap:anywhere}
.row {display:flex;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px}
.row b {margin-left:auto;color:var(--xh-primary)}
.row .el-button {margin:0}
details {margin:12px 0} summary {cursor:pointer}
</style>
