<script setup lang="ts">
/** 「订阅到日历」：老师和学员把自己的课表接到 Google / Outlook / 苹果日历 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { useDict } from '@/stores/dict'
import { useAuth } from '@/stores/auth'
import { useDialogWidth } from '@/utils/format'
import { fmtDateTime } from '@/utils/time'
import { scheduleApi, type CalendarFeed } from '../api'

defineProps<{ size?: 'small' }>()
const { t } = useI18n()
const dict = useDict()
const auth = useAuth()
const width = useDialogWidth('520px')
const visible = ref(false)
const busy = ref(false)
const feed = ref<CalendarFeed>()

const url = computed(() => feed.value?.path ? location.origin + feed.value.path : '')
const webcal = computed(() => url.value.replace(/^https?:/, 'webcal:'))
const apps = computed(() => [
  { name: 'Google', href: `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal.value)}` },
  { name: 'Outlook.com', href: `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(url.value)}` },
  { name: 'Microsoft 365', href: `https://outlook.office.com/calendar/0/addfromweb?url=${encodeURIComponent(url.value)}` },
])
/** 本机或内网地址：Google、Outlook 的服务器访问不到 */
const local = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[)|\.(local|localhost|lan)$/.test(location.hostname)

async function run(action: () => Promise<CalendarFeed>) {
  busy.value = true
  try { feed.value = await action() } catch { /* 提示已由请求层给出 */ } finally { busy.value = false }
}
function open() {
  visible.value = true
  feed.value = undefined
  void run(scheduleApi.calendar)
}
async function confirmThen(message: string, action: () => Promise<CalendarFeed>) {
  try { await ElMessageBox.confirm(message, t('schedule.calendarFeed.title'), { type: 'warning' }) } catch { return }
  await run(action)
}
async function copy() {
  try { await navigator.clipboard.writeText(url.value); ElMessage.success(t('quiz.detail.copied')) }
  catch { ElMessage.info(t('schedule.calendarFeed.copyManually')) }
}
</script>

<template>
  <template v-if="dict.rules?.calendarFeedEnabled !== false && !auth.me?.readOnly">
    <el-button :size="size" icon="Calendar" @click="open">{{ t('schedule.calendarFeed.title') }}</el-button>
    <el-dialog v-model="visible" :title="t('schedule.calendarFeed.title')" :width="width" append-to-body>
      <div v-loading="busy" class="feed">
        <p>{{ t('schedule.calendarFeed.intro') }}</p>
        <el-button v-if="feed && !url" type="primary" @click="run(scheduleApi.renewCalendar)">{{ t('schedule.calendarFeed.create') }}</el-button>
        <template v-else-if="url">
          <div class="apps">
            <a :href="webcal" class="el-button">{{ t('schedule.calendarFeed.apple') }}</a>
            <a v-for="a in apps" :key="a.name" :href="a.href" target="_blank" rel="noopener noreferrer" class="el-button">{{ a.name }}</a>
          </div>
          <div class="muted">{{ t('schedule.calendarFeed.other') }}</div>
          <el-input :model-value="url" readonly :aria-label="t('schedule.calendarFeed.link')" @focus="($event.target as HTMLInputElement).select()">
            <template #append><el-button icon="CopyDocument" :aria-label="t('schedule.calendarFeed.copy')" :title="t('schedule.calendarFeed.copy')" @click="copy" /></template>
          </el-input>
          <el-alert v-if="local" type="warning" :closable="false" show-icon :title="t('schedule.calendarFeed.local')" />
          <ul class="muted">
            <li>{{ t('schedule.calendarFeed.delay') }}</li>
            <li>{{ t('schedule.calendarFeed.private') }}</li>
          </ul>
          <div class="foot">
            <span class="muted">{{ feed?.lastUsedAt ? t('schedule.calendarFeed.used', { time: fmtDateTime(feed.lastUsedAt) }) : t('schedule.calendarFeed.unused') }}</span>
            <el-button link type="primary" @click="confirmThen(t('schedule.calendarFeed.renewConfirm'), scheduleApi.renewCalendar)">{{ t('schedule.calendarFeed.renew') }}</el-button>
            <el-button link type="danger" @click="confirmThen(t('schedule.calendarFeed.offConfirm'), scheduleApi.stopCalendar)">{{ t('schedule.calendarFeed.off') }}</el-button>
          </div>
        </template>
      </div>
    </el-dialog>
  </template>
</template>

<style scoped>
.feed { display: grid; gap: 12px; min-height: 90px; justify-items: start; }
.feed > * { max-width: 100%; }
.feed p { margin: 0; line-height: 1.6; }
.feed .el-input, .feed .el-alert, .foot { width: 100%; }
.apps { display: flex; flex-wrap: wrap; gap: 8px; }
.apps .el-button { margin: 0; text-decoration: none; }
ul { margin: 0; padding-left: 18px; line-height: 1.7; }
.foot { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 12px; }
.foot .muted { margin-right: auto; }
.foot .el-button { margin: 0; }
</style>
