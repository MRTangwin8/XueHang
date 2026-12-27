<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessageBox } from 'element-plus'
import { useDialogWidth } from '@/utils/format'
import { fmtDateTime } from '@/utils/time'
import { books, pct, type Book } from '../api'

const props = defineProps<{ book: Book }>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const width = useDialogWidth('580px'), open = ref(false), busy = ref(false), studentId = ref(0)
const row = computed(() => props.book.rows.find(r => r.studentId === studentId.value))
const score = ref<number | null>(null), letter = ref(''), reason = ref('')
let updatedAt: string | undefined
function show(id: number) {
  studentId.value = id
  updatedAt = row.value?.updatedAt
  score.value = null
  letter.value = reason.value = ''
  open.value = true
}
async function submit(revokeId?: number) {
  if (revokeId && !await ElMessageBox.confirm(t('gradebook.revokeHint'), t('common.confirmTitle')).catch(() => false)) return
  busy.value = true
  try {
    if (revokeId) await books.revoke(revokeId)
    else await books.adjust(props.book.group.id, { studentId: studentId.value, updatedAt, score: score.value, letter: letter.value.trim() || null, reason: reason.value })
    open.value = false
    emit('saved')
  } finally { busy.value = false }
}
defineExpose({ show })
</script>

<template>
  <el-dialog v-model="open" :title="t('gradebook.adjust') + ' · ' + row?.name" :width="width">
    <template v-if="row">
      <div class="toolbar">
        <span>{{ t('gradebook.computed') }} <b>{{ pct(row.computed) }}</b></span>
        <span>{{ t('gradebook.final') }} <b>{{ pct(row.total) }} {{ row.letter }}</b></span>
      </div>
      <el-form label-position="top">
        <p class="muted">{{ t('gradebook.adjustHint') }}</p>
        <div class="toolbar">
          <el-input-number v-model="score" :min="0" :max="100" :precision="2" :placeholder="t('gradebook.total')" :controls="false" />
          <el-input v-model="letter" maxlength="4" :placeholder="t('gradebook.letter')" style="width: 130px" />
        </div>
        <el-form-item :label="t('gradebook.reason')" required><el-input v-model="reason" type="textarea" maxlength="1000" /></el-form-item>
      </el-form>
      <el-button type="primary" :loading="busy" :disabled="!reason.trim() || (score == null && !letter.trim())" @click="submit()">{{ t('gradebook.saveAdjustment') }}</el-button>
      <el-divider v-if="row.overrides.length">{{ t('gradebook.history') }}</el-divider>
      <div v-for="o in row.overrides" :key="o.id" class="entry">
        <div class="toolbar"><span>{{ fmtDateTime(o.createdAt) }}</span>
          <b>{{ pct(o.computed) }} → {{ o.score == null ? t('gradebook.auto') : pct(o.score) }} {{ o.letter }}</b>
          <el-text v-if="o.revokedAt" type="info">{{ t('gradebook.revoked') }} {{ fmtDateTime(o.revokedAt) }}</el-text>
          <el-button v-else type="danger" link :disabled="busy" @click="submit(o.id)">{{ t('gradebook.revoke') }}</el-button>
        </div>
        <div>{{ o.reason }}</div>
      </div>
    </template>
  </el-dialog>
</template>

<style scoped>
.entry { padding: 12px 0; border-top: 1px solid var(--xh-border); overflow-wrap: anywhere; white-space: pre-wrap; }
</style>
