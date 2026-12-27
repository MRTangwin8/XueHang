<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/** 在籍学员「新建订单」：<OrderCreateDialog v-model="show" :student="{id,name,studentNo,campusId}" @created="reload" /> */
import { ref, watch } from 'vue'
import { ElMessage } from 'element-plus'
import { useDialogWidth } from '@/utils/format'
import OrderForm from './OrderForm.vue'
import OrderDrawer from './OrderDrawer.vue'
import { ordersApi } from '../api'
import { originalSubmission, requestId, submission } from '../charges'

const { t } = useI18n()

const props = defineProps<{ student: { id: number; name: string; studentNo: string; campusId?: number | null } | null }>()
const emit = defineEmits<{ created: [orderId: number] }>()
const visible = defineModel<boolean>({ default: false })
const width = useDialogWidth('min(1100px, 96vw)')
const formRef = ref<InstanceType<typeof OrderForm>>()
const saving = ref(false)
let orderRequest: string
const original = ref<ReturnType<typeof originalSubmission>>()
const reviewing = ref(false)
watch(visible, open => {
  if (open) { orderRequest = requestId(); original.value = undefined; reviewing.value = false }
}, { immediate: true })

async function submit() {
  if (saving.value || !props.student || !formRef.value) return
  if (!formRef.value.validate()) return
  saving.value = true
  try {
    const o = await ordersApi.create(submission({ ...formRef.value.payload(props.student.id), requestId: orderRequest }))
    ElMessage.success(t('orders.messages.orderCreated', { p1: o.orderNo }))
    visible.value = false
    emit('created', o.id)
  } catch (err) {
    const previous = originalSubmission(err)
    if (!previous) throw err
    original.value = previous
    orderRequest = requestId()
    reviewing.value = true
    emit('created', previous.id)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <el-dialog v-model="visible" :before-close="done => !saving && done()" :width="width" top="4vh" destroy-on-close :close-on-click-modal="false">
    <template #header>
      <div class="dlg-head">
        {{ t('orders.messages.courseEnrollmentPayment') }}
        <span v-if="student" class="muted">
          {{ student.name }}
          （
          {{ student.studentNo }}
          ）
        </span>
      </div>
    </template>
    <el-alert v-if="original" type="warning" :closable="false" :title="original.message">
      <el-button link type="primary" @click="reviewing = true">{{ t('students.messages.viewOrder') }} #{{ original.id }}</el-button>
      <OrderDrawer v-model="reviewing" :order-id="original.id" />
    </el-alert>
    <OrderForm v-if="visible && student" ref="formRef" :campus-id="student.campusId" :disabled="saving" />
    <template #footer>
      <el-button :disabled="saving" @click="visible = false">{{ t('common.cancel') }}</el-button>
      <el-button type="primary" :loading="saving" @click="submit">{{ t('orders.messages.courseEnrollmentPayment') }}</el-button>
    </template>
  </el-dialog>
</template>

<style scoped>
.dlg-head { font-size: 16px; font-weight: 650; display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }
</style>
