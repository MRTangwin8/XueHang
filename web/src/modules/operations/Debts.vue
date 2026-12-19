<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useAuth } from '@/stores/auth'
import { api } from '@/api/http'
import { money, useDialogWidth } from '@/utils/format'
import OrderDrawer from '@/modules/orders/components/OrderDrawer.vue'
import { useList } from './list'

interface Part { dueDate: string; amount: number; unpaid?: number }
interface Debt { id: number; currency: string; orderNo: string; payableAmount: number; updatedAt: string; installments: Part[] }
const auth = useAuth(), { t } = useI18n(), width = useDialogWidth('640px')
const { q, due, result, page, loading, load } = useList<Debt, {totals:Record<string,{balance:number;overdue:number}>}>('debts', () => ({}))
const editable = computed(() => !auth.me?.readOnly && auth.can(['order.pay','order.all']))
const drawer = ref(false), orderId = ref<number|null>(null), selected = ref<Debt>(), open = ref(false), busy = ref(false)
const rows = ref<Part[]>([])
const total = computed(() => rows.value.reduce((n,r) => n + (r.amount || 0), 0))
const valid = computed(() => rows.value.length && total.value === selected.value?.payableAmount && rows.value.every(r => r.dueDate && r.amount > 0) && new Set(rows.value.map(r => r.dueDate)).size === rows.value.length)
onMounted(() => load())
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
      <el-input v-model="q" maxlength="100" clearable :placeholder="t('orders.messages.orderNumberStudentNameStudentId')" style="width:290px" @clear="load()" @keyup.enter="load()" />
      <el-checkbox v-model="due" @change="load()">{{ t('home.todos.lateOrders') }}</el-checkbox>
      <el-button @click="load()">{{ t('common.search') }}</el-button>
    </div>
    <div class="toolbar"><div v-for="(v,c) in result?.totals" :key="c" class="summary">{{ c }} · {{ t('orders.messages.outstanding') }} <b>{{ money(v.balance,String(c)) }}</b> · {{ t('ops.overdue') }} <el-text type="danger">{{ money(v.overdue,String(c)) }}</el-text></div></div>
    <el-table :data="result?.items ?? []">
      <el-table-column :label="t('orders.messages.orderNumber')" min-width="165"><template #default="{row}"><el-button type="primary" link @click="orderId = row.id; drawer = true">{{ row.orderNo }}</el-button></template></el-table-column>
      <el-table-column :label="t('search.student')" min-width="145"><template #default="{row}">{{ row.student.name }} · {{ row.student.studentNo }}</template></el-table-column>
      <el-table-column v-for="(key,i) in ['payableAmount','paidAmount','balance','overdue']" :key="key" min-width="110" :label="t(['orders.messages.amountDue','orders.messages.paid','orders.messages.outstanding','ops.overdue'][i]!)">
        <template #default="{row}"><el-text :type="i===3 && row.overdue ? 'danger' : undefined">{{ i === 3 && (!row.installments.length || row.stale) ? '—' : money(row[key],row.currency) }}</el-text></template>
      </el-table-column>
      <el-table-column :label="t('ops.plan')" min-width="200"><template #default="{row}">
        <el-text v-if="row.stale" type="warning">{{ t('ops.stale') }}</el-text>
        <span v-else-if="!row.installments.length">—</span>
        <div v-for="p in row.installments" v-else :key="p.dueDate"><el-text :type="p.unpaid && p.dueDate < row.today ? 'danger' : undefined">{{ p.dueDate }} · {{ money(p.unpaid,row.currency) }} / {{ money(p.amount,row.currency) }}</el-text></div>
      </template></el-table-column>
      <el-table-column v-if="editable" fixed="right" width="90"><template #default="{row}"><el-button link type="primary" @click="edit(row as Debt)">{{ t(row.installments.length ? 'common.edit' : 'common.add') }}</el-button></template></el-table-column>
    </el-table>
    <el-pagination v-if="result" :total="result.total" :current-page="page" layout="total, prev, pager, next" :pager-count="5" :page-size="20" @current-change="load" />
    <OrderDrawer v-model="drawer" :order-id="orderId" @changed="load(page)" />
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
<style scoped>.summary{padding:12px 15px;background:var(--el-fill-color-light);border-radius:8px}</style>
