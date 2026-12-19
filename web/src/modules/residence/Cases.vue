<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { api, type Paged } from '@/api/http'
import { fmtDateTime } from '@/utils/time'
const { t } = useI18n(), status = ref('OPEN'), data = ref<Paged<Record<string, unknown>>>(), open = ref(false), id = ref(0), record = ref(''), interviewId = ref<number>()
async function load(page = 1) { data.value = await api.get('/residence/cases', { page, status: status.value }) }
async function close() { await api.post(`/residence/cases/${id.value}/close`, { record: record.value, interviewId: interviewId.value }); open.value = false; await load() }
onMounted(() => load())
</script>
<template>
  <div class="page-card">
    <h3 class="page-title">{{t('res.cases')}}</h3>
    <el-radio-group v-model="status" @change="load()"><el-radio-button v-for="k in ['OPEN','CLOSED']" :key="k" :value="k">{{t('res.'+k)}}</el-radio-button></el-radio-group>
    <el-table :data="data?.items">
      <el-table-column prop="student.studentNo" :label="t('auth.studentNo')" />
      <el-table-column prop="student.name" :label="t('profile.name')" />
      <el-table-column prop="month" :label="t('report.preview.period')" />
      <el-table-column :label="t('learning.profile.rate')"><template #default="{ row }: any">{{row.rate.toFixed(1)}}%</template></el-table-column>
      <el-table-column :label="t('res.record')" min-width="200"><template #default="{ row }: any">
        <el-button v-if="row.status==='OPEN'" type="primary" link @click="id=row.id;record='';interviewId=undefined;open=true">{{t('res.record')}}</el-button>
        <template v-else>{{row.record}} · {{fmtDateTime(row.handledAt)}} · #{{row.handledById}} <span v-if="row.interviewId">{{t('res.interview')}} {{row.interviewId}}</span></template>
      </template></el-table-column>
    </el-table>
    <el-pagination :total="data?.total??0" :current-page="data?.page" :page-size="20" layout="total,prev,pager,next" @current-change="load" />
    <el-dialog v-model="open" :title="t('res.record')" width="min(500px,95vw)"><el-input type="textarea" v-model="record" :rows="5" maxlength="4000" /><p>{{t('res.interview')}} <el-input-number v-model="interviewId" :min="1" /></p>
      <template #footer><el-button @click="open=false">{{t('common.cancel')}}</el-button><el-button type="primary" :disabled="!record.trim()" @click="close">{{t('common.submit')}}</el-button></template>
    </el-dialog>
  </div>
</template>
