<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { registration, type Choice, type Summary } from '../registration'
import { useTerms } from '../useAcademic'
import TermSelect from '../components/TermSelect.vue'
import ChoiceList from '../components/ChoiceList.vue'
import PhaseInfo from '../components/PhaseInfo.vue'
import Timetable from '../views/Timetable.vue'

const { t } = useI18n()
const { term, termId, terms } = useTerms(true)
const data = ref<Summary>(), busy = ref(false)
let revision = 0
async function load() {
  const id = termId.value
  const version = ++revision
  data.value = undefined
  if (!id) return
  busy.value = true
  try {
    const result = await registration.summary(id)
    if (revision === version) data.value = result
  } finally { if (revision === version) busy.value = false }
}
watch(termId, load)
async function drop(row: Choice) {
  if (busy.value || !await ElMessageBox.confirm(t('academic.reg.dropConfirm', { name: row.name }), t('common.confirmTitle'), { type: 'warning' }).catch(() => false)) return
  busy.value = true
  try { await registration.drop(row.sectionId); ElMessage.success(t('academic.reg.status.DROPPED')) }
  finally { await load() }
}
</script>
<template>
  <div class="page" v-loading="busy">
    <div class="page-card">
      <h3 class="page-title">{{ t('academic.reg.mine') }}</h3>
      <div class="toolbar">
        <TermSelect v-model="termId" :terms="terms" />
        <el-button icon="Refresh" :aria-label="t('common.refresh')" @click="load" />
        <span class="spacer" />
        <router-link v-if="term && data?.student.status==='ENROLLED'" :to="{ path: '/portal/academic/syllabus', query: { termId } }">
          <el-button type="primary" icon="Reading">{{ t('academic.syllabus') }} · {{ t('academic.reg.apply') }}</el-button>
        </router-link>
      </div>
      <el-empty v-if="!term" :description="t('academic.noTerm')" />
      <template v-else-if="data">
        <PhaseInfo :term="term" :phase="data.phase" />
        <ChoiceList :data="data" :can-drop="data.student.status==='ENROLLED' && data.phase !== 'CLOSED'" @drop="drop" />
      </template>
    </div>
    <Timetable v-if="term && data" portal preview />
  </div>
</template>
