<script setup lang="ts">
import { useRoute, useRouter } from 'vue-router'
import { dayjs } from '@/utils/time'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuth } from '@/stores/auth'
import { api } from '@/api/http'
import { financeMoney as money } from '../orders/financeMoney'
import { useIsMobile, useDialogWidth } from '@/utils/format'
import OrderDrawer from '@/modules/orders/components/OrderDrawer.vue'
import CampusSelect from '@/components/CampusSelect.vue'
import { useList } from './list'

interface Part { dueDate: string; amount: number; unpaid?: number }
interface Debt { student:{id?:number;name:string;studentNo:string}; stale:boolean; paidAmount:number; balance:number; overdue:number; today:string;  id: number; currency: string; orderNo: string; payableAmount: number; updatedAt: string; installments: Part[] }
const route = useRoute(), router = useRouter()
const campusId = ref(Number(route.query.campusId) || undefined)
const mobile = useIsMobile()
const auth = useAuth(), { t } = useI18n(), width = useDialogWidth('640px')
const { q, due, result, page, loading, load: fetchPage } = useList<Debt, {totals:Record<string,{balance:number;overdue:number}>}>('debts', () => ({ campusId: campusId.value || undefined }))
const editable = computed(() => !auth.me?.readOnly && auth.can(['order.pay','order.all']))
const payDue = ref<string>()
const drawer = ref(false), orderId = ref<number|null>(null), selected = ref<Debt>(), open = ref(false), busy = ref(false)
const rows = ref<Part[]>([])
const total = computed(() => rows.value.reduce((n,r) => n + (r.amount || 0), 0))
const valid = computed(() => rows.value.length && total.value === selected.value?.payableAmount && rows.value.every(r => r.dueDate && r.amount > 0) && new Set(rows.value.map(r => r.dueDate)).size === rows.value.length)
q.value = typeof route.query.q==='string' ? route.query.q : ''
let revision = 0
async function load(p=1) {
  const id=++revision
  const keyword = q.value.trim()
  await fetchPage(p)
  if (id===revision && !loading.value && result.value && route.path==='/orders/debts') {
    router.replace({query:{...route.query, campusId:campusId.value||undefined, q:keyword||undefined, page:page.value>1?page.value:undefined, due:due.value?'1':undefined,}})
  }
}
onMounted(() => load(Number(route.query.page)||1))
function showOrder(row:Debt, due?:string) { payDue.value=due;orderId.value=row.id;drawer.value=true }
function late(row:Debt, p:Part) { return dayjs.utc(row.today).diff(dayjs.utc(p.dueDate),'day') }
function add() { rows.value.push({dueDate:'', amount:Math.max(1,selected.value!.payableAmount - total.value)}) }
function edit(row: Debt) {
  selected.value = row; rows.value = row.installments.map(({dueDate,amount}) => ({dueDate,amount}))
  if (!rows.value.length) add()
  open.value = true
}
async function save(clear = false) {
  const row = selected.value
  if (!row || busy.value || (!clear && !valid.value)) return
  if (clear && !await ElMessageBox.confirm(t('common.confirmDelete',{name:t('ops.plan')}), t('common.confirmTitle')).catch(() => false)) return
  busy.value = true
  try {
    await api.put('/operations/debts/' + row.id, { updatedAt:row.updatedAt, rows:clear ? [] : rows.value })
    open.value = false; ElMessage.success(t('common.saved')); await load(page.value)
  } finally { busy.value = false }
}
</script>
<template>
  <div class="page"><div class="page-card" v-loading="loading">
    <div class="toolbar">
      <CampusSelect v-model="campusId" style="width:180px" @change="load()" />
      <el-input v-model="q" maxlength="100" clearable :placeholder="t('orders.messages.orderNumberStudentNameStudentId')" style="width:290px" @clear="load()" @keyup.enter="load()" />
      <el-checkbox v-model="due" @change="load()">{{ t('home.todos.lateOrders') }}</el-checkbox>
      <el-button @click="load()">{{ t('common.search') }}</el-button>
    </div>
    <div class="toolbar"><div v-for="(v,c) in result?.totals" :key="c" class="summary">{{ t('orders.messages.outstanding') }} <b>{{ money(v.balance,String(c)) }}</b> · {{ t('ops.overdue') }} <el-text :type="v.overdue ? 'danger' : undefined">{{ money(v.overdue,String(c)) }}</el-text></div></div>
    <el-alert v-if="!loading&&!result" type="error" :title="t('orders.ux.failed')" :closable="false"/>
    <el-empty v-else-if="result&&!result.items.length" :description="t('orders.ux.empty')">
      <el-button @click="campusId=undefined;q='';due=false;load()">{{t('common.reset')}}</el-button>
    </el-empty>
    <div v-else-if="mobile">
      <div class="op-card" v-for="row in result?.items" :key="row.id">
        <router-link v-if="row.student.id" :to="`/students/${row.student.id}`">{{ row.student.name }}</router-link><b v-else>{{row.student.name}}</b> · {{row.student.studentNo}}
        <div><b>{{t('orders.messages.outstanding')}} {{money(row.balance,row.currency)}}</b> <el-text v-if="row.overdue" type="danger">{{t('ops.overdue')}} {{money(row.overdue,row.currency)}}</el-text></div>
        <div class="muted">{{t('orders.messages.amountDue')}} {{money(row.payableAmount,row.currency)}} · {{t('orders.messages.paid')}} {{money(row.paidAmount,row.currency)}}</div>
        <el-text v-if="row.stale" type="warning">{{ t('ops.stale') }}</el-text>
        <span v-else-if="!row.installments.length">{{ t('ops.ux.noPlan') }}</span>
        <div v-else v-for="(p,i) in row.installments" :key="p.dueDate">
          {{ t('billing.part',{n:Number(i)+1}) }} · {{ p.dueDate }}
          <el-text v-if="p.unpaid && p.dueDate<row.today" type="danger">{{t('ops.ux.late',{n:late(row,p)})}}</el-text>
          <div v-if="p.unpaid">{{t('orders.messages.outstanding')}} <b>{{money(p.unpaid,row.currency)}}</b>
            <small v-if="p.unpaid<p.amount"> / {{t('orders.messages.amountDue')}} {{money(p.amount,row.currency)}}</small>
            <el-button v-if="!auth.me?.readOnly && auth.can('order.pay')" link type="primary" @click="showOrder(row,p.dueDate)">{{t('orders.f.payPart')}}</el-button>
          </div><el-text v-else type="success">{{ t('billing.state.SETTLED') }}</el-text>
        </div>
        <el-button link type="primary" @click="showOrder(row)">{{row.orderNo}}</el-button>
        <el-button v-if="editable" link @click="edit(row)">{{t(row.installments.length?'ops.ux.editPlan':'ops.ux.setPlan')}}</el-button>
      </div>
    </div>
    <el-table v-else :data="result?.items ?? []">
      <el-table-column :label="t('orders.messages.orderNumber')" min-width="138"><template #default="{ row }: any"><el-button type="primary" link @click="showOrder(row)">{{ row.orderNo }}</el-button><div class="muted">{{ row.currency }}</div></template></el-table-column>
      <el-table-column :label="t('search.student')" min-width="112"><template #default="{ row }: any"><router-link v-if="row.student.id" :to="'/students/'+row.student.id">{{ row.student.name }}</router-link><span v-else>{{ row.student.name }}</span><div class="muted">{{ row.student.studentNo }}</div></template></el-table-column>
      <el-table-column v-for="(key,i) in ['payableAmount','paidAmount','balance','overdue']" :key="key" min-width="100" align="right" :label="t(['orders.messages.amountDue','orders.messages.paid','orders.messages.outstanding','ops.overdue'][i]!)">
        <template #default="{ row }: any"><el-text :type="i===3 && row.overdue ? 'danger' : undefined">{{ i === 3 && (!row.installments.length || row.stale) ? '—' : row[key].toLocaleString('en-US') }}</el-text></template>
      </el-table-column>
      <el-table-column :label="t('ops.plan')" min-width="250"><template #default="{ row }: any">
        <el-text v-if="row.stale" type="warning">{{ t('ops.stale') }}</el-text>
        <span v-else-if="!row.installments.length">{{ t('ops.ux.noPlan') }}</span>
        <div v-else v-for="(p,i) in row.installments" :key="p.dueDate">
          {{ t('billing.part',{n:Number(i)+1}) }} · {{ p.dueDate }}
          <el-text v-if="p.unpaid && p.dueDate<row.today" type="danger">{{t('ops.ux.late',{n:late(row,p)})}}</el-text>
          <div v-if="p.unpaid">{{t('orders.messages.outstanding')}} <b>{{money(p.unpaid,row.currency)}}</b>
            <small v-if="p.unpaid<p.amount"> / {{t('orders.messages.amountDue')}} {{money(p.amount,row.currency)}}</small>
            <el-button v-if="!auth.me?.readOnly && auth.can('order.pay')" link type="primary" @click="showOrder(row,p.dueDate)">{{t('orders.f.payPart')}}</el-button>
          </div><el-text v-else type="success">{{ t('billing.state.SETTLED') }}</el-text>
        </div>
      </template></el-table-column>
      <el-table-column v-if="editable" :label="t('common.operation')" width="90"><template #default="{ row }: any"><el-button link type="primary" @click="edit(row as Debt)">{{ t(row.installments.length ? 'ops.ux.editPlan' : 'ops.ux.setPlan') }}</el-button></template></el-table-column>
    </el-table>
    <el-pagination v-if="result && result.total>20" :total="result.total" :current-page="page" :layout="mobile ? 'prev,pager,next' : 'total,prev,pager,next'" :pager-count="5" :page-size="20" @current-change="load" />
    <OrderDrawer v-model="drawer" :order-id="orderId" :pay-due="payDue" @changed="load(page)" />
    <el-dialog v-model="open" :width="width" :title="`${t('ops.plan')} · ${selected?.orderNo}`" :before-close="done => !busy && done()">
      <el-alert :closable="false" :title="t('ops.planHint')" />
      <div v-for="(r,i) in rows" :key="i" class="toolbar" style="margin-top:10px">
        <el-date-picker v-model="r.dueDate" value-format="YYYY-MM-DD" :placeholder="t('ops.dueDate')" style="width:155px" />
        <el-input-number v-model="r.amount" :min="1" :precision="0" :max="selected?.payableAmount" />
        <el-button icon="Delete" :aria-label="t('common.delete')" @click="rows.splice(i,1)" />
      </div>
      <div class="toolbar"><el-button :disabled="rows.length >= 36" @click="add">{{ t('common.add') }}</el-button>
        <el-text v-if="selected" :type="valid ? 'success':'warning'">{{ money(total,selected.currency) }} / {{ money(selected.payableAmount,selected.currency) }}</el-text></div>
      <template #footer>
        <el-button v-if="selected?.installments.length" type="danger" plain :disabled="busy" @click="save(true)">{{ t('common.delete') }}</el-button>
        <el-button :disabled="busy" @click="open = false">{{ t('common.cancel') }}</el-button>
        <el-button :loading="busy" type="primary" :disabled="!valid" @click="save()">{{ t('common.save') }}</el-button>
      </template>
    </el-dialog>
  </div></div>
</template>
<style scoped>.summary{padding:12px 15px;background:var(--el-fill-color-light);border-radius:8px}

.op-card{padding:12px;border:1px solid var(--xh-border);border-radius:10px;margin-bottom:10px;line-height:1.8;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
.op-card :is(a,.el-button){min-height:44px;display:inline-flex;align-items:center;height:auto;white-space:normal}
.el-table,.summary{font-variant-numeric:tabular-nums}
:deep(.el-table .el-button),.toolbar .el-button{white-space:normal;height:auto}
</style>
