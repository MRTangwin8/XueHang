<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** 班级名单：从学员中选择 / 粘贴学号或姓名批量导入 / 移除 */
import { ref } from 'vue'
import { useIsMobile } from '@/utils/format'
import ClassRoster from '@/modules/schedule/components/ClassRoster.vue'

const { t: tr } = useI18n()

defineProps<{ classGroupId: number | null }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const isMobile = useIsMobile()

const name = ref('')
</script>

<template>
  <el-drawer
    :model-value="!!classGroupId"
    :size="isMobile ? '100%' : '560px'"
    :title="tr('service.text.classRoster', { v0: name })"
    @close="name = ''; emit('close')">
    <ClassRoster v-if="classGroupId" :key="classGroupId" :group="classGroupId" attendance @loaded="name = $event" @changed="emit('changed')" />
  </el-drawer>
</template>
