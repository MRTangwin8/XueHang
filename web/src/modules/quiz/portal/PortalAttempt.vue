<script setup lang="ts">
/** 学生端 · 作答 / 结果 */
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import QuizPlayer from '../components/QuizPlayer.vue'
import { portalQuizApi } from '../api'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const id = Number(route.params.id)
</script>

<template>
  <div class="page">
    <el-button link icon="ArrowLeft" class="back" @click="router.back()">{{ t('quiz.portal.back') }}</el-button>
    <QuizPlayer :key="id" :storage-key="`xh_quiz_${id}`" :load="() => portalQuizApi.view(id)" :save="(a) => portalQuizApi.save(id, a)" :submit="(a) => portalQuizApi.submit(id, a)"
      :check="(itemId, ans, base) => portalQuizApi.check(id, itemId, ans, base)" :play="(itemId, kind) => portalQuizApi.play(id, itemId, kind)" />
  </div>
</template>

<style scoped>
.back { margin-bottom: 8px; }
</style>
