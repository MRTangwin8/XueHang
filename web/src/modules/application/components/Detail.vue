<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { fmtDateTime } from '@/utils/time'
import { applications, colors, stepName, type Action, type Attachment, type Detail } from '../api'
import Apply from './Apply.vue'
import Answers from './Answers.vue'
import Attachments from './Attachments.vue'

const props = defineProps<{ row: Detail; portal: boolean }>()
const emit = defineEmits<{ changed: [id: number] }>()
const { t } = useI18n()
const edit = ref(false)
const busy = ref(false)
const uploading = ref(false)
const files = ref<Attachment[]>([])
const note = ref('')
const actions = computed<Action[]>(() => {
  const r = props.row
  if (props.portal && r.canCancel) return ['CANCEL']
  if (r.canReturn) return ['RETURN']
  if (r.canReassign) return ['REASSIGN']
  if (r.canReview) return ['REJECT', 'RETURN', 'APPROVE']
  return r.canFinish ? ['DONE'] : []
})
async function act(action: Action) {
  if (busy.value || uploading.value) return
  if ((action === 'REJECT' || action === 'RETURN') && !note.value.trim()) return ElMessage.warning(t('application.reason'))
  busy.value = true
  try {
    const confirm = t('application.confirm', { action: t('application.actions.' + action) })
    if (!await ElMessageBox.confirm(confirm, t('common.confirmTitle')).catch(() => false)) return
    if (action === 'CANCEL') await applications.cancel(props.row)
    else if (action === 'REASSIGN') await applications.reassign(props.row)
    else await applications.review(props.row, action, note.value, files.value)
    emit('changed', props.row.id)
    ElMessage.success(t('common.operationSuccess'))
  } finally { busy.value = false }
}
</script>

<template>
  <Apply v-if="edit" :row="row" @cancel="edit = false" @saved="emit('changed', $event)" />
  <section v-else class="detail">
    <div class="info">
      <el-tag :type="colors[row.status]">{{ t('application.status.' + row.status) }}</el-tag>
      <span v-if="row.status === 'SUBMITTED'">{{ stepName(row.step) }}</span>
      <span v-if="!portal">{{ row.student.name }} · {{ row.student.studentNo }}</span>
      <span class="muted">{{ t('application.version', { n: row.version }) }}</span>
    </div>
    <Answers :preset="row.preset" :fields="row.form.fields" :value="row" />
    <div v-if="row.status === 'DONE'" class="result">
      <strong>{{ t('application.result') }}</strong>
      <p v-if="portal && row.showCertificate">{{ t('application.issued') }} · <router-link to="/portal/academic/certificates">{{ t('reg.mine') }}</router-link></p>
      <p v-if="row.resultNote">{{ row.resultNote }}</p>
      <div v-for="f in row.resultFiles" :key="f.url"><el-link type="primary" :href="f.url" :download="f.name" icon="Download">{{ f.name }}</el-link></div>
    </div>
    <template v-if="!portal && row.awaitIssue">
      <el-button v-if="row.canIssue" type="primary" @click="$router.push({ path: '/academic/certificates', query: { applicationId: row.id } })">{{ t('application.issue') }}</el-button>
      <p v-else>{{ t('application.awaitIssue') }}</p>
    </template>
    <el-alert v-if="!portal && ['LEAVE', 'RESUME', 'WITHDRAW'].includes(row.preset ?? '')" :title="t('application.manualHint')" type="warning" :closable="false" />
    <p v-if="row.canReassign">{{ t('application.reassignHint') }}</p>
    <el-form v-if="row.canReview || row.canFinish || row.canReturn" label-position="top" :disabled="busy">
      <el-form-item :label="t(row.canFinish ? 'application.result' : 'application.note')">
        <el-input v-model="note" type="textarea" :rows="3" maxlength="3000" />
      </el-form-item>
      <el-form-item v-if="row.canFinish" :label="t('application.resultFiles')">
        <Attachments v-model="files" v-model:uploading="uploading" :result-id="row.id" :disabled="busy" />
      </el-form-item>
    </el-form>
    <div class="toolbar">
      <el-button v-for="actName in actions" :key="actName" :type="actName === 'REJECT' || actName === 'CANCEL' ? 'danger' : actName === 'RETURN' ? 'warning' : 'primary'"
        :plain="actName !== 'APPROVE' && actName !== 'DONE'" :disabled="busy || uploading" @click="act(actName)">{{ t('application.actions.' + actName) }}</el-button>
      <el-button v-if="portal && row.canResubmit" type="primary" :disabled="busy" @click="edit = true">{{ t('application.actions.RESUBMIT') }}</el-button>
    </div>
    <h3 class="page-title">{{ t('application.history') }}</h3>
    <el-timeline>
      <el-timeline-item v-for="entry in row.logs" :key="entry.id" :timestamp="fmtDateTime(entry.createdAt)" placement="top">
        <strong>{{ t('application.actions.' + entry.action) }}</strong>
        <span v-if="entry.actor"> · {{ entry.actor }}</span>
        <span v-if="['APPROVE', 'REJECT', 'RETURN'].includes(entry.action)" class="muted"> · {{ stepName(entry.step) }}</span>
        <p v-if="entry.note && entry.action !== 'DONE'">{{ entry.note }}</p>
        <details v-if="entry.previous">
          <summary>{{ t('application.previous') }} · {{ t('application.version', { n: entry.previous.version }) }}</summary>
          <Answers :preset="row.preset" :fields="row.form.fields" :value="entry.previous" />
        </details>
      </el-timeline-item>
    </el-timeline>
  </section>
</template>

<style scoped>
.detail { line-height: 1.6; overflow-wrap: anywhere; }
.info { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.el-timeline { padding-left: 6px; margin: 16px 0 0; }
p { margin: 6px 0; white-space: pre-wrap; }
summary { cursor: pointer; color: var(--xh-primary); }
.el-form, .page-title { margin-top: 16px; }
.result { margin-top: 16px; padding: 12px; border-left: 3px solid var(--xh-teal); background: var(--xh-bg); }
.toolbar { justify-content: flex-end; margin-top: 10px; }
.toolbar .el-button { margin: 0; }
</style>
