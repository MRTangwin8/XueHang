<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { api } from '@/api/http'
import { useDialogWidth } from '@/utils/format'
import type { Customer } from '@/modules/crm/api'
import { useAuth } from '@/stores/auth'
import Fields from './Fields.vue'
const auth = useAuth()
const props = defineProps<{
  customer: Customer
}>()
const { t } = useI18n(), router = useRouter(), width = useDialogWidth('520px')
const terms = ref<any[]>([]), open = ref(false), f = ref<any>({})

async function start() {
  terms.value = (await api.get<any[]>('/intake/terms')).filter(r => r.status === 'OPEN' && r.campusId === props.customer.campusId)
  f.value = { name: '', ...(auth.can('intake.manage') && { nativeName: props.customer.name }), customerId: props.customer.id, language: 'zh-CN' }
  open.value = true
}

async function submit() { const { id } = await api.post<any>('/intake/applicants', f.value); open.value = false; await router.push('/intake/' + id); }
</script>
<template><el-button v-if="!auth.me?.readOnly" @click="start">{{t('intake.convert')}}</el-button>
  <el-dialog v-model="open" append-to-body :width="width" :title="t('intake.convert')">
    <p>{{[customer.email,customer.phone,customer.organization?.name,customer.channel?.name,customer.owner?.name].filter(Boolean).join(' · ')}}</p>
    <el-alert v-if="!terms.length" type="warning" :closable="false" :title="t('intake.noOpenTerm')" />
    <el-select v-else v-model="f.termId" :placeholder="t('intake.terms') + ' *'"><el-option v-for="r in terms" :key="r.id" :value="r.id" :label="r.name"/></el-select>
    <Fields v-model="f" :required-keys="['name']" :keys="auth.can('intake.manage') ? ['name','nativeName','nationality','language'] : ['name','nationality','language']"/>
    <template #footer><el-button @click="open = false">{{ t('common.cancel') }}</el-button><el-button type="primary" :disabled="!f.termId||!f.name?.trim()" @click="submit">{{t('common.create')}}</el-button></template>
  </el-dialog>
</template>
