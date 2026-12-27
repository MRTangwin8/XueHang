<script setup lang="ts">
/** 学生端首页 · 待补课板块：只显示待办，最多 3 条；没有待办时不显示整个板块 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import DictTag from '@/components/DictTag.vue'
import { fmtMonthDay, fmtTime } from '@/utils/time'
import { makeupApi, type PortalMakeupRow } from '../api'

const { t } = useI18n()
const items = ref<PortalMakeupRow[]>([])
const shown = computed(() => items.value.slice(0, 3))

onMounted(async () => {
  try {
    items.value = await makeupApi.portalList(false)
  } catch {
    items.value = []
  }
})
</script>

<template>
  <section v-if="items.length" class="page-card">
    <div class="section-head">
      <h3 class="page-title">
        {{ t('makeup.portal.homeTitle') }}
        <el-badge :value="items.length" type="warning" />
      </h3>
      <router-link to="/portal/makeup">{{ t('service.text.more') }}</router-link>
    </div>
    <router-link v-for="r in shown" :key="r.sessionId" :to="`/portal/makeup/${r.sessionId}`" class="list-link">
      <div class="row">
        <b>{{ r.title }}</b>
        <DictTag dict="attendanceStatuses" :value="r.attendanceStatus" />
      </div>
      <div class="meta">
        <template v-if="r.className && r.className.trim() !== r.title.trim()">{{ r.className }} · </template>
        {{ fmtMonthDay(r.startAt) }} {{ fmtTime(r.startAt) }}–{{ fmtTime(r.endAt) }}
        <span class="go">{{ t('makeup.go') }} ›</span>
      </div>
    </router-link>
  </section>
</template>

<style scoped>
.go { color: var(--xh-primary); margin-inline-start: 8px; }
.list-link b { margin-right: 6px; }
</style>
