<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { api, type Paged } from '@/api/http'
import { useIsMobile } from '@/utils/format'
import { useAuth } from '@/stores/auth'
import Detail from './Detail.vue'
import CaseMonths from '@/modules/rollcall/CaseMonths.vue'
import { fmtDateTime } from '@/utils/time'
const { t } = useI18n(), status = ref('OPEN'), data = ref<Paged<any>>(), record = ref(''), interviewId = ref<number>()
const selected = ref<any>(), verify = ref(false), saving = ref(false), failed = ref(false), loading = ref(true)
const mobile = useIsMobile(), auth = useAuth()
const reason = ref('')
const held = (r: any) => r.status === 'OPEN' && r.heldAt && !r.releasedAt
const recordText = (r: any) => r.reopened ? t('res.reopened') : r.autoClosed ? t('rollcall.closed') : r.record
const detail = ref<InstanceType<typeof Detail>>()
async function refresh(rows: any[]) {
  if (!rows.length) return
  const values = await api.get<any[]>('/rollcall/cases', { ids: rows.map(r => r.id).join(',') })
  for (const r of rows) Object.assign(r, values.find(v => v.id === r.id))
}
async function release(resend = false) {
  if (saving.value || (!resend && !reason.value.trim())) return
  saving.value = true
  const r = selected.value
  try {
    await api.post('/rollcall/cases/' + r.id + (resend ? '/resend' : '/release'), resend ? {} : { reason: reason.value })
    await refresh([r])
  } catch (e: any) {
    if (e.response?.status === 409) {
      await refresh([r])
      if (r === selected.value) await detail.value?.refreshAttendance()
    }
  } finally { saving.value = false }
}
const openMonth = ref('')
function show(row: any, month?: string) {
  openMonth.value = month ?? ''
  reason.value = ''
  selected.value = row; record.value = ''; interviewId.value = undefined; verify.value = true
}
const rate = (v: number | null) => v == null ? '—' : v.toFixed(1) + '%'
let latest = 0
async function load(page = 1) {
  const key = ++latest
  loading.value = true; failed.value = false
  try {
    const result = await api.get<Paged<any>>('/residence/cases', { page, status: status.value })
    await refresh(result.items)
    if (key !== latest) return
    if (!result.items.length && page > 1) return void load(page - 1)
    data.value = result
  } catch { if (key === latest) failed.value = true }
  finally { if (key === latest) loading.value = false }
}
async function close() {
  if (saving.value) return
  saving.value = true
  try {
    await api.post('/residence/cases/' + selected.value.id + '/close', { record: record.value, interviewId: interviewId.value })
    verify.value = false
  } finally { saving.value = false }
}
onMounted(() => load())
</script>
<template>
  <div class="page"><div class="page-card">
    <el-radio-group v-model="status" @change="load()"><el-radio-button v-for="k in ['OPEN','CLOSED']" :key="k" :value="k">{{t('res.'+k)}}</el-radio-button></el-radio-group>
    <p v-if="loading">{{t('common.loading')}}</p>
    <el-button v-else-if="failed" @click="load(data?.page)">{{t('service.text.couldNotLoadTheListPleaseTryAgain')}}</el-button>
    <el-empty v-else-if="!data?.items.length" :description="t('res.'+status)+' · '+t('common.noData')"/>
    <template v-else-if="mobile">
      <article v-for="r in data.items" :key="r.id" class="page-card">
        <strong>{{r.student.name}} · {{r.student.studentNo}} · {{r.month}}</strong>
        <p>{{t('res.triggerRate')}} {{rate(r.rate)}} → {{t('res.currentRate')}} {{rate(r.currentRate)}}</p>
        <CaseMonths :row="r" @open="m => show(r,m)" />
        <el-tag v-if="held(r)" type="warning">{{t('rollcall.held')}}</el-tag>
        <p v-if="r.record">{{recordText(r)}} · {{fmtDateTime(r.handledAt)}} <span v-if="r.handledById">· #{{r.handledById}}</span> <span v-if="r.interviewId">{{t('res.interview')}} {{r.interviewId}}</span></p>
        <el-button type="primary" plain size="large" @click="show(r)">{{t(r.status==='OPEN'&&!auth.me?.readOnly?'res.verifyRecord':'res.verify')}}</el-button>
      </article>
    </template>
    <el-table v-else :data="data.items">
      <el-table-column prop="student.studentNo" :label="t('auth.studentNo')" />
      <el-table-column prop="student.name" :label="t('profile.name')" />
      <el-table-column prop="month" :label="t('report.preview.period')" />
      <el-table-column :label="t('res.triggerRate')" min-width="125"><template #default="{ row }: any">{{row.rate.toFixed(1)}}%</template></el-table-column>
      <el-table-column :label="t('res.currentRate')" min-width="125"><template #default="{ row }: any">{{row.currentRate == null ? '—' : row.currentRate.toFixed(1)+'%'}}</template></el-table-column>
      <el-table-column :label="t('report.preview.unrecordedSessions')" min-width="190"><template #default="{ row }: any"><CaseMonths :row="row" @open="m => show(row,m)" /></template></el-table-column>
      <el-table-column :label="t('res.record')" min-width="200"><template #default="{ row }: any">
        <el-tag v-if="held(row)" type="warning">{{t('rollcall.held')}}</el-tag>
        <el-button link type="primary" @click="show(row)">{{t(row.status==='OPEN'&&!auth.me?.readOnly?'res.verifyRecord':'res.verify')}}</el-button>
        <template v-if="row.status!=='OPEN' || row.reopened">{{recordText(row)}} · {{fmtDateTime(row.handledAt)}} <span v-if="row.handledById">· #{{row.handledById}}</span> <span v-if="row.interviewId">{{t('res.interview')}} {{row.interviewId}}</span></template>
      </template></el-table-column>
    </el-table>
    <el-drawer v-model="verify" :title="selected && [selected.student.name,selected.student.studentNo,selected.month].join(' · ')" size="min(800px,100%)" destroy-on-close :close-on-click-modal="false" @closed="load(data?.page)">
      <template v-if="selected">
        <strong>{{t('res.triggerRate')}} {{rate(selected.rate)}} → {{t('res.currentRate')}} {{rate(selected.currentRate)}}</strong>
        <CaseMonths :row="selected" @open="m => detail?.missing(m)" />
        <p v-if="selected.reopened">{{recordText(selected)}} · {{fmtDateTime(selected.handledAt)}}</p>
        <p v-if="held(selected)">{{t('rollcall.held')}} · {{fmtDateTime(selected.heldAt)}}</p>
        <p v-if="selected.releasedAt">{{t('rollcall.released')}} · {{fmtDateTime(selected.releasedAt)}} {{selected.releaseReason}}</p>
        <el-button v-if="selected.canResend && !auth.me?.readOnly" :loading="saving" @click="release(true)">{{t('rollcall.resend')}}</el-button>
        <template v-if="selected.status==='OPEN' && !auth.me?.readOnly">
          <div v-if="held(selected)" class="toolbar">
            <el-input v-model="reason" :placeholder="t('rollcall.reason')" maxlength="2000" type="textarea" />
            <el-button :disabled="!reason.trim()" :loading="saving" @click="release()">{{t('rollcall.release')}}</el-button>
          </div>
          <p>{{t('res.record')}}</p>
          <el-input type="textarea" v-model="record" :rows="4" maxlength="4000" />
          <p>{{t('res.interview')}} <el-input-number v-model="interviewId" :min="1" :precision="0" :controls="false" /></p>
        </template>
        <Detail ref="detail" :key="selected.id" :student-id="selected.studentId" :focus-month="selected.month" :open-month="openMonth" @attendance="refresh([selected])" />
      </template>
      <template #footer><el-button v-if="selected?.status==='OPEN' && !auth.me?.readOnly" type="primary" size="large" :disabled="!record.trim()" :loading="saving" @click="close">{{t('res.saveCase')}}</el-button></template>
    </el-drawer>
    <el-pagination :total="data?.total??0" :current-page="data?.page" :page-size="20" :pager-count="5" :layout="mobile?'prev,pager,next':'total,prev,pager,next'" @current-change="load" />

  </div></div>
</template>
<style scoped>
.el-radio-group{margin-bottom:14px}.el-pagination{margin-top:14px;justify-content:flex-end;flex-wrap:wrap}
</style>
