<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { DocRequest } from '../api'

const { t } = useI18n()
defineProps<{ row: DocRequest; trash: boolean }>()
defineEmits(['assign', 'return', 'remove', 'restore'])
</script>

<template>
  <div class="actions">
    <el-button link tag="a" :href="row.fileUrl" target="_blank" rel="noopener noreferrer">{{ t('service.svc.original') }}</el-button>
    <template v-if="!trash && row.status !== 'RETURNED'">
      <el-button v-if="row.canManage" link :type="row.assignedTeacherId ? 'default' : 'primary'" @click="$emit('assign')">
        {{ t(row.assignedTeacherId ? 'service.svc.reassign' : 'service.text.assignReviewer') }}
      </el-button>
      <el-button link :type="row.assignedTeacherId ? 'primary' : 'default'" @click="$emit('return')">{{ t('service.svc.giveBack') }}</el-button>
    </template>
    <el-button v-if="row.canManage && trash" link type="primary" @click="$emit('restore')">{{ t('common.restore') }}</el-button>
    <el-dropdown v-else-if="row.canManage" trigger="click" @command="$emit('remove')">
      <el-button link>{{ t('common.more') }}</el-button>
      <template #dropdown><el-dropdown-menu><el-dropdown-item command="remove">{{ t('common.delete') }}</el-dropdown-item></el-dropdown-menu></template>
    </el-dropdown>
  </div>
</template>

<style scoped>
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.actions .el-button { margin: 0; }
@media (max-width: 767px) {
  .actions .el-button { min-height: 44px; }
}
</style>
