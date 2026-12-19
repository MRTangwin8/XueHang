<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { useAuth } from '@/stores/auth'
import { api } from '@/api/http'
import { hours, useDialogWidth } from '@/utils/format'
import { fmtDate, fmtDateTime } from '@/utils/time'
import { useList } from './list'

interface Contact { id: number; createdAt: string; status: string; nextDate: string | null; note: string }
interface Package { id: number; name: string; student: { name: string; studentNo: string }; latest?: Contact }
const auth = useAuth(), { t } = useI18n(), width = useDialogWidth('570px'), threshold = ref(3)
const { q, due, result, page, loading, load } = useList<Package,{pending:number;renewed:number}>('renewals', () => ({hours:threshold.value}))
onMounted(() => load())
const selected = ref<Package>(), history = ref<Contact[]>([]), status = ref('CONTACTED'), nextDate = ref<string>(), note = ref('')
const open = ref(false), busy = ref(false)
async function show(row: Package) {
  if (busy.value) return
  busy.value = true
  try {
    history.value = await api.get<Contact[]>('/operations/renewals/' + row.id)
    selected.value = row; status.value = 'CONTACTED'; note.value = ''; nextDate.value = undefined; open.value = true
  } finally { busy.value = false }
}
async function save() {
  if (busy.value || !selected.value) return
  busy.value = true
  try {
    await api.post('/operations/renewals/' + selected.value.id, {lastId:history.value[0]?.id ?? null,status:status.value,note:note.value,nextDate:nextDate.value || null})
    ElMessage.success(t('common.saved')); open.value = false; await load(page.value)
  } finally { busy.value = false }
}
</script>
<template>
  <div class="page"><div class="page-card" v-loading="loading">
    <div class="toolbar">
      <el-input v-model="q" maxlength="100" clearable style="width:220px" :placeholder="t('application.search')" @clear="load()" @keyup.enter="load()" />
      <label>{{ t('ops.threshold') }} <el-input-number v-model="threshold" :min="0" :max="1000" :step="0.5" @change="load()" /></label>
      <el-checkbox v-model="due" @change="load()">{{ t('home.todos.renewDue') }} ({{ result?.pending ?? 0 }})</el-checkbox>
      <el-button @click="load()">{{ t('common.search') }}</el-button>
      <span>{{ t('ops.RENEWED') }}: {{ result?.renewed ?? 0 }}</span>
    </div>
    <el-table :data="result?.items ?? []">
      <el-table-column :label="t('search.student')" min-width="160"><template #default="{row}">{{ row.student.name }} · {{ row.student.studentNo }}</template></el-table-column>
      <el-table-column prop="name" :label="t('orders.messages.vipHourPackages')" min-width="145" />
      <el-table-column :label="t('orders.messages.totalUsedPending')" min-width="175"><template #default="{row}">{{ hours(row.totalHours) }} / {{ hours(row.usedHours) }} / {{ hours(row.pendingHours) }}</template></el-table-column>
      <el-table-column :label="t('ops.remaining')" min-width="110"><template #default="{row}"><el-tag :type="row.due ? 'warning' : 'info'">{{ hours(row.hours) }}</el-tag></template></el-table-column>
      <el-table-column :label="t('orders.messages.validUntil')" min-width="115"><template #default="{row}">{{ fmtDate(row.expireAt) || '—' }}</template></el-table-column>
      <el-table-column prop="student.sales.name" :label="t('orders.messages.sales')" min-width="110" />
      <el-table-column :label="t('common.status')" min-width="135"><template #default="{row}">{{ row.latest ? t(`ops.${row.latest.status}`) : '—' }}<div>{{ row.latest?.nextDate }}</div></template></el-table-column>
      <el-table-column fixed="right" width="115"><template #default="{row}"><el-button link type="primary" @click="show(row as Package)">{{ t('ops.follow') }}</el-button></template></el-table-column>
    </el-table>
    <el-pagination v-if="result" layout="total, prev, pager, next" :pager-count="5" :page-size="20" :total="result.total" :current-page="page" @current-change="load" />
    <el-dialog v-model="open" :width="width" :title="`${selected?.student.name} · ${selected?.name}`" :before-close="done => !busy && done()">
      <el-form v-if="!auth.me?.readOnly" label-position="top" :disabled="busy" @submit.prevent>
        <el-form-item :label="t('common.status')"><el-select v-model="status"><el-option v-for="s in ['CONTACTED','RENEWED','DECLINED']" :key="s" :value="s" :label="t(`ops.${s}`)" /></el-select></el-form-item>
        <el-form-item v-if="status === 'CONTACTED'" :label="t('crm.messages.nextFollowUp')"><el-date-picker v-model="nextDate" value-format="YYYY-MM-DD" /></el-form-item>
        <el-form-item required :label="t('crm.messages.followUpDetails')"><el-input v-model="note" type="textarea" maxlength="1000" /></el-form-item>
        <el-button type="primary" :disabled="!note.trim()" :loading="busy" @click="save">{{ t('common.save') }}</el-button>
      </el-form>
      <el-divider>{{ t('crm.messages.followUpHistory') }}</el-divider>
      <div v-for="h in history" :key="h.id" style="overflow-wrap:anywhere"><strong>{{ fmtDateTime(h.createdAt) }} · {{ t(`ops.${h.status}`) }}</strong> {{ h.nextDate }}<p>{{ h.note }}</p></div>
    </el-dialog>
  </div></div>
</template>
