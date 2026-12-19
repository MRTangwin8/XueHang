<script setup lang="ts">
import { onMounted, ref } from 'vue'
import Transcript from '../components/Transcript.vue'
import { grades, type Snapshot } from '../api'

const data = ref<Snapshot>(), loading = ref(true)
onMounted(async () => {
  try { data.value = await grades.record() } finally { loading.value = false }
})
</script>
<template>
  <div class="page"><div class="page-card" v-loading="loading">
    <Transcript v-if="data" :data="data" />
  </div></div>
</template>
