<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { currentRole, roles, useDemo, type DemoRole } from '@/utils/demo'
import FullNotice from './FullNotice.vue'

const { t } = useI18n()
const { status, busy, full, fallback, failed, load, enter } = useDemo()
const role = computed(() => currentRole ?? status.value?.role)
onMounted(load)
</script>

<template>
  <div class="demo-bar">
    <span>{{ t('demo.title') }}<template v-if="role"> · <span class="label">{{ t('demo.current') }} </span>{{ t(`demo.role.${role}`) }}</template></span>
    <el-dropdown trigger="click" :disabled="!!busy" @command="(r: DemoRole) => enter(r)">
      <el-button link type="primary" :loading="!!busy">{{ t('demo.switch') }}<el-icon><ArrowDown /></el-icon></el-button>
      <template #dropdown>
        <el-dropdown-menu>
          <el-dropdown-item v-for="r in roles" :key="r" :command="r" :disabled="role === r">{{ t(`demo.role.${r}`) }}</el-dropdown-item>
        </el-dropdown-menu>
      </template>
    </el-dropdown>
    <el-button v-if="role" link type="primary" :disabled="!!busy" @click="enter(role, true)">{{ t('demo.reset') }}</el-button>
    <router-link to="/demo">{{ t('demo.guide') }}</router-link>
    <el-button v-if="failed" link @click="load">{{ t('demo.retry') }}</el-button>
  </div>
  <FullNotice v-if="full" :fallback="fallback" @retry="load" />
</template>

<style scoped>
.demo-bar { display: flex; flex: none; flex-wrap: wrap; align-items: center; justify-content: center; gap: 0 18px; padding: 2px 12px; background: var(--xh-primary-soft); font-size: 13px; }
a { color: var(--xh-primary); text-decoration: none; }
.el-button { font-size: inherit; min-height: 30px; }
@media (max-width: 767px) {
  .label { display: none; }
  .demo-bar { gap: 0 8px; font-size: 12px; padding: 0 6px; }
  .el-button { min-height: 36px; font-size: 12px; }
}
</style>
