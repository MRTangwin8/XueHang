<script setup lang="ts">
/**
 * 作答中的音频。测验设置了「每段音频最多播放 N 次」时：不显示进度条，点「播放」先向服务器登记，
 * 次数用完就不能再播；没有限制时就是普通的播放器。
 */
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'

const props = defineProps<{ src: string; limit: number | null; used: number; register?: () => Promise<{ used: number }> }>()
const emit = defineEmits<{ played: [used: number] }>()
const { t } = useI18n()
const el = ref<HTMLAudioElement>()
const playing = ref(false)
const busy = ref(false)
const started = ref(false)
const left = computed(() => (props.limit == null ? null : Math.max(0, props.limit - props.used)))

async function play() {
  if (!el.value || busy.value || playing.value) return
  busy.value = true
  try {
    if (!started.value && props.register) {
      const r = await props.register()
      emit('played', r.used)
    }
    if (!started.value) el.value.currentTime = 0
    started.value = true
    await el.value.play()
  } catch (e) {
    if (e instanceof Error && e.name === 'NotAllowedError') ElMessage.warning(t('quiz.player.audioBlocked'))
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <audio v-if="limit == null" :src="src" controls preload="metadata" class="audio" />
  <div v-else class="limited">
    <audio ref="el" :src="src" preload="auto" @play="playing = true" @ended="playing = started = false" @pause="playing = false" />
    <el-button type="primary" plain :icon="playing ? 'VideoPause' : 'VideoPlay'" :loading="busy" :disabled="!started && left === 0" @click="playing ? el?.pause() : play()">
      {{ playing ? t('quiz.player.audioPlaying') : t('quiz.player.audioPlay') }}
    </el-button>
    <span class="muted">{{ t('quiz.player.audioLeft', { n: left }) }}</span>
  </div>
</template>

<style scoped>
.audio { display: block; width: 100%; margin: 10px 0; }
.limited { display: flex; align-items: center; gap: 12px; margin: 10px 0; }
</style>
