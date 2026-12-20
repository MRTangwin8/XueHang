<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessageBox } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { useDialogWidth } from '@/utils/format'
import CampusSelect from '@/components/CampusSelect.vue'
import Fields from './Fields.vue'
import { normalize, newItem } from './model'
const p = defineProps<{
  mode: 'terms' | 'templates'
}>()
const { t } = useI18n(), auth = useAuth(), width = useDialogWidth('850px')
const rows = ref<any[]>([]), f = ref<any>(), open = ref(false)

async function load() { rows.value = await api.get('/intake/' + p.mode); }
watch(() => p.mode, () => { open.value = false; void load(); }, { immediate: true })

function edit(row?: any) { f.value = row ? normalize(JSON.parse(JSON.stringify(row))) : p.mode === 'terms' ? { status: 'OPEN', capacity: 1, campusId: auth.me?.campusId } : { countries: [], items: [newItem()] }; open.value = true; }

async function save() { await api.post('/intake/' + p.mode, f.value); open.value = false; await load(); }

async function remove(row: any) { await ElMessageBox.confirm(t('common.confirmDelete', { name: row.name })); await api.delete('/intake/templates/' + row.id); await load(); }
</script>
<template><div class="page"><div class="page-card">
  <div class="toolbar"><el-button v-if="!auth.me?.readOnly" type="primary" @click="edit()">{{t('common.add')}}</el-button></div>
  <el-table :data="rows"><el-table-column prop="name" :label="t('intake.'+mode)" min-width="170" />
    <template v-if="mode==='terms'"><el-table-column prop="campus.name" :label="t('common.campus')" />
      <el-table-column v-for="k in ['startsAt','docsDue','submissionDue','capacity','status']" :key="k" :label="t('intake.'+k)" min-width="130"><template #default="{ row }: any">{{k==='status'?t('intake.'+row.status):normalize(row)[k]}}</template></el-table-column>
    </template><template v-else><el-table-column :label="t('res.nationality')"><template #default="{ row }: any">{{row.countries.join(', ')||t('common.all')}}</template></el-table-column><el-table-column prop="items.length" :label="t('intake.docs')" /></template>
    <el-table-column v-if="!auth.me?.readOnly" :label="t('common.operation')" width="170"><template #default="{ row }: any"><el-button link type="primary" @click="edit(row)">{{t('common.edit')}}</el-button><el-button v-if="row.countries?.length" link type="danger" @click="remove(row)">{{t('common.delete')}}</el-button></template></el-table-column>
  </el-table>
  <el-dialog v-model="open" :width="width" :title="t('intake.'+mode)" destroy-on-close>
    <template v-if="f"><el-form label-position="top"><el-form-item :label="t('intake.termName')"><el-input v-model="f.name" :placeholder="t('intake.'+mode)" /></el-form-item>
      <el-form-item v-if="mode==='terms'" :label="t('common.campus')"><CampusSelect v-model="f.campusId" :disabled="!!f.id"/></el-form-item></el-form>
      <template v-if="mode==='terms'"><Fields v-model="f" :keys="['startsAt','docsDue','submissionDue','capacity','status']" /></template>
      <template v-else><p>{{t('intake.countries')}}</p><el-select v-model="f.countries" multiple allow-create filterable default-first-option />
        <div v-for="(d,i) in f.items" :key="i"><el-divider/><Fields v-model="f.items[i]" :keys="['name','category','required','translation']" :labels="{ name: 'itemName' }"/><el-button link type="danger" @click="f.items.splice(i,1)">{{t('common.delete')}}</el-button></div>
        <el-button @click="f.items.push(newItem())">{{t('common.add')}}</el-button>
      </template>
    </template><template #footer><el-button type="primary" @click="save">{{t('common.save')}}</el-button></template>
  </el-dialog>
</div></div></template>
