<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import TrialDialog from './TrialDialog.vue'
import CustomerDrawer from '@/modules/crm/components/CustomerDrawer.vue'
import FollowTime from '@/modules/crm/components/FollowTime.vue'
import { useAuth } from '@/stores/auth'
import { dayjs, today, tz } from '@/utils/time'
import { useIsMobile } from '@/utils/format'
import { useList } from './list'

interface Customer { timezone: string; id: number; name: string; stage: string; nextFollowAt: string | null; owner: { name: string } }
const { t } = useI18n(), auth = useAuth(), mobile = useIsMobile()
const dialog = ref<InstanceType<typeof TrialDialog>>()
const drawer = ref(false), customerId = ref<number | null>(null)
function follow(id: number) {
  customerId.value = id
  drawer.value = true
}
const trialLabel = (stage: string) => auth.me?.readOnly || ['SIGNED','LOST','ATTENDED'].includes(stage) ? t('crm.messages.viewTrial') : stage === 'BOOKED' ? t('crm.messages.trialResult') : t('ops.book')
const stage = ref(''), calendar = ref(false), month = ref(today().slice(0,7)), day = ref('')
const stages = ['NEW','FOLLOWING','VISITED','BOOKED','ATTENDED','SIGNED','LOST']
const { q, page, loading, result, load } = useList<Customer, {counts: Record<string,number>; days: Record<string,number>; truncated: boolean}>('pipeline', () => ({
  calendar: calendar.value ? '1' : '0',
  stage: !calendar.value && stage.value || undefined, month: calendar.value && month.value || undefined, day: calendar.value && day.value || undefined,
}))
onMounted(() => load())
const dates = computed(() => {
  const first = dayjs.utc(month.value + '-01')
  return Array.from({length:first.daysInMonth()}, (_, i) => first.add(i,'day').format('YYYY-MM-DD'))
})
</script>

<template>
  <div class="page"><div class="page-card" v-loading="loading">
    <div class="toolbar">
      <el-radio-group v-model="calendar" @change="load()"><el-radio-button :value="false">{{ t('ops.pipeline') }}</el-radio-button><el-radio-button :value="true">{{ t('ops.calendar') }}</el-radio-button></el-radio-group>
      <el-input v-model="q" maxlength="100" :placeholder="t('crm.messages.namePhoneWechatQq')" clearable style="width:260px" @keyup.enter="load()" @clear="load()" />
      <el-button @click="load()">{{ t('common.search') }}</el-button>
    </div>
    <div v-if="!calendar" class="stages">
      <button v-for="s in stages" :key="s" :class="{active:stage === s}" @click="stage = stage === s ? '' : s; load()">
        {{ t(`ops.${s}`) }}<strong>{{ result ? result.counts[s] || 0 : '—' }}</strong>
      </button>
    </div>
    <template v-else>
      <div class="toolbar"><el-date-picker v-model="month" type="month" value-format="YYYY-MM" :clearable="false" @change="day = ''; load()" />
        <el-button @click="day = ''; load()">{{ t('common.all') }}</el-button></div>
      <el-alert v-if="result?.truncated" type="warning" :closable="false" :title="t('ops.calendarLimit')" />
      <div class="calendar">
        <span v-for="n in 7" :key="n">{{ tz().isoWeekday(n).format('ddd') }}</span>
        <button v-for="(d,i) in dates" :key="d" :class="{active:day === d, today:d === today()}" :style="i ? {} : {gridColumnStart:dayjs.utc(d).isoWeekday()}" @click="day = day === d ? '' : d; load()">
          {{ i+1 }} <b v-if="result?.days[d]">{{ result.days[d] }}</b>
        </button>
      </div>
    </template>
    <el-button v-if="!loading && !result" @click="load()">{{ t('crm.messages.retryLoad') }}</el-button>
    <el-empty v-else-if="result && !result.items.length" :description="t('crm.messages.noMatchingCustomers')" />
    <div v-else-if="mobile">
      <div v-for="row in result?.items" :key="row.id" class="trial-card">
        <el-button link type="primary" @click="follow(row.id)">{{ row.name }}</el-button> · {{ row.owner?.name }} · {{ t(`ops.${row.stage}`) }}
        <div><FollowTime :date="row.nextFollowAt" :status="row.stage" :zone="row.timezone" /></div>
        <el-button @click="dialog?.show(row)">{{ trialLabel(row.stage) }}</el-button>
      </div>
    </div>
    <el-table v-else-if="result" :data="result?.items ?? []">
      <el-table-column :label="t('crm.messages.customer')" min-width="140"><template #default="{ row }: any"><el-button link type="primary" @click="follow(row.id)">{{ row.name }}</el-button></template></el-table-column>
      <el-table-column :label="t('crm.messages.stage')" min-width="130"><template #default="{ row }: any">{{ t(`ops.${row.stage}`) }}</template></el-table-column>
      <el-table-column prop="owner.name" :label="t('orders.messages.sales')" min-width="110" />
      <el-table-column :label="t('crm.messages.nextFollowUp')" min-width="170"><template #default="{ row }: any"><FollowTime :date="row.nextFollowAt" :status="row.stage" :zone="row.timezone" /></template></el-table-column>
      <el-table-column :label="t('common.operation')" fixed="right" width="120"><template #default="{ row }: any"><el-button link type="primary" @click="dialog?.show(row)">{{ trialLabel(row.stage) }}</el-button></template></el-table-column>
    </el-table>
    <div v-if="result?.total" class="pager">
      <el-pagination background layout="total, prev, pager, next" :pager-count="5" :page-size="20" :total="result.total" :current-page="page" @current-change="load" />
    </div>
    <TrialDialog ref="dialog" @changed="load(page)" @follow="follow" />
    <CustomerDrawer v-model="drawer" :customer-id="customerId" @changed="load(page)" />
  </div></div>
</template>
<style scoped>
.stages,.calendar{display:grid;grid-template-columns:repeat(7,minmax(0,1fr));gap:6px;margin:16px 0;text-align:center}
.stages button,.calendar button{font:inherit;color:inherit;cursor:pointer;background:var(--el-fill-color-light);border:1px solid transparent;border-radius:8px;padding:12px 4px;overflow-wrap:anywhere}
.stages button:hover,.calendar button:hover,.calendar .today{border-color:var(--el-color-primary)}.stages .active,.calendar .active{background:var(--el-color-primary-light-9);color:var(--el-color-primary);border-color:currentColor}
strong{display:block;font-size:19px;margin-top:6px}b{color:var(--el-color-primary);padding:3px}
.trial-card { padding: 12px; border: 1px solid var(--xh-border); border-radius: 12px; margin-bottom: 10px; overflow-wrap: anywhere; }
.trial-card .el-button { min-height: 44px; white-space: normal; height: auto; }
@media(max-width:780px){.stages{grid-template-columns:repeat(3,minmax(0,1fr))}.calendar{gap:2px;font-size:12px}.calendar button{padding:7px 0}.calendar b{display:block}}
</style>
