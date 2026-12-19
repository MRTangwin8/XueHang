<script setup lang="ts">
/** 二维码（SVG，按容器缩放）：<QrCode value="https://…" :size="240" /> */
import { computed } from 'vue'
import qrcode from 'qrcode-generator'

const props = withDefaults(defineProps<{ value: string; size?: number | string }>(), { size: 200 })

const qr = computed(() => {
  const q = qrcode(0, 'M')
  q.addData(props.value)
  q.make()
  const n = q.getModuleCount()
  let d = ''
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 2},${r + 2}h1v1h-1z`
  return { n: n + 4, d }
})
const dim = computed(() => (typeof props.size === 'number' ? `${props.size}px` : props.size))
</script>

<template>
  <svg :viewBox="`0 0 ${qr.n} ${qr.n}`" :style="{ width: dim, height: dim }" shape-rendering="crispEdges" class="qr" role="img" aria-label="QR">
    <rect :width="qr.n" :height="qr.n" fill="#fff" />
    <path :d="qr.d" fill="#111" />
  </svg>
</template>

<style scoped>
.qr { display: block; }
</style>
