<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage, ElMessageBox } from 'element-plus'
import { api } from '@/api/http'
import { useAuth } from '@/stores/auth'
import { useDialogWidth, useIsMobile } from '@/utils/format'
import CampusSelect from '@/components/CampusSelect.vue'
import Fields from './Fields.vue'
import { categories, normalize, newItem } from './model'

const props = defineProps<{ mode: 'terms' | 'templates' }>()
const route = useRoute(), router = useRouter()
const { t } = useI18n(), auth = useAuth(), width = useDialogWidth('900px')
const mobile = useIsMobile(), failed = ref(false), loading = ref(true)
let seq = 0
const rows = ref<any[]>([]), f = ref<any>(), open = ref(false), busy = ref(false)
const admin = computed(() => auth.can('intake.manage') && !auth.me?.readOnly)
const keys = ['docsDue', 'submissionDue', 'startsAt', 'capacity', 'status']
const tr = (key: string) => t('intake.' + key)
async function load() {
  const mode = props.mode
  const key = ++seq
  loading.value = true; failed.value = false
  try {
    const data = await api.get<any[]>('/intake/' + mode)
    if (key === seq && props.mode === mode) rows.value = data
  } catch { if (key === seq) failed.value = true }
  finally { if (key === seq) loading.value = false }
}
watch(() => props.mode, () => { rows.value = []; open.value = false; void load() }, { immediate: true })
function edit(row?: any) {
  if (row) f.value = normalize(JSON.parse(JSON.stringify(row)))
  else if (props.mode === 'terms') f.value = { status: 'OPEN', capacity: null, campusId: auth.me?.campusId }
  else f.value = { countries: [], items: [newItem()] }
  open.value = true
}
onMounted(() => {
  if (!route.query.new || !admin.value) return
  edit()
  void router.replace({ query: { ...route.query, new: undefined } })
})
async function save() {
  const data = f.value
  if (!data.name?.trim()) return ElMessage.warning(tr('requiredHint'))
  if (props.mode === 'terms') {
    if (!data.campusId || keys.some(k => data[k] == null || data[k] === '')) return ElMessage.warning(tr('requiredHint'))
    if (data.docsDue > data.submissionDue || data.submissionDue > data.startsAt) return ElMessage.warning(tr('dateHint'))
    if (!Number.isInteger(data.capacity) || data.capacity < 1) return ElMessage.warning(tr('capacityHint'))
  } else if (!data.items.length || data.items.some((d: any) => !d.name.trim() || !d.category)) {
    return ElMessage.warning(tr('itemHint'))
  }
  busy.value = true
  try {
    await api.post('/intake/' + props.mode, data)
    open.value = false
    await load()
  } finally { busy.value = false }
}
async function remove(row: any, index?: number) {
  const message = t('common.confirmDelete', { name: row.name || tr('itemName') })
  if (!await ElMessageBox.confirm(message).catch(() => false)) return
  if (index != null) return f.value.items.splice(index, 1)
  await api.delete(`/intake/${props.mode}/${row.id}`)
  await load()
}
function move(i: number, by: number) {
  const items = f.value.items
  items.splice(i + by, 0, ...items.splice(i, 1))
}
</script>
<template>
  <div class="page">
    <div class="page-card">
      <div v-if="admin" class="toolbar">
        <el-button type="primary" @click="edit()">＋ {{ mode === 'templates' ? tr('addTemplate') : t('common.add') }}</el-button>
      </div>
      <p v-if="mode === 'templates'">{{ tr('templateRule') }}</p>
      <el-button v-if="failed" @click="load">{{ t('service.text.couldNotLoadTheListPleaseTryAgain') }}</el-button>
      <p v-else-if="loading">{{ t('common.loading') }}</p>
      <template v-else-if="mobile && mode === 'templates'">
        <article v-for="row in rows" :key="row.id" class="page-card">
          <strong>{{ row.name }}</strong> · {{ t('intake.itemCount', { n: row.items.length }) }}
          <p>{{ tr('appliesTo') }} · {{ row.countries.join('、') || tr('otherCountries') }}</p>
          <template v-if="admin">
            <el-button size="large" type="primary" plain @click="edit(row)">{{ t('common.edit') }}</el-button>
            <el-button v-if="row.countries.length" size="large" text @click="remove(row)">{{ t('common.delete') }}</el-button>
          </template>
        </article>
      </template>
      <el-table v-else :data="rows">
        <el-table-column prop="name" :label="tr(mode)" min-width="150" />
        <template v-if="mode === 'terms'">
          <el-table-column prop="campus.name" :label="t('common.campus')" />
          <el-table-column v-for="k in keys" :key="k" :label="tr(k)" min-width="116">
            <template #default="{ row }: any">{{ k === 'status' ? tr(row.status) : normalize(row)[k] }}</template>
          </el-table-column>
        </template>
        <template v-else>
          <el-table-column :label="tr('appliesTo')">
            <template #default="{ row }: any">{{ row.countries.join('、') || tr('otherCountries') }}</template>
          </el-table-column>
          <el-table-column :label="tr('docs')"><template #default="{ row }: any">{{ t('intake.itemCount', { n: row.items.length }) }}</template></el-table-column>
        </template>
        <el-table-column v-if="admin" :label="t('common.operation')" width="145">
          <template #default="{ row }: any">
            <el-button link type="primary" @click="edit(row)">{{ t('common.edit') }}</el-button>
            <el-button v-if="mode === 'terms' ? !row._count?.applicants : row.countries?.length" link type="danger" @click="remove(row)">{{ t('common.delete') }}</el-button>
          </template>
        </el-table-column>
      </el-table>
    </div>
    <el-dialog v-model="open" :width="width" :title="tr(mode)" destroy-on-close>
      <template v-if="f">
        <el-form label-position="top">
          <el-form-item required :label="tr('termName')"><el-input v-model="f.name" :placeholder="tr(mode)" /></el-form-item>
          <el-form-item v-if="mode === 'terms'" required :label="t('common.campus')">
            <CampusSelect v-model="f.campusId" :disabled="!!f.id" />
          </el-form-item>
        </el-form>
        <Fields v-if="mode === 'terms'" v-model="f" :keys="keys" :required-keys="keys" />
        <template v-else>
          <p>{{ tr('countries') }}</p>
          <el-select v-model="f.countries" multiple allow-create filterable default-first-option />
          <div class="item item-head">
            <strong>{{ tr('itemName') }} *</strong><strong>{{ tr('category') }} *</strong>
          </div>
          <div v-for="(d,i) in f.items" :key="i" class="item">
            <el-input v-model="d.name" :placeholder="tr('itemName') + ' *'" :aria-label="tr('itemName')" />
            <el-select v-model="d.category" :placeholder="tr('category') + ' *'" :aria-label="tr('category')">
              <el-option v-for="c in categories" :key="c" :value="c" :label="tr(c)" />
            </el-select>
            <el-checkbox v-model="d.required">{{ tr('required') }}</el-checkbox>
            <el-checkbox v-model="d.translation">{{ tr('translation') }}</el-checkbox>
            <div class="controls">
              <el-button link :disabled="!i" @click="move(Number(i), -1)">{{ tr('up') }}</el-button>
              <el-button link :disabled="i === f.items.length - 1" @click="move(Number(i), 1)">{{ tr('down') }}</el-button>
              <el-button link type="danger" @click="remove(d, Number(i))">{{ t('common.delete') }}</el-button>
            </div>
          </div>
          <el-button class="add" @click="f.items.push(newItem())">＋ {{ t('common.add') }}</el-button>
        </template>
      </template>
      <template #footer>
        <el-button @click="open = false">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" :loading="busy" @click="save">{{ t('common.save') }}</el-button>
      </template>
    </el-dialog>
  </div>
</template>
<style scoped>
.item { display:grid; align-items:center; grid-template-columns:1.5fr 1fr auto auto auto; gap:12px; padding:8px 0; border-bottom:1px solid var(--xh-border) }
.item .el-checkbox { margin:0 }
.add { margin-top:12px }
@media(max-width:767px) { .item { grid-template-columns:1fr 1fr; gap:6px } .controls { grid-column:1/-1 } }
</style>
