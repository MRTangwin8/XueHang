<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import BrandLogo from '@/components/BrandLogo.vue'
import LangSwitcher from '@/components/LangSwitcher.vue'
import { roles, useDemo } from '@/utils/demo'
import FullNotice from './FullNotice.vue'

const { t } = useI18n()
const route = useRoute()
const { status, busy, full, fallback, failed, loading, load, enter } = useDemo()
const active = computed(() => status.value?.active && status.value.role)
const icons = { admin: 'School', office: 'Calendar', sales: 'ChatLineRound', teacher: 'Reading', affairs: 'Files', student: 'Notebook' }
const steps = computed(() => [
  t('demo.assign', { menu: `${t('menu.teacher')} → ${t('tabs.homework')} → ${t('homework.form.newTitle')}` }),
  t('demo.submit', { menu: t('homework.menu.portal'), mobile: t('service.tabs.homework') }),
  t('demo.grade', { menu: `${t('menu.teacher')} → ${t('tabs.homework')} → ${t('homework.menu.todo')}`, action: t('homework.roster.grade') }),
])
onMounted(load)
</script>

<template>
  <main class="demo">
    <header><BrandLogo /><strong>{{ t('demo.title') }}</strong><LangSwitcher /></header>
    <el-alert v-if="route.query.expired === '1'" type="info" :title="t('demo.expired')" :closable="false" />
    <div v-if="active" class="resume">
      <el-button type="primary" :loading="busy === active" :disabled="!!busy" @click="enter(active)">
        {{ t('demo.resume', { role: t(`demo.role.${active}`) }) }}
      </el-button>
      <el-button :disabled="!!busy" @click="enter(active, true)">{{ t('demo.reset') }}</el-button>
    </div>
    <h1>{{ t('demo.intro') }}</h1>
    <p class="about">{{ t('demo.about') }}</p>
    <ul>
      <li>{{ t('demo.direct') }}</li>
      <li>{{ t('demo.private') }}</li>
      <li v-if="status">{{ t('demo.idle', { n: status.idleMinutes, max: status.maxMinutes }) }}</li>
    </ul>
    <p>{{ t('demo.privacy') }}</p>
    <div v-if="busy || loading" role="status">{{ t(busy ? 'demo.preparing' : 'common.loading') }}</div>
    <FullNotice v-else-if="full" :fallback="fallback" @retry="load" />
    <div v-else-if="failed" role="alert">{{ t('demo.failed') }} <el-button link type="primary" @click="load">{{ t('demo.retry') }}</el-button></div>
    <div class="roles" :aria-busy="!!busy">
      <button v-for="r in roles" :key="r" :disabled="!!busy || !status || (full && !active)" @click="enter(r)">
        <el-icon :size="22"><component :is="icons[r]" /></el-icon>
        <strong>{{ t(`demo.role.${r}`) }}</strong>
        <el-icon v-if="busy === r" class="is-loading"><Loading /></el-icon>
        <el-icon v-else><Right /></el-icon>
        <span>{{ t(`demo.try.${r}`) }}</span>
      </button>
    </div>
    <section>
      <h2>{{ t('demo.tour') }}</h2>
      <ol><li v-for="step in steps" :key="step">{{ step }}</li></ol>
    </section>
  </main>
</template>

<style scoped>
.demo { max-width: 1024px; padding: 24px 24px 48px; margin: auto; line-height: 1.6; overflow-wrap: anywhere; }
header, .resume, ul { display: flex; align-items: center; gap: 8px 16px; }
header { margin-bottom: 32px; }
header strong { margin-right: auto; color: var(--xh-primary); }
header :deep(.name) { color: var(--xh-text); }
header :deep(.lang-btn) { background: var(--xh-card); color: var(--xh-text); }
.resume, ul { flex-wrap: wrap; }
.resume { margin-top: 14px; }
.resume .el-button { margin: 0; height: auto; min-height: 36px; white-space: normal; line-height: 1.4; }
h1 { font-size: clamp(22px, 3vw, 30px); line-height: 1.35; margin: 20px 0 14px; }
ul, ol { margin: 0; padding-left: 18px; }
ul { column-gap: 34px; }
li::marker { color: var(--xh-primary); font-weight: 600; }
p, .roles button span { color: var(--xh-text-2); }
p { margin: 8px 0 16px; font-size: 13px; }
.about { font-size: 15px; margin: 0 0 14px; }
.roles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin: 18px 0 24px; }
.roles button, section { background: var(--xh-card); border: 1px solid var(--xh-border); border-radius: var(--xh-radius); padding: 20px; box-shadow: var(--xh-shadow); }
.roles button { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 8px 12px; cursor: pointer; text-align: left; color: var(--xh-text); font: inherit; }
.roles button:enabled:hover, .roles button:focus-visible { border-color: var(--xh-primary); }
.roles button:disabled { cursor: default; opacity: .6; }
.roles button strong, h2 { font-size: 17px; }
.roles button span { grid-column: 1 / -1; align-self: start; }
.el-icon { color: var(--xh-primary); }
h2 { margin: 0 0 10px; }
ol li + li { margin-top: 6px; }
@media (max-width: 800px) { .roles { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) {
  .demo { padding: 16px; }
  header { margin-bottom: 18px; gap: 10px; }
  ul { display: block; }
  .roles { grid-template-columns: 1fr; gap: 10px; }
  .roles button, section { padding: 14px; }
  .roles button { row-gap: 3px; }
}
</style>
