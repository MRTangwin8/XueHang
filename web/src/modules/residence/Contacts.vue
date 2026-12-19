<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@/api/http'
import { useDict } from '@/stores/dict'
import { LOCALES } from '@/i18n'
import { fmtDateTime } from '@/utils/time'
import DictSelect from '@/components/DictSelect.vue'
const props = defineProps<{ studentId: number }>(), { t } = useI18n(), dict = useDict()
const url = '/guardian/' + props.studentId
const rows = ref<any[]>([]), form = ref<any>(), open = ref(false), busy = ref(false)
async function load() { rows.value = await api.get(url) }
function edit(row?: any) { form.value = row ? { ...row } : { name: '', email: '', language: 'zh-CN', relation: 'OTHER', monthly: true, low: false, expiry: false, status: 'ACTIVE' }; open.value = true }
async function save() {
  const f = form.value
  if (f.id) await api.put(url + '/' + f.id, f); else await api.post(url, f)
  open.value = false; await load()
}
async function action(row: any, kind: string) {
  const path = url + '/' + row.id
  await ElMessageBox.confirm(kind === 'delete' ? t('common.confirmDelete', { name: row.name }) : t('res.' + kind) + ' · ' + row.email, t('common.confirmTitle'))
  busy.value = true
  try {
    if (kind === 'delete') await api.delete(path); else await api.post(path + '/' + kind)
    ElMessage.success(t('common.operationSuccess')); await load()
  } finally { busy.value = false }
}
onMounted(load)
</script>
<template>
  <section>
    <el-button type="primary" :disabled="rows.length>=3" @click="edit()">{{t('common.add')}} ({{rows.length}}/3)</el-button>
    <article v-for="row in rows" :key="row.id">
      <h4>{{row.name}} · {{dict.label('guardianRelations',row.relation)}} · {{row.email}} <el-tag>{{t(row.status==='ACTIVE'?'system.shared.enabled':'system.shared.disabled')}}</el-tag></h4>
      <p v-for="link in row.links" :key="link.expiresAt">{{t('common.endDate')}}: {{fmtDateTime(link.expiresAt)}} · {{t('common.view')}}: {{link.viewCount}} {{fmtDateTime(link.lastViewedAt)}}</p>
      <el-button @click="edit(row)">{{t('common.edit')}}</el-button>
      <el-button :disabled="busy||row.status!=='ACTIVE'" type="primary" plain @click="action(row,'send')">{{t('res.send')}}</el-button>
      <el-button :disabled="busy||!row.links.length" @click="action(row,'revoke')">{{t('res.revoke')}}</el-button>
      <el-button type="danger" link @click="action(row,'delete')">{{t('common.delete')}}</el-button>
    </article>
    <el-dialog v-model="open" :title="t('res.guardian')" width="min(520px,96vw)">
      <el-form v-if="form" label-position="top" @submit.prevent="save">
        <el-form-item :label="t('profile.name')"><el-input v-model="form.name" required maxlength="80" /></el-form-item>
        <el-form-item :label="t('students.messages.relationship')"><DictSelect dict="guardianRelations" v-model="form.relation" /></el-form-item>
        <el-form-item :label="t('system.fields.email')"><el-input v-model="form.email" type="email" required /></el-form-item>
        <el-form-item :label="t('layout.language')"><el-select v-model="form.language"><el-option v-for="l in LOCALES" :key="l.code" :label="l.name" :value="l.code" /></el-select></el-form-item>
        <el-switch v-model="form.status" active-value="ACTIVE" inactive-value="DISABLED" :active-text="t('system.shared.enabled')" />
        <p><el-checkbox v-for="k in ['monthly','low','expiry']" :key="k" v-model="form[k]">{{t('res.'+k)}}</el-checkbox></p>
        <el-button type="primary" native-type="submit">{{t('common.save')}}</el-button>
      </el-form>
    </el-dialog>
  </section>
</template>
<style scoped>article{padding:12px 0 20px;border-bottom:1px solid var(--el-border-color);overflow-wrap:anywhere}article .el-button{margin:4px}</style>
