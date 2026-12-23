<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { academic, type Section, type Slot, type Term } from '../api'
import { useManagement } from '../useAcademic'
import SectionEditor from './SectionEditor.vue'
import Generate from './Generate.vue'
import TermSelect from './TermSelect.vue'

const props = defineProps<{
  terms: Term[]
  term?: Term
  ready: boolean
  hasPeriods: boolean
  sections: Section[]
  reload: () => Promise<void>
}>()
const termId = defineModel<number>()
const { t } = useI18n()
const { writable } = useManagement()
const editable = computed(() => writable.value && !!props.term && props.term.status !== 'CLOSED')
const dialog = ref<'edit' | 'generate'>()
const selected = ref<Section>()
const preset = ref<Slot>()
const hasCourses = ref<boolean>()
const setup = computed(() => ({ path: '/academic/terms', query: { campusId: props.term?.campusId } }))
const guide = computed(() => writable.value && props.ready && (!props.term || (editable.value &&
  (!props.hasPeriods || !props.sections.length || hasCourses.value === false))))
watch(() => props.term?.id, async id => {
  dialog.value = undefined
  hasCourses.value = undefined
  if (!editable.value || !props.term) return
  const courses = await academic.courses(props.term.campusId)
  if (id === props.term?.id) hasCourses.value = courses.some(c => c.active)
}, { immediate: true })
function edit(row?: Section, slot?: Slot) {
  if (!editable.value) return
  selected.value = row
  preset.value = slot
  dialog.value = 'edit'
}
function preview(row: Section) {
  if (!editable.value) return
  selected.value = row
  dialog.value = 'generate'
}
async function saved(id: number, showPreview: boolean) {
  dialog.value = undefined
  const current = termId.value
  await props.reload()
  await nextTick()
  if (termId.value !== current) return
  const row = props.sections.find(r => r.id === id)
  if (showPreview && row) preview(row)
}
function closePreview() {
  dialog.value = undefined
  void props.reload()
}
defineExpose({ edit, preview })
</script>

<template>
  <div class="toolbar">
    <TermSelect v-model="termId" :terms="terms" />
    <slot />
    <span class="spacer" />
    <slot v-if="editable" name="actions" />
    <el-button v-if="editable" type="primary" icon="Plus" @click="edit()">{{ t('academic.openSection') }}</el-button>
  </div>
  <div v-if="guide" class="guide">
    <b>{{ t('academic.setupGuide') }}</b>
    <el-button link type="primary" @click="$router.push(setup)">
      {{ term ? '✓' : '①' }} {{ t('academic.setupTerm') }}
    </el-button>
    <el-button link type="primary" @click="$router.push({ ...setup, hash: '#periods' })">
      {{ hasPeriods ? '✓' : '②' }} {{ t('academic.setupPeriods') }}
    </el-button>
    <el-button link type="primary" :disabled="!editable" @click="edit()">
      {{ sections.length ? '✓' : '③' }} {{ t('academic.setupSection') }}
    </el-button>
    <div v-if="hasCourses === false" class="muted">
      {{ t('academic.noCourses') }}
      <el-button link type="primary" @click="$router.push({ ...setup, path: '/academic/catalog' })">{{ t('academic.catalog') }}</el-button>
    </div>
  </div>
  <template v-if="editable && term">
    <SectionEditor v-if="dialog === 'edit'" :term="term" :row="selected" :slot="preset"
      @course-created="hasCourses = true" @close="dialog = undefined" @saved="saved" />
    <Generate v-if="dialog === 'generate' && selected" :row="selected" :term="term" @close="closePreview" />
  </template>
</template>

<style scoped>
.guide { display:flex; gap:12px; flex-wrap:wrap; padding:16px; margin-bottom:14px; background:var(--xh-primary-soft); border-radius:10px }
.guide .muted, .guide b { flex-basis:100% }
.guide .el-button { margin:0 }
</style>
