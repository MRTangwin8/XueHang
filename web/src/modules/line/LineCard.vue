<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@/api/http'
import { fmtDateTime } from '@/utils/time'
import { useDialogWidth } from '@/utils/format'
import QrCode from '@/modules/learning/components/QrCode.vue'

const { t } = useI18n()
const width = useDialogWidth('420px')
const me = ref<{ enabled: boolean; readOnly: boolean; bound: boolean; boundAt: string; friendUrl: string | null }>()
const visible = ref(false), busy = ref(false), code = ref(''), remaining = ref(0)
const countdown = computed(() => `${Math.floor(remaining.value / 60)}:${String(remaining.value % 60).padStart(2, '0')}`)
const chat = computed(() => me.value?.friendUrl?.replace('/ti/p/', '/oaMessage/') + '/?' + encodeURIComponent(code.value))
let expires = 0
async function load(poll = false) {
  const data = await api.get<NonNullable<typeof me.value>>('/line/me', {}, { silent: poll })
  if (poll && !visible.value) return
  me.value = data
  if (poll && (data.bound || !data.enabled)) {
    visible.value = false
    if (data.bound) ElMessage.success(t('line.bound'))
  }
}
onMounted(() => load())
function tick() { remaining.value = Math.max(0, Math.ceil((expires - Date.now()) / 1000)) }
watch(visible, (open, _, cleanup) => {
  if (!open) return
  let pending = false
  const timer = setInterval(tick, 1000)
  const poll = setInterval(async () => {
    if (pending || !remaining.value) return
    pending = true
    try { await load(true) } catch { /* 网络恢复后继续 */ } finally { pending = false }
  }, 3000)
  cleanup(() => { clearInterval(timer); clearInterval(poll) })
})
async function bind() {
  busy.value = true
  try {
    const result = await api.post<{ code: string; expiresAt: string }>('/line/me/code')
    code.value = result.code
    expires = Date.parse(result.expiresAt)
    tick()
    visible.value = true
  } finally { busy.value = false }
}
async function unbind() {
  if (!await ElMessageBox.confirm(t('line.confirm'), t('line.unbind')).catch(() => false)) return
  await api.delete('/line/me')
  await load()
}
</script>
<template>
  <div v-if="me && (me.enabled || me.bound)" class="page-card line-card">
    <h3 class="page-title">{{ t('line.title') }}</h3>
    <template v-if="me.bound">
      <el-tag type="success">{{ t('line.bound') }}</el-tag>
      <p>{{ t('line.time') }} · {{ fmtDateTime(me.boundAt) }}</p>
      <el-button v-if="!me.readOnly" @click="unbind">{{ t('line.unbind') }}</el-button>
    </template>
    <template v-else-if="me.enabled">
      <p>{{ t('line.intro') }}</p>
      <el-button v-if="!me.readOnly" type="primary" :loading="busy" @click="bind">{{ t('line.bind') }}</el-button>
    </template>
    <el-dialog v-model="visible" :title="t('line.bind')" :width="width" append-to-body destroy-on-close>
      <div class="binding">
        <span>{{ t(me.friendUrl ? 'line.guide' : 'line.manual') }}</span>
        <template v-if="me.friendUrl">
          <QrCode :value="me.friendUrl" :size="168" />
          <el-link :href="me.friendUrl" type="primary" target="_blank" rel="noopener">{{ t('line.friend') }}</el-link>
        </template>
        <template v-if="remaining">
          <strong>{{ code }}</strong>
          <span>{{ t('line.remain', { time: countdown }) }}</span>
          <a v-if="me.friendUrl" class="el-button el-button--primary" :href="chat">{{ t('line.open') }}</a>
        </template>
        <template v-else>
          <span>{{ t('line.expired') }}</span>
          <el-button :loading="busy" @click="bind">{{ t('line.renew') }}</el-button>
        </template>
      </div>
    </el-dialog>
  </div>
</template>
<style scoped>
.line-card { max-width: 520px; }
.binding { display: grid; gap: 12px; justify-items: center; text-align: center; line-height: 1.6; }
.binding strong { font: bold 26px monospace; letter-spacing: .12em; user-select: all; }
</style>
