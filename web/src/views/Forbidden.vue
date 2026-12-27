<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useAuth } from '@/stores/auth'

const { t } = useI18n()
const auth = useAuth()
const router = useRouter()
const goHome = () => router.replace(auth.isStudent ? '/portal/home' : '/')
function goBack() {
  if (window.history.state?.back && window.history.state.back !== '/403') router.back()
  else goHome()
}
</script>

<template>
  <div class="page">
    <el-result icon="warning" :title="t('page.forbiddenTitle')" :sub-title="t('page.forbiddenDesc')">
      <template #extra>
        <el-button @click="goBack">{{ t('page.goBack') }}</el-button>
        <el-button type="primary" @click="goHome">{{ t(auth.isStudent ? 'page.studentHome' : 'page.staffHome') }}</el-button>
      </template>
    </el-result>
  </div>
</template>

<style scoped>
.el-button { min-height: 44px; height: auto; white-space: normal; margin: 4px; }
</style>
