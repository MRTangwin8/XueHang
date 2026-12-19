<script setup lang="ts">
import { computed, ref } from 'vue'
import { ElMessageBox } from 'element-plus'
import { useI18n } from 'vue-i18n'
import { useDialogWidth } from '@/utils/format'
import { fmtDate, toApi, tz } from '@/utils/time'
import { books, type Book, type Item, type Kind, type Source } from '../api'

const props = defineProps<{ book: Book }>()
const emit = defineEmits<{ saved: [] }>()
const { t } = useI18n()
const groups = computed(() => props.book.settings.categories.map(c => ({ ...c, columns: props.book.items.filter(i => i.categoryId === c.id) })))
const width = useDialogWidth('560px'), open = ref(false), busy = ref(false), loading = ref(false)
const sources = ref<Source[]>([]), choice = ref<number>(), draft = ref<Item>()
const from = ref(''), to = ref('')
const kinds: Kind[] = ['QUIZ', 'HOMEWORK', 'ASSESSMENT', 'ATTENDANCE', 'MANUAL']
const external = computed(() => draft.value && !['ATTENDANCE', 'MANUAL'].includes(draft.value.source))
const options = computed(() => sources.value.map((s, i) => ({ ...s, i })).filter(s => s.source === draft.value?.source))
async function show(categoryId: string, item?: Item) {
  choice.value = undefined
  draft.value = item ? { ...item } : { id: 0, categoryId, name: '', source: 'QUIZ', visible: true, maxScore: 100, fromDate: null, toDate: null }
  from.value = fmtDate(item?.fromDate)
  to.value = fmtDate(item?.toDate)
  open.value = true
  if (!item) {
    loading.value = true
    sources.value = []
    try { sources.value = await books.sources(props.book.group.id) } finally { loading.value = false }
  }
}
function switchKind() {
  choice.value = undefined
  draft.value!.name = draft.value!.source === 'ATTENDANCE' ? t('gradebook.kind.ATTENDANCE') : ''
}
function label(s: Source) {
  return [s.name, s.source === 'ASSESSMENT' && !s.subjectKey ? t('gradebook.examTotal') : '', s.sameClass ? t('gradebook.sameClass') : '',
    s.added ? t('gradebook.added') : '', s.duplicate ? t('gradebook.mayRepeat') : ''].filter(Boolean).join(' · ')
}
async function mutate(action: () => Promise<unknown>) {
  if (busy.value) return
  busy.value = true
  try { await action(); open.value = false; emit('saved') } finally { busy.value = false }
}
async function save() {
  const d = draft.value!
  const selected = choice.value == null ? null : sources.value[choice.value]
  const body = { name: d.name, categoryId: d.categoryId, visible: d.visible,
    ...(d.source === 'MANUAL' && { maxScore: d.maxScore }),
    ...(d.source === 'ATTENDANCE' && { fromDate: from.value ? toApi(from.value) : null, toDate: to.value ? tz(toApi(to.value)).endOf('day').toISOString() : null }) }
  await mutate(() => d.id ? books.edit(d.id, body) : books.add(props.book.group.id, { ...body, source: d.source, sourceId: selected?.sourceId, subjectKey: selected?.subjectKey }))
}
function move(item: Item, next: Item) {
  const ids = props.book.items.map(i => i.id)
  const a = ids.indexOf(item.id), b = ids.indexOf(next.id)
  ids[a] = next.id
  ids[b] = item.id
  return mutate(() => books.sort(props.book.group.id, ids))
}
async function remove(item: Item) {
  if (await ElMessageBox.confirm(t('gradebook.remove', { name: item.name }), t('common.confirmTitle'), { type: 'warning' }).catch(() => false)) {
    await mutate(() => books.remove(item.id))
  }
}
</script>

<template>
  <section v-for="c in groups" :key="c.id" class="category">
    <div class="line">
      <b>{{ c.name }} · {{ c.weight }}%</b>
      <span v-if="c.dropLowest" class="muted">{{ t('gradebook.dropCount', { n: c.dropLowest }) }}</span>
      <el-button type="primary" link icon="Plus" @click="show(c.id)">{{ t('gradebook.addItem') }}</el-button>
    </div>
    <div v-for="(item, i) in c.columns" :key="item.id" class="line entry">
      <el-tag size="small" type="info">{{ t('gradebook.kind.' + item.source) }}</el-tag>
      <span class="name">{{ item.name }}</span>
      <el-switch :model-value="item.visible" :disabled="busy" size="small" :active-text="t('gradebook.visible')" @change="mutate(() => books.edit(item.id, { visible: !item.visible }))" />
      <div>
        <el-button link icon="ArrowUp" :aria-label="t('gradebook.up')" :disabled="!i || busy" @click="move(item, c.columns[i - 1])" />
        <el-button link icon="ArrowDown" :aria-label="t('gradebook.down')" :disabled="i === c.columns.length - 1 || busy" @click="move(item, c.columns[i + 1])" />
        <el-button link type="primary" @click="show(c.id, item)">{{ t('common.edit') }}</el-button>
        <el-button link type="danger" @click="remove(item)">{{ t('common.delete') }}</el-button>
      </div>
    </div>
  </section>
  <el-dialog v-model="open" :width="width" :title="t(draft?.id ? 'gradebook.editItem' : 'gradebook.addItem')">
    <el-form v-if="draft" label-position="top" @submit.prevent>
      <template v-if="!draft.id">
        <el-form-item :label="t('gradebook.source')"><el-radio-group v-model="draft.source" @change="switchKind">
          <el-radio v-for="k in kinds" :key="k" :value="k">{{ t('gradebook.kind.' + k) }}</el-radio>
        </el-radio-group></el-form-item>
        <el-form-item v-if="external" :label="t('gradebook.kind.' + draft.source)">
          <el-select v-model="choice" filterable :loading="loading" @change="i => { if (draft) draft.name = sources[i].name }">
            <el-option v-for="s in options" :key="s.i" :value="s.i" :disabled="s.added" :label="label(s)" />
          </el-select>
          <el-text v-if="choice != null && sources[choice]?.duplicate" type="warning">{{ t('gradebook.mayRepeat') }}</el-text>
        </el-form-item>
      </template>
      <el-form-item :label="t('gradebook.name')"><el-input v-model="draft.name" maxlength="180" /></el-form-item>
      <el-form-item :label="t('gradebook.category')"><el-select v-model="draft.categoryId"><el-option v-for="c in groups" :key="c.id" :label="c.name" :value="c.id" /></el-select></el-form-item>
      <el-form-item v-if="draft.source === 'MANUAL'" :label="t('gradebook.max')"><el-input-number v-model="draft.maxScore" :min="0.01" :max="1000000" /></el-form-item>
      <template v-if="draft.source === 'ATTENDANCE'">
        <div class="toolbar"><el-date-picker v-model="from" value-format="YYYY-MM-DD" :placeholder="t('common.startDate')" /><el-date-picker v-model="to" value-format="YYYY-MM-DD" :placeholder="t('common.endDate')" /></div>
        <p class="muted">{{ t('gradebook.attendanceHint') }}</p>
      </template>
      <el-switch v-model="draft.visible" :active-text="t('gradebook.visible')" />
    </el-form>
    <template #footer><el-button @click="open = false">{{ t('common.cancel') }}</el-button><el-button type="primary" :loading="busy" :disabled="!draft?.name.trim() || (!draft.id && external && choice == null)" @click="save">{{ t('common.save') }}</el-button></template>
  </el-dialog>
</template>

<style scoped>
.category + .category { border-top: 1px solid var(--xh-border); margin-top: 10px; padding-top: 10px; }
.line { display: flex; gap: 12px; flex-wrap: wrap; align-items: center; padding: 6px 0; }
.entry { padding-left: 8px; }
.name { flex: 1 0 120px; overflow-wrap: anywhere; }
</style>
