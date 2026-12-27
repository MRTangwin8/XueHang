<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import DictTag from '@/components/DictTag.vue'
import { useAuth } from '@/stores/auth'
import { fmtDate } from '@/utils/time'
import { useDialogWidth } from '@/utils/format'
import { admissions, label, milestones, tiers, statuses, type Guide, type Target } from './api'

const props = defineProps<{studentId?:number; portal?:boolean}>()
const emit = defineEmits<{changed:[]}>()
const { t } = useI18n(), auth = useAuth(), width = useDialogWidth('620px')
const editable = computed(() => !props.portal && !auth.me?.readOnly && !!props.studentId)
const rows = ref<Target[]>([]), guides = ref<Guide[]>([]), draft = ref<Target>()
const profile = ref<Awaited<ReturnType<typeof admissions.profile>>>()
const failed = ref(false)
let seq = 0
const busy = ref(false), open = ref(false), loading = ref(false)
async function load() {
  const key = ++seq
  loading.value = true; failed.value = false
  try {
    if (props.portal) {
      const mine = await admissions.mine()
      if (key === seq) rows.value = mine
    } else if (props.studentId) {
      const result = await admissions.profile(props.studentId)
      if (key === seq) { profile.value = result; rows.value = result.targets }
    }
  } catch { if (key === seq) failed.value = true }
  finally { if (key === seq) loading.value = false }
}
onMounted(load)
function parts(scores:string|null) {
  if (!scores) return ''
  try { return Object.entries(JSON.parse(scores)).map(([k,v]) => `${k}: ${v}`).join(' / ') } catch { return '' }
}
const guideYear = ref<number>()
let searchId = 0, keyword = ''
async function searchGuides(q: string) {
  keyword = q
  const id = ++searchId
  const result = await admissions.guides(q, guideYear.value, '0')
  if (id === searchId) guides.value = result.filter(g => !rows.value.some(r => r.guide.id === g.id))
}
async function edit(row?:Target) {
  if (!row) { guideYear.value = undefined; await searchGuides('') }
  draft.value = row ? {...row, completed:[...row.completed], internal:row.internal ?? '', feedback:row.feedback ?? ''} : undefined
  open.value = true
}
function choose(id:number) {
  const guide = guides.value.find(g => g.id === id)
  if (guide) draft.value = {id:0, version:0, guide, tier:'MATCH', status:'PREPARING', completed:[], feedback:'', internal:''}
}
async function save() {
  if (!draft.value || !props.studentId || busy.value) return
  busy.value = true
  try {
    await admissions.save(props.studentId,draft.value)
    ElMessage.success(t('common.saved')); open.value = false; emit('changed'); await load()
  } finally { busy.value = false }
}
</script>
<template>
  <div :class="{page:portal}"><section v-loading="loading" :class="{'page-card':portal}">
    <div class="toolbar">
      <strong>{{ t(portal ? 'admission.mine' : 'admission.plan') }} · {{ rows.length }}</strong>
      <el-button v-if="editable" type="primary" @click="edit()">{{ t('admission.addTarget') }}</el-button>
      <el-button icon="Refresh" :aria-label="t('common.search')" @click="load" />
    </div>
    <el-collapse v-if="profile">
      <el-collapse-item :title="t('admission.profile')">
        <p v-for="(e,i) in profile.exams" :key="i">{{ fmtDate(e.examDate) }} · {{ e.examType }} {{ e.level }} {{ e.score }}　{{ parts(e.scores) }}</p>
        <p v-for="(a,i) in profile.admissions" :key="i">{{ t('admission.PASSED') }} · {{ a.university }} {{ a.faculty }} {{ fmtDate(a.admittedAt) }}</p>
        <p v-for="(r,i) in profile.interviewRecords" :key="i">{{ fmtDate(r.heldAt) }} · {{ r.guidance }} {{ r.nextAction }}</p>
        <p v-for="(d,i) in profile.documents" :key="i">{{ d.title }} <DictTag dict="docStatuses" :value="d.status" /></p>
      </el-collapse-item>
    </el-collapse>
    <p v-if="failed">{{ t('service.text.couldNotLoadTheListPleaseTryAgain') }}</p>
    <el-empty v-else-if="!loading && !rows.length" :description="t(portal?'common.noData':'admission.emptyPlan')" />
    <article v-for="row in rows" :key="row.id">
      <div class="toolbar"><strong>{{ label(row.guide) }}</strong>
        <el-tag>{{ t('admission.'+row.tier) }}</el-tag>
        <el-tag :type="row.status==='PASSED'?'success':'info'">{{ t('admission.'+row.status) }}</el-tag>
        <el-button v-if="editable" link type="primary" @click="edit(row)">{{ t('common.edit') }}</el-button>
      </div>
      <el-link v-if="row.guide.url" :href="row.guide.url" target="_blank" rel="noopener noreferrer" type="primary">{{ t('admission.url') }}</el-link>
      <p v-if="row.guide.conditions">{{ row.guide.conditions }}</p>
      <div class="dates"><template v-for="key in milestones" :key="key">
        <span v-if="row.guide[key]" :class="{deadline:key==='deadline'}">{{ t('admission.'+key) }} <b>{{ row.guide[key] }}</b></span>
      </template></div>
      <div v-if="row.guide.materials.length" class="toolbar">{{ t('admission.materials') }} {{ row.completed.length }}/{{ row.guide.materials.length }}
        <el-tag v-for="m in row.guide.materials" :key="m" :type="row.completed.includes(m)?'success':'info'">{{ row.completed.includes(m)?'✓':'○' }} {{ m }}</el-tag>
      </div>
      <p v-if="row.feedback"><b>{{ t('admission.feedback') }}</b> · {{ row.feedback }}</p>
      <p v-if="!portal && row.internal" class="private"><b>{{ t('admission.internal') }}</b> · {{ row.internal }}</p>
    </article>
    <el-dialog v-if="editable" v-model="open" :width="width" :title="t('admission.plan')" append-to-body>
      <el-form label-position="top">
        <strong v-if="draft?.id">{{ label(draft.guide) }}</strong>
        <el-input-number v-else v-model="guideYear" :min="2000" :max="2100" :placeholder="t('admission.year')" @change="searchGuides(keyword)" />
        <el-select v-if="!draft?.id" filterable remote :remote-method="searchGuides" :model-value="draft?.guide.id" :placeholder="t('admission.guides')" @change="choose">
          <el-option v-if="draft && !guides.some(g => g.id === draft?.guide.id)" :value="draft.guide.id" :label="label(draft.guide)" />
          <el-option v-for="g in guides" :key="g.id" :label="label(g)" :value="g.id" />
        </el-select>
        <template v-if="draft">
          <el-form-item :label="t('admission.tier')"><el-radio-group v-model="draft.tier"><el-radio v-for="v in tiers" :key="v" :value="v">{{ t('admission.'+v) }}</el-radio></el-radio-group></el-form-item>
          <el-form-item :label="t('admission.status')"><el-select v-model="draft.status"><el-option v-for="v in statuses" :key="v" :value="v" :label="t('admission.'+v)" /></el-select></el-form-item>
          <el-form-item :label="t('admission.materials')"><el-checkbox-group v-model="draft.completed"><el-checkbox v-for="m in draft.guide.materials" :key="m" :value="m">{{ m }}</el-checkbox></el-checkbox-group></el-form-item>
          <el-form-item :label="t('admission.feedback')"><el-input v-model="draft.feedback" type="textarea" :rows="3" maxlength="3000" /></el-form-item>
          <el-form-item :label="t('admission.internal')"><el-input v-model="draft.internal" type="textarea" :rows="3" maxlength="3000" /></el-form-item>
        </template>
      </el-form>
      <template #footer><el-button @click="open=false">{{ t('common.cancel') }}</el-button><el-button type="primary" :disabled="!draft" :loading="busy" @click="save">{{ t('common.save') }}</el-button></template>
    </el-dialog>
  </section></div>
</template>
<style scoped>
article{border-bottom:1px solid var(--el-border-color);padding:18px 0;overflow-wrap:anywhere}
p{white-space:pre-wrap}.private{color:var(--el-color-warning-dark-2)}
.dates{display:flex;flex-wrap:wrap;gap:12px;margin:12px 0}.dates span{padding:8px;background:var(--el-fill-color-light);border-radius:6px}.dates b{display:block}.deadline{color:var(--el-color-danger)}
</style>
