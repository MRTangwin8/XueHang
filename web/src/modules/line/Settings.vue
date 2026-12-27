<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api, type Paged } from '@/api/http'
import { useDict } from '@/stores/dict'
import { useAuth } from '@/stores/auth'
import { fmtDateTime } from '@/utils/time'
import { useIsMobile } from '@/utils/format'

interface Config {
  versions: Record<string, string>
  enabled: boolean; hasSecret: boolean; hasToken: boolean; kinds: string[]; webhook: string | null
  basicId?: string; displayName?: string; boundCount: number; lastError?: { at: string; code: string }
  quota?: { value?: number; totalUsage?: number; unlimited: boolean }
}
interface Binding { id: number; boundAt: string; user?: { name: string; staffNo: string }; student?: { name: string; studentNo: string } }
const { t } = useI18n(), route = useRoute(), router = useRouter(), auth = useAuth(), mobile = useIsMobile()
const kinds = ['schedule', 'notice', 'study', 'billing', 'residence', 'service', 'work']
const settings = ref<Config>(), secret = ref(''), token = ref(''), busy = ref(false)
const q = ref(String(route.query.q ?? '')), page = ref(Math.max(1, Number(route.query.page) || 1)), result = ref<Paged<Binding>>()
const error = computed(() => {
  const code = settings.value?.lastError?.code
  if (!code) return '—'
  const key: Record<string, string> = { NETWORK: 'network', MONTHLY_LIMIT: 'monthly', 401: 'authError', 403: 'authError', 429: 'limited' }
  return key[code] ? t('line.' + key[code]) : code
})
async function list(p = page.value) {
  page.value = p
  await router.replace({ query: { q: q.value || undefined, page: p > 1 ? p : undefined } })
  result.value = await api.get<Paged<Binding>>('/line/bindings', { page: p, q: q.value })
}
const dict = useDict()
let baseline: Config
function apply(s: Config) {
  baseline = structuredClone(s)
  settings.value = s
}
async function reload() { apply(await api.get<Config>('/line/settings')) }
onMounted(() => Promise.all([reload(), list()]))
async function save(check = false) {
  if (!settings.value) return
  busy.value = true
  try {
    const { enabled, kinds, versions } = settings.value
    apply(await api.put<Config>('/line/settings', {
      versions, enabled: enabled !== baseline.enabled ? enabled : undefined,
      kinds: JSON.stringify(kinds) !== JSON.stringify(baseline.kinds) ? kinds : undefined,
      secret: secret.value || undefined, token: token.value || undefined,
    }))
    secret.value = token.value = ''
    await dict.load(true)
    if (check) {
      try { apply(await api.post<Config>('/line/check')) }
      catch { await reload(); return }
    }
    ElMessage.success(t(check ? 'line.checked' : 'line.saved'))
  } finally { busy.value = false }
}
async function copy() {
  try { await navigator.clipboard.writeText(settings.value!.webhook!); ElMessage.success(t('line.copied')) }
  catch { ElMessage.info(t('line.copyManual')) }
}
async function test() {
  busy.value = true
  try { await api.post('/line/test'); ElMessage.success(t('line.sent')) }
  finally { busy.value = false }
}
async function remove(row: Binding) {
  if (!await ElMessageBox.confirm(t('line.confirm'), row.user?.name ?? row.student?.name).catch(() => false)) return
  await api.delete('/line/bindings/' + row.id)
  await list(result.value?.items.length === 1 && page.value > 1 ? page.value - 1 : page.value)
  if (settings.value) settings.value.boundCount--
}
</script>
<template>
  <div v-if="settings" class="page">
    <div class="columns">
      <el-form class="page-card" label-position="top" :disabled="auth.me?.readOnly || busy" @submit.prevent="save()">
        <h3 class="page-title">{{ t('line.first') }}</h3>
        <p class="muted">{{ t('line.setup') }}</p>
        <el-form-item label="Channel secret"><el-input v-model="secret" type="password" autocomplete="new-password" :placeholder="settings.hasSecret ? t('line.configured') : ''" /></el-form-item>
        <el-form-item label="Channel access token"><el-input v-model="token" type="password" autocomplete="new-password" :placeholder="settings.hasToken ? t('line.configured') : ''" /></el-form-item>
        <el-button @click="save(true)">{{ t('line.check') }}</el-button>
        <h3 class="page-title">{{ t('line.second') }}</h3>
        <template v-if="settings.webhook">
          <p class="muted">{{ t('line.hook') }}</p>
          <el-input :model-value="settings.webhook" readonly><template #append><el-button @click="copy">{{ t('line.copy') }}</el-button></template></el-input>
        </template>
        <el-alert v-else type="warning" :closable="false" :title="t('line.noSite')" />
        <h3 class="page-title">{{ t('line.third') }}</h3>
        <el-checkbox-group v-model="settings.kinds"><el-checkbox v-for="kind in kinds" :key="kind" :value="kind">{{ t('line.kinds.' + kind) }}</el-checkbox></el-checkbox-group>
        <p class="muted">{{ t('line.privacy') }}</p>
        <div class="toolbar">
          <el-switch v-model="settings.enabled" :disabled="!settings.webhook && !settings.enabled" :active-text="t('line.enabled')" />
          <span class="spacer" /><el-button type="primary" native-type="submit">{{ t('common.save') }}</el-button>
        </div>
      </el-form>
      <aside class="page-card">
        <h3 class="page-title">{{ t('line.status') }}</h3>
        <dl>
          <dt>{{ t('line.account') }}</dt><dd>{{ settings.displayName || '—' }} {{ settings.basicId }}</dd>
          <dt>{{ t('line.usage') }}</dt><dd>{{ settings.quota?.totalUsage ?? '—' }} / {{ settings.quota?.unlimited ? t('line.unlimited') : settings.quota?.value ?? '—' }}</dd>
          <dt>{{ t('line.error') }}</dt><dd>{{ error }} <small v-if="settings.lastError">{{ fmtDateTime(settings.lastError.at) }}</small></dd>
          <dt>{{ t('line.count') }}</dt><dd>{{ settings.boundCount }}</dd>
        </dl>
        <el-button v-if="!auth.me?.readOnly" :disabled="busy || !settings.enabled" @click="test">{{ t('line.test') }}</el-button>
        <p class="muted">{{ t('line.testHint') }}</p>
      </aside>
    </div>
    <div class="page-card">
      <h3 class="page-title">{{ t('line.list') }}</h3>
      <div class="toolbar"><el-input v-model="q" clearable :placeholder="t('line.search')" style="max-width:260px" @clear="list(1)" @keyup.enter="list(1)" /><el-button @click="list(1)">{{ t('common.search') }}</el-button></div>
      <el-table :data="result?.items ?? []">
        <el-table-column :label="t('line.person')"><template #default="{ row }: any">{{ row.user?.name ?? row.student?.name }}</template></el-table-column>
        <el-table-column :label="t('line.no')"><template #default="{ row }: any">{{ row.user?.staffNo ?? row.student?.studentNo }}</template></el-table-column>
        <el-table-column v-if="!mobile" :label="t('line.time')"><template #default="{ row }: any">{{ fmtDateTime(row.boundAt) }}</template></el-table-column>
        <el-table-column v-if="!auth.me?.readOnly" width="80"><template #default="{ row }: any"><el-button link type="danger" @click="remove(row)">{{ t('line.unbind') }}</el-button></template></el-table-column>
      </el-table>
      <div class="pager"><el-pagination :current-page="page" :page-size="20" :total="result?.total ?? 0" layout="prev, pager, next" @current-change="list" /></div>
    </div>
  </div>
</template>
<style scoped>
.columns { display: grid; grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr); gap: 16px; align-items: start; }
h3:not(:first-child) { margin-top: 24px; padding-top: 20px; border-top: 1px solid var(--xh-border); }
dt, small { color: var(--xh-text-2); }
dd { margin: 5px 0 18px; overflow-wrap: anywhere; font-weight: 600; }
@media (max-width: 800px) { .columns { grid-template-columns: minmax(0, 1fr); } }
</style>
