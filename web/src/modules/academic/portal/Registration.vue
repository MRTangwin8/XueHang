<script setup lang="ts">
import { ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { dropKey, registration, type Choice, type Summary } from '../registration'
import { useTerms } from '../useAcademic'
import TermSelect from '../components/TermSelect.vue'
import ChoiceList from '../components/ChoiceList.vue'
import PhaseInfo from '../components/PhaseInfo.vue'
import Timetable from '../views/Timetable.vue'

const { t } = useI18n()
const { term, termId, terms, termsReady, termsFailed } = useTerms(true)
const failed = ref(false)
const data = ref<Summary>(), busy = ref(false)
let revision = 0
async function load() {
  const id = termId.value
  const version = ++revision
  failed.value = false; data.value = undefined
  if (!id) return
  busy.value = true
  try {
    const result = await registration.summary(id)
    if (revision === version) data.value = result
  } catch { if (revision === version) failed.value = true } finally { if (revision === version) busy.value = false }
}
watch(termId, load)
async function drop(row: Choice) {
  if (busy.value || !await ElMessageBox.confirm(t(dropKey(row.status) + 'Confirm', { name: row.name }), t('common.confirmTitle'), { type: 'warning' }).catch(() => false)) return
  busy.value = true
  try { await registration.drop(row.sectionId, row); ElMessage.success(t('academic.reg.status.DROPPED')) }
  finally { await load() }
}
</script>
<template>
  <div class="page" v-loading="busy">
    <div class="page-card">
      <div class="page-head" style="align-items:center;margin-bottom:8px"><h3 class="page-title" style="margin:0">{{ t('academic.reg.mine') }}</h3><span class="spacer" />
        <el-button link icon="Refresh" style="margin-left:auto;flex:none;min-width:44px;min-height:44px" :aria-label="t('common.refresh')" @click="load" />
      </div>
      <div class="toolbar">
        <TermSelect v-model="termId" :terms="terms" />
        <router-link v-if="term && data?.student.status==='ENROLLED'" style="margin-left:auto" :to="{ path: '/portal/academic/syllabus', query: { termId } }">
          <el-button style="width:100%;min-height:44px;white-space:normal;height:auto" type="primary" icon="Reading">{{ t('academic.browseCourses') }}</el-button>
        </router-link>
      </div>
      <el-alert v-if="termsFailed || failed" type="error" :closable="false" :title="t('academic.loadFailed')" />
      <el-empty v-else-if="termsReady && !term" :description="t('academic.noTerm')" />
      <template v-else-if="term && data">
        <PhaseInfo :term="term" :phase="data.phase" />
        <ChoiceList :term-name="term.name" :data="data" :can-drop="data.student.status==='ENROLLED' && data.phase !== 'CLOSED'" @drop="drop" />
      </template>
    </div>
    <Timetable v-if="term && data" portal preview :choices="data.rows" />
  </div>
</template>
