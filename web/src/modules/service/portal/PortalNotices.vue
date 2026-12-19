<script setup lang="ts">
import { watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PortalSurface from './components/PortalSurface.vue'
import PortalLibrary from './components/PortalLibrary.vue'

const route = useRoute()
const router = useRouter()
watch(() => route.query.id, (raw) => {
  const id = Number(raw)
  if (Number.isSafeInteger(id) && id > 0) router.replace(`/portal/notices/${id}`)
}, { immediate: true })
</script>

<template><div class="page"><PortalSurface><PortalLibrary mode="notices" /></PortalSurface></div></template>
