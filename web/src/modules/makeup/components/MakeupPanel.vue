<script setup lang="ts">
/**
 * 课次详情里的「缺席补课包」：补课说明、录像 / 资料链接编辑、自动内容预览，以及符合条件的缺席学员查看 / 完成进度。
 * 只有有权限管理该课次补课内容的教职工（任课老师、班课主讲、有权限且同校区的教务）才会显示。
 */
import { reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import DictTag from '@/components/DictTag.vue'
import { fmtDateTime } from '@/utils/time'
import { makeupApi, type MakeupLink, type MakeupSessionDetail } from '../api'

const { t } = useI18n()
const props = defineProps<{ sessionId: number }>()

const data = ref<MakeupSessionDetail | null>(null)
const loading = ref(false)
const editing = ref(false)
const saving = ref(false)

const form = reactive<{ note: string; links: MakeupLink[] }>({ note: '', links: [] })

async function load() {
  loading.value = true
  try {
    data.value = await makeupApi.session(props.sessionId)
    resetForm()
    editing.value = false
  } catch {
    data.value = null
  } finally {
    loading.value = false
  }
}

function resetForm() {
  form.note = data.value?.pack.note ?? ''
  form.links = (data.value?.pack.links ?? []).map((l) => ({ ...l }))
}

function startEdit() {
  resetForm()
  editing.value = true
}

function addLink() {
  if (form.links.length >= 5) return
  form.links.push({ title: '', url: '' })
}

function removeLink(idx: number) {
  form.links.splice(idx, 1)
}

function isHttpUrl(raw: string): boolean {
  try {
    const u = new URL(raw.trim())
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}

async function save() {
  if (!data.value || data.value.session.id !== props.sessionId) return
  const cleanedLinks: MakeupLink[] = []
  for (const l of form.links) {
    const title = l.title.trim()
    const url = l.url.trim()
    if (!title && !url) continue
    if (!title) return ElMessage.warning(t('makeup.panel.needLinkTitle'))
    if (!isHttpUrl(url)) return ElMessage.warning(t('makeup.panel.badLinkUrl'))
    cleanedLinks.push({ title: title.slice(0, 60), url })
  }
  saving.value = true
  try {
    await makeupApi.saveSession(props.sessionId, { updatedAt: data.value.pack.updatedAt, note: form.note.trim() || null, links: cleanedLinks })
    ElMessage.success(t('common.saved'))
    await load()
  } finally {
    saving.value = false
  }
}

watch(() => props.sessionId, load, { immediate: true })
</script>

<template>
  <div v-if="data" v-loading="loading" class="mk">
    <div class="mk-head">
      <h4>{{ t('makeup.panel.title') }}</h4>
      <span class="spacer" />
      <el-button v-if="!editing && data.session.status !== 'CANCELLED'" link type="primary" icon="EditPen" @click="startEdit">
        {{ data.pack.note || data.pack.links.length ? t('common.edit') : t('common.add') }}
      </el-button>
    </div>

    <!-- 编辑表单 -->
    <el-form v-if="editing" label-position="top" size="small" class="mk-form">
      <el-form-item :label="t('makeup.panel.note')">
        <el-input v-model="form.note" type="textarea" :rows="3" maxlength="2000" show-word-limit :placeholder="t('makeup.panel.notePh')" />
      </el-form-item>
      <el-form-item :label="t('makeup.panel.links')">
        <div class="link-editor">
          <div v-for="(l, i) in form.links" :key="i" class="link-row">
            <el-input v-model="l.title" maxlength="60" :placeholder="t('makeup.panel.linkTitlePh')" />
            <el-input v-model="l.url" maxlength="2000" :placeholder="t('makeup.panel.linkUrlPh')" />
            <el-button link type="danger" icon="Delete" @click="removeLink(i)" />
          </div>
          <el-button v-if="form.links.length < 5" size="small" icon="Plus" @click="addLink">{{ t('makeup.panel.addLink') }}</el-button>
          <div class="muted small">{{ t('makeup.panel.linksHint') }}</div>
        </div>
      </el-form-item>
      <div class="mk-btns">
        <el-button size="small" @click="editing = false">{{ t('common.cancel') }}</el-button>
        <el-button size="small" type="primary" :loading="saving" @click="save">{{ t('common.save') }}</el-button>
      </div>
    </el-form>

    <!-- 展示 -->
    <template v-else>
      <div v-if="data.pack.note" class="mk-block">
        <label>{{ t('makeup.panel.note') }}</label>
        <p class="pre">{{ data.pack.note }}</p>
      </div>
      <div v-if="data.pack.links.length" class="mk-block">
        <label>{{ t('makeup.panel.links') }}</label>
        <ul class="link-list">
          <li v-for="(l, i) in data.pack.links" :key="i">
            <a :href="l.url" target="_blank" rel="noopener">{{ l.title }}</a>
          </li>
        </ul>
      </div>
      <div v-if="!data.pack.note && !data.pack.links.length" class="muted small">{{ t('makeup.panel.noPack') }}</div>

      <!-- 自动内容预览 -->
      <div class="preview">
        <div class="preview-title">{{ t('makeup.panel.autoPreview') }}</div>
        <div v-if="data.preview.units.length || data.preview.record || data.preview.assignments.length" class="preview-tags">
          <el-tag v-if="data.preview.units.length" size="small" effect="plain" disable-transitions>
            {{ t('makeup.panel.previewUnits', { n: data.preview.units.length }) }}
          </el-tag>
          <el-tag v-if="data.preview.record" size="small" type="success" effect="plain" disable-transitions>
            {{ t('makeup.panel.previewRecord') }}
          </el-tag>
          <el-tag v-if="data.preview.assignments.length" size="small" type="warning" effect="plain" disable-transitions>
            {{ t('makeup.panel.previewAssignments', { n: data.preview.assignments.length }) }}
          </el-tag>
        </div>
        <div v-else-if="!data.hasContent" class="muted small">{{ t('makeup.panel.previewEmpty') }}</div>
      </div>

      <!-- 符合条件的学员及进度 -->
      <div class="students">
        <div class="preview-title">{{ t('makeup.panel.studentsTitle', { n: data.students.length }) }}</div>
        <div v-if="!data.students.length" class="muted small">{{ t('makeup.panel.noStudents') }}</div>
        <div v-for="st in data.students" :key="st.studentId" class="st-row">
          <div class="st-main">
            <b>{{ st.name }}</b>
            <DictTag dict="attendanceStatuses" :value="st.attendanceStatus" />
          </div>
          <div class="st-status">
            <el-tag v-if="st.doneAt" size="small" type="success" disable-transitions :title="fmtDateTime(st.doneAt)">{{ t('makeup.panel.done') }}</el-tag>
            <el-tag v-else-if="st.viewedAt" size="small" type="primary" effect="plain" disable-transitions :title="fmtDateTime(st.viewedAt)">{{ t('makeup.panel.viewed') }}</el-tag>
            <el-tag v-else-if="st.notifiedAt" size="small" type="info" effect="plain" disable-transitions :title="fmtDateTime(st.notifiedAt)">{{ t('makeup.panel.notified') }}</el-tag>
            <span v-else class="muted small">{{ t('makeup.panel.pending') }}</span>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.mk { margin-top: 16px; padding-top: 12px; border-top: 1px solid var(--xh-border, var(--el-border-color-lighter)); }
.mk-head { display: flex; align-items: center; margin-bottom: 8px; }
.mk-head h4 { margin: 0; font-size: 15px; }
.spacer { flex: 1; }
.mk-form { margin-top: 6px; }
.link-editor { width: 100%; display: grid; gap: 6px; }
.link-row { display: grid; grid-template-columns: 1fr 1.4fr auto; gap: 6px; align-items: center; }
.mk-btns { display: flex; justify-content: flex-end; gap: 8px; }
.mk-block { margin-bottom: 8px; }
.mk-block label { font-size: 12px; color: var(--xh-text-2); display: block; margin-bottom: 2px; }
.pre { white-space: pre-wrap; margin: 0; line-height: 1.6; overflow-wrap: anywhere; }
.link-list { margin: 2px 0 0; padding-left: 18px; display: grid; gap: 4px; }
.link-list a { color: var(--xh-primary); text-decoration: none; overflow-wrap: anywhere; }
.link-list a:hover { text-decoration: underline; }
.preview { margin-top: 10px; padding: 8px 10px; border-radius: 8px; background: #f8fafc; }
.preview-title { font-size: 12px; font-weight: 600; color: var(--xh-text-2); margin-bottom: 6px; }
.preview-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.students { margin-top: 10px; }
.st-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 0; border-bottom: 1px solid var(--xh-border, var(--el-border-color-lighter)); }
.st-row:last-child { border-bottom: none; }
.st-main { display: flex; align-items: center; gap: 6px; min-width: 0; }
.st-status { flex-shrink: 0; }
.small { font-size: 12px; }
</style>
