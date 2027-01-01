<script setup lang="ts">
/** 学生端首页 · 我的课时：各 VIP 课时包的剩余课时 */
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { portalApi, type PortalPackage, type PortalSession } from '@/modules/schedule/api'
import { fmtDateTime } from '@/utils/time'

const { t } = useI18n()
const props = defineProps<{ now: number; confirming?: number }>()
defineEmits<{ confirm: [session: PortalSession] }>()
const packages = ref<PortalPackage[]>([])
const loading = ref(false)
const failed = ref(false)
async function load() {
  loading.value = true
  failed.value = false
  try {
    packages.value = (await portalApi.vip()).packages
  } catch {
    packages.value = []
    failed.value = true
  } finally {
    loading.value = false
  }
}
onMounted(load)
watch(() => props.now, (now, old) => {
  if (packages.value.some(p => p.sessions.some(s => old < Date.parse(s.startAt) && Date.parse(s.startAt) <= now))) void load()
})
const active = computed(() => packages.value.map(p => ({ ...p, pending: p.sessions.filter(s => s.canConfirm) }))
  .filter(p => p.status === 'ACTIVE' || p.pending.length).filter((p, i) => i < 3 || p.pending.length))
const num = (n: number) => Math.round(n * 100) / 100
</script>

<template>
  <section class="page-card">
    <div class="section-head">
      <h3 class="page-title">{{ t('service.text.homeVipHours') }}</h3>
      <router-link to="/portal/vip">{{ t('service.text.more') }}</router-link>
    </div>
    <div v-for="p in active" :key="p.id" class="pkg">
      <div class="row">
        <span class="name">{{ p.name }}</span>
        <b class="remain">{{ t('service.text.homeRemaining', { n: num(p.remaining) }) }}</b>
      </div>
      <el-progress :percentage="p.totalHours ? Math.min(100, Math.round((p.usedHours / p.totalHours) * 100)) : 0" :show-text="false" :stroke-width="6" />
      <div v-if="p.pendingHours" class="meta">{{ t('service.text.homePending', { n: num(p.pendingHours) }) }}</div>
      <div v-for="s in p.pending" :key="s.id" class="row confirmation">
        <span>{{ fmtDateTime(s.startAt) }} · {{ s.title }}</span>
        <el-button type="primary" :loading="confirming === s.id" :disabled="!!confirming" @click="$emit('confirm', s)">{{ t('schedule.confirmHours') }}</el-button>
      </div>
    </div>
    <p v-if="loading" class="meta">{{ t('common.loading') }}</p>
    <el-button v-else-if="failed" link type="primary" @click="load">{{ t('service.text.sectionRetry') }}</el-button>
    <p v-else-if="!active.length" class="meta empty">{{ t('service.text.homeNoVip') }}</p>
  </section>
</template>

<style scoped>
.pkg { padding: 8px 0; overflow-wrap: anywhere; }
.confirmation { flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.confirmation .el-button { max-width: 100%; white-space: normal; height: auto; }
.pkg + .pkg { border-top: 1px solid var(--xh-border); }
.name { font-weight: 600; }
.remain { color: var(--xh-primary); }
.empty { margin: 4px 0; }
</style>
