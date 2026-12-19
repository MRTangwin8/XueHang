<script setup lang="ts">
/**
 * 测验「题目分析」：难度 p、区分度 d、信度 KR-20、分数分布直方图与选项分析。
 */
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useIsMobile } from '@/utils/format'
import {
  plainText,
  quizApi,
  richText,
  type AnalysisBasis,
  type AnalysisFlag,
  type AnalysisItem,
  type AnalysisOption,
  type PaperAnalysis,
} from '../api'

const props = withDefaults(
  defineProps<{
    paperId: number
    targets?: { id: number; name: string }[]
    publicEnabled?: boolean
    practiceMode?: boolean
  }>(),
  {
    targets: () => [],
    publicEnabled: false,
    practiceMode: false,
  },
)

const { t } = useI18n()
const isMobile = useIsMobile()

const basis = ref<AnalysisBasis>('first')
const classGroupId = ref<number | '' | undefined>('')
const includeGuests = ref(false)
const loading = ref(false)
const data = ref<PaperAnalysis | null>(null)
const expandedKeys = ref<string[]>([])

let requestSeq = 0

async function load() {
  const seq = ++requestSeq
  loading.value = true
  try {
    const cid = typeof classGroupId.value === 'number' ? classGroupId.value : undefined
    const res = await quizApi.analysis(props.paperId, {
      basis: basis.value,
      ...(cid ? { classGroupId: cid } : {}),
      guests: props.publicEnabled && includeGuests.value && !cid ? 1 : 0,
    })
    if (seq === requestSeq) {
      data.value = res
      expandedKeys.value = []
    }
  } finally {
    if (seq === requestSeq) loading.value = false
  }
}

const maxBinCount = computed(() => Math.max(1, ...(data.value?.histogram.map((b) => b.count) ?? [0])))
const barHeight = (count: number) => (count > 0 ? `${Math.max(6, Math.round((count / maxBinCount.value) * 100))}%` : '0%')

const pColor = (p: number) => (p < 50 ? '#f56c6c' : p >= 80 ? '#67c23a' : '#4f46e5')

function dClass(d: number) {
  if (d >= 0.4) return 'd-good'
  if (d >= 0.2) return 'd-normal'
  if (d >= 0) return 'd-low'
  return 'd-neg'
}

function flagTagType(flag: AnalysisFlag): 'info' | 'warning' | 'danger' {
  if (flag === 'negD') return 'danger'
  if (flag === 'hard' || flag === 'lowD' || flag === 'distractor') return 'warning'
  return 'info'
}

function optionLabel(item: AnalysisItem, opt: AnalysisOption, idx: number) {
  if (item.type === 'judge') return opt.id === 'T' ? t('quiz.player.true') : t('quiz.player.false')
  return `${String.fromCharCode(65 + idx)}. ${opt.text}`
}

const rowKey = (row: AnalysisItem) => String(row.questionId)
const hasPending = computed(() => !!data.value?.items.some((i) => i.pending > 0))
const isExpanded = (qid: number) => expandedKeys.value.includes(String(qid))

function toggleExpand(qid: number) {
  const key = String(qid)
  const idx = expandedKeys.value.indexOf(key)
  if (idx >= 0) expandedKeys.value.splice(idx, 1)
  else expandedKeys.value.push(key)
}

function onExpandChange(row: AnalysisItem, expanded: AnalysisItem[] | boolean) {
  if (Array.isArray(expanded)) {
    expandedKeys.value = expanded.map((r) => String(r.questionId))
  } else {
    const key = String(row.questionId)
    const idx = expandedKeys.value.indexOf(key)
    if (expanded && idx < 0) expandedKeys.value.push(key)
    else if (!expanded && idx >= 0) expandedKeys.value.splice(idx, 1)
  }
}

const legendFlagKeys: AnalysisFlag[] = ['easy', 'hard', 'lowD', 'negD', 'distractor', 'unused']

watch([basis, classGroupId, includeGuests], () => {
  load()
})

watch(
  () => props.paperId,
  () => {
    load()
  },
)

watch(
  () => props.targets,
  (list) => {
    if (typeof classGroupId.value === 'number' && !list.some((c) => c.id === classGroupId.value)) {
      classGroupId.value = ''
    }
  },
)

onMounted(load)
</script>

<template>
  <div v-loading="loading" class="analysis">
    <el-alert v-if="practiceMode" type="info" :closable="false" show-icon :title="t('quiz.results.practiceBanner')" class="practice-banner" />
    <!-- 筛选栏 -->
    <div class="toolbar">
      <el-radio-group v-model="basis" size="small">
        <el-radio-button value="first">{{ t('quiz.analysis.basisFirst') }}</el-radio-button>
        <el-radio-button value="best">{{ t('quiz.analysis.basisBest') }}</el-radio-button>
        <el-radio-button value="last">{{ t('quiz.analysis.basisLast') }}</el-radio-button>
      </el-radio-group>

      <el-select
        v-if="targets.length"
        v-model="classGroupId"
        size="small"
        clearable
        :placeholder="t('quiz.analysis.allClasses')"
      >
        <el-option value="" :label="t('quiz.analysis.allClasses')" />
        <el-option v-for="c in targets" :key="c.id" :value="c.id" :label="c.name" />
      </el-select>

      <el-switch
        v-if="publicEnabled"
        v-model="includeGuests"
        :disabled="typeof classGroupId === 'number'"
        :active-text="t('quiz.analysis.includeGuests')"
      />

      <span class="spacer" />
      <el-button icon="Refresh" :loading="loading" @click="load">{{ t('common.refresh') }}</el-button>
    </div>

    <el-empty v-if="data && data.n === 0" :description="t('quiz.analysis.empty')" />

    <template v-else-if="data">
      <!-- 概览指标卡片 -->
      <div class="stat-grid">
        <div class="stat">
          <div class="stat-label">{{ t('quiz.analysis.respondents') }}</div>
          <div class="stat-value">{{ data.n }}</div>
        </div>
        <div class="stat">
          <div class="stat-label">{{ t('quiz.analysis.mean') }}</div>
          <div class="stat-value">
            {{ data.summary.mean ?? '—' }}<small v-if="data.summary.maxScore != null"> / {{ data.summary.maxScore }}</small>
          </div>
        </div>
        <div class="stat">
          <div class="stat-label">{{ t('quiz.analysis.median') }}</div>
          <div class="stat-value">{{ data.summary.median ?? '—' }}</div>
        </div>
        <div class="stat">
          <div class="stat-label">{{ t('quiz.analysis.sd') }}</div>
          <div class="stat-value">{{ data.summary.sd ?? '—' }}</div>
        </div>
        <div class="stat">
          <div class="stat-label stat-label-tip">
            <span>{{ t('quiz.analysis.kr20') }}</span>
            <el-tooltip :content="t('quiz.analysis.kr20Hint')" placement="top">
              <el-icon class="tip-icon"><QuestionFilled /></el-icon>
            </el-tooltip>
          </div>
          <div class="stat-value">
            <template v-if="data.summary.kr20 != null">
              <el-tooltip :content="t('quiz.analysis.kr20Hint')" placement="top">
                <span :class="{ 'd-good': data.summary.kr20 >= 0.7 }">{{ data.summary.kr20.toFixed(2) }}</span>
              </el-tooltip>
            </template>
            <el-tooltip v-else :content="t('quiz.analysis.kr20Unavailable')" placement="top">
              <span class="muted">—</span>
            </el-tooltip>
          </div>
        </div>
      </div>

      <!-- 分数分布直方图（10 柱纯 CSS） -->
      <h3 class="page-title sec">{{ t('quiz.analysis.histogramTitle') }}</h3>
      <div class="hist-card">
        <div class="hist">
          <div
            v-for="b in data.histogram"
            :key="b.from"
            class="hist-col"
            :title="t('quiz.analysis.binTooltip', { from: b.from, to: b.to, n: b.count })"
          >
            <div class="hist-count" :class="{ zero: b.count === 0 }">{{ b.count }}</div>
            <div class="hist-track">
              <div class="hist-bar" :style="{ height: barHeight(b.count) }" />
            </div>
            <div class="hist-label">{{ t('quiz.analysis.binLabel', { from: b.from, to: b.to }) }}</div>
          </div>
        </div>
      </div>

      <!-- 各题分析 -->
      <h3 class="page-title sec">{{ t('quiz.analysis.itemsTitle') }}</h3>

      <!-- 桌面端表格 -->
      <el-table
        v-if="!isMobile"
        :data="data.items"
        :row-key="rowKey"
        :expand-row-keys="expandedKeys"
        class="click-rows"
        @row-click="(row: AnalysisItem) => toggleExpand(row.questionId)"
        @expand-change="onExpandChange"
      >
        <el-table-column type="expand" width="38">
          <template #default="{ row }: any">
            <div class="expand-box">
              <!-- eslint-disable-next-line vue/no-v-html -->
              <div class="expand-stem" v-html="richText(row.stem)" />

              <table v-if="row.options?.length" class="opt-table">
                <thead>
                  <tr>
                    <th>{{ t('quiz.analysis.option.col') }}</th>
                    <th class="col-center">{{ t('quiz.analysis.option.correct') }}</th>
                    <th class="col-bar">{{ t('quiz.analysis.option.chosen') }}</th>
                    <th class="col-bar">{{ t('quiz.analysis.option.upper') }}</th>
                    <th class="col-bar">{{ t('quiz.analysis.option.lower') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="(opt, idx) in row.options"
                    :key="opt.id"
                    :class="{ 'opt-correct': opt.correct }"
                  >
                    <td class="opt-text">{{ optionLabel(row, opt, Number(idx)) }}</td>
                    <td class="col-center">
                      <span v-if="opt.correct" class="opt-check">✓</span>
                      <span v-else class="muted">—</span>
                    </td>
                    <td>
                      <div class="mini-bar-cell">
                        <div class="mini-track"><div class="mini-fill" :class="{ ok: opt.correct }" :style="{ width: `${opt.pct}%` }" /></div>
                        <span class="mini-val">{{ opt.count }} ({{ opt.pct }}%)</span>
                      </div>
                    </td>
                    <td>
                      <div v-if="opt.upper != null" class="mini-bar-cell">
                        <div class="mini-track"><div class="mini-fill upper" :style="{ width: `${opt.upper}%` }" /></div>
                        <span class="mini-val">{{ opt.upper }}%</span>
                      </div>
                      <span v-else class="muted">—</span>
                    </td>
                    <td>
                      <div v-if="opt.lower != null" class="mini-bar-cell">
                        <div class="mini-track"><div class="mini-fill lower" :style="{ width: `${opt.lower}%` }" /></div>
                        <span class="mini-val">{{ opt.lower }}%</span>
                      </div>
                      <span v-else class="muted">—</span>
                    </td>
                  </tr>
                </tbody>
              </table>
              <div v-else class="muted">{{ t('quiz.analysis.option.nonChoiceHint') }}</div>
            </div>
          </template>
        </el-table-column>

        <el-table-column :label="t('quiz.analysis.no')" width="66">
          <template #default="{ row }: any">
            <span v-if="row.no != null">{{ row.no }}</span>
            <span v-else class="muted">{{ t('quiz.analysis.drawn') }}</span>
          </template>
        </el-table-column>

        <el-table-column :label="t('quiz.analysis.stem')" min-width="160">
          <template #default="{ row }: any">{{ plainText(row.stem, 60) }}</template>
        </el-table-column>

        <el-table-column :label="t('quiz.analysis.type')" width="74">
          <template #default="{ row }: any">
            <el-tag size="small" effect="plain" disable-transitions>{{ t(`quiz.types.${row.type}`) }}</el-tag>
          </template>
        </el-table-column>

        <el-table-column :label="t('quiz.analysis.count')" width="64" align="right" prop="n" />

        <el-table-column :label="t('quiz.analysis.difficulty')" width="130">
          <template #default="{ row }: any">
            <el-progress v-if="row.p != null" :percentage="row.p" :stroke-width="10" :color="pColor(row.p)" />
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>

        <el-table-column :label="t('quiz.analysis.discrimination')" width="88" align="right">
          <template #default="{ row }: any">
            <span v-if="row.d != null" class="d-val" :class="dClass(row.d)">{{ row.d.toFixed(2) }}</span>
            <el-tooltip v-else :content="t('quiz.analysis.needTen')" placement="top">
              <span class="muted">—</span>
            </el-tooltip>
          </template>
        </el-table-column>

        <el-table-column :label="t('quiz.analysis.blank')" width="64" align="right">
          <template #default="{ row }: any">
            <span :class="{ muted: row.blank === 0 }">{{ row.blank }}</span>
          </template>
        </el-table-column>

        <el-table-column v-if="hasPending" :label="t('quiz.analysis.pending')" width="64" align="right">
          <template #default="{ row }: any">
            <el-tag v-if="row.pending > 0" size="small" type="warning" disable-transitions>{{ row.pending }}</el-tag>
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>

        <el-table-column :label="t('quiz.analysis.flags')" min-width="130">
          <template #default="{ row }: any">
            <div v-if="row.flags.length" class="flag-list">
              <el-tag
                v-for="f in row.flags"
                :key="f"
                size="small"
                :type="flagTagType(f)"
                effect="plain"
                disable-transitions
              >
                {{ t(`quiz.analysis.flag.${f}`) }}
              </el-tag>
            </div>
            <span v-else class="muted">—</span>
          </template>
        </el-table-column>
      </el-table>

      <!-- 手机端卡片列表 -->
      <div v-else class="m-list">
        <div
          v-for="row in data.items"
          :key="row.questionId"
          class="m-card"
          @click="toggleExpand(row.questionId)"
        >
          <div class="m-head">
            <span class="m-no">{{ row.no != null ? `#${row.no}` : t('quiz.analysis.drawn') }}</span>
            <el-tag size="small" effect="plain" disable-transitions>{{ t(`quiz.types.${row.type}`) }}</el-tag>
            <span class="spacer" />
            <el-button link type="primary" size="small" @click.stop="toggleExpand(row.questionId)">{{ t('common.detail') }}</el-button>
          </div>

          <div class="m-stem">{{ plainText(row.stem, 60) }}</div>

          <div class="m-metrics">
            <div class="m-metric m-p">
              <span class="muted">{{ t('quiz.analysis.difficulty') }}</span>
              <el-progress v-if="row.p != null" :percentage="row.p" :stroke-width="8" :color="pColor(row.p)" />
              <span v-else class="muted">—</span>
            </div>
            <div class="m-metric">
              <span class="muted">{{ t('quiz.analysis.discrimination') }}</span>
              <span v-if="row.d != null" class="d-val" :class="dClass(row.d)">{{ row.d.toFixed(2) }}</span>
              <span v-else class="muted" :title="t('quiz.analysis.needTen')">—</span>
            </div>
            <div class="m-metric">
              <span class="muted">{{ t('quiz.analysis.count') }}</span>
              <span>{{ row.n }}</span>
            </div>
            <div class="m-metric">
              <span class="muted">{{ t('quiz.analysis.blank') }}</span>
              <span>{{ row.blank }}</span>
            </div>
            <div v-if="row.pending > 0" class="m-metric">
              <span class="muted">{{ t('quiz.analysis.pending') }}</span>
              <el-tag size="small" type="warning" disable-transitions>{{ row.pending }}</el-tag>
            </div>
          </div>

          <div v-if="row.flags.length" class="flag-list m-flags">
            <el-tag
              v-for="f in row.flags"
              :key="f"
              size="small"
              :type="flagTagType(f)"
              effect="plain"
              disable-transitions
            >
              {{ t(`quiz.analysis.flag.${f}`) }}
            </el-tag>
          </div>

          <div v-if="isExpanded(row.questionId)" class="m-expand" @click.stop>
            <!-- eslint-disable-next-line vue/no-v-html -->
            <div class="expand-stem" v-html="richText(row.stem)" />

            <div v-if="row.options?.length" class="m-opts">
              <div
                v-for="(opt, idx) in row.options"
                :key="opt.id"
                class="m-opt"
                :class="{ 'opt-correct': opt.correct }"
              >
                <div class="m-opt-head">
                  <span class="opt-text">{{ optionLabel(row, opt, idx) }}</span>
                  <span v-if="opt.correct" class="opt-check">✓</span>
                </div>
                <div class="m-opt-bars">
                  <div class="m-opt-row">
                    <span class="muted">{{ t('quiz.analysis.option.chosen') }}</span>
                    <div class="mini-track"><div class="mini-fill" :class="{ ok: opt.correct }" :style="{ width: `${opt.pct}%` }" /></div>
                    <span class="mini-val">{{ opt.count }} ({{ opt.pct }}%)</span>
                  </div>
                  <div class="m-opt-row">
                    <span class="muted">{{ t('quiz.analysis.option.upper') }}</span>
                    <div class="mini-track"><div class="mini-fill upper" :style="{ width: `${opt.upper ?? 0}%` }" /></div>
                    <span class="mini-val">{{ opt.upper != null ? `${opt.upper}%` : '—' }}</span>
                  </div>
                  <div class="m-opt-row">
                    <span class="muted">{{ t('quiz.analysis.option.lower') }}</span>
                    <div class="mini-track"><div class="mini-fill lower" :style="{ width: `${opt.lower ?? 0}%` }" /></div>
                    <span class="mini-val">{{ opt.lower != null ? `${opt.lower}%` : '—' }}</span>
                  </div>
                </div>
              </div>
            </div>
            <div v-else class="muted">{{ t('quiz.analysis.option.nonChoiceHint') }}</div>
          </div>
        </div>
      </div>

      <!-- 指标与标记说明 -->
      <div class="legend">
        <div class="legend-title">{{ t('quiz.analysis.legendTitle') }}</div>
        <ul class="legend-list">
          <li>{{ t('quiz.analysis.legend.p') }}</li>
          <li>{{ t('quiz.analysis.legend.d') }}</li>
          <li v-for="f in legendFlagKeys" :key="f">
            <el-tag size="small" :type="flagTagType(f)" effect="plain" disable-transitions class="legend-tag">
              {{ t(`quiz.analysis.flag.${f}`) }}
            </el-tag>
            <span>{{ t(`quiz.analysis.legend.${f}`) }}</span>
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<style scoped>
.sec { margin-top: 20px; }
.practice-banner { margin-bottom: 12px; }
.stat-label-tip { display: inline-flex; align-items: center; gap: 4px; }
.tip-icon { font-size: 14px; color: var(--xh-text-2); cursor: help; }
.stat-value small { font-size: 14px; font-weight: 500; color: var(--xh-text-2); }

/* 10 柱纯 CSS 直方图 */
.hist-card {
  border: 1px solid var(--xh-border);
  border-radius: 10px;
  padding: 16px 14px 12px;
  background: #fafbfe;
}
.hist {
  display: grid;
  grid-template-columns: repeat(10, minmax(0, 1fr));
  gap: 8px;
  align-items: end;
}
.hist-col {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 0;
}
.hist-count {
  font-size: 12px;
  font-weight: 600;
  color: var(--xh-text);
  margin-bottom: 4px;
}
.hist-count.zero { color: var(--xh-text-2); font-weight: 400; }
.hist-track {
  width: 100%;
  max-width: 44px;
  height: 120px;
  background: #eef1f8;
  border-radius: 6px 6px 2px 2px;
  display: flex;
  align-items: flex-end;
  overflow: hidden;
}
.hist-bar {
  width: 100%;
  background: linear-gradient(180deg, var(--xh-primary), #6366f1);
  border-radius: 6px 6px 0 0;
  transition: height 0.25s ease;
}
.hist-label {
  margin-top: 6px;
  font-size: 11px;
  color: var(--xh-text-2);
  white-space: nowrap;
}

/* 区分度颜色 */
.d-val { font-weight: 600; font-variant-numeric: tabular-nums; }
.d-good { color: var(--el-color-success); }
.d-normal { color: var(--xh-text); }
.d-low { color: var(--el-color-warning); }
.d-neg { color: var(--el-color-danger); }

.click-rows :deep(.el-table__row) { cursor: pointer; }
.flag-list { display: flex; flex-wrap: wrap; gap: 4px; }

/* 展开区 */
.expand-box {
  padding: 12px 16px;
  background: #f8fafc;
  border-radius: 8px;
  display: grid;
  gap: 12px;
}
.expand-stem { line-height: 1.7; color: var(--xh-text); white-space: pre-wrap; overflow-wrap: anywhere; }

.opt-table {
  width: 100%;
  border-collapse: collapse;
  background: var(--xh-card);
  border: 1px solid var(--xh-border);
  border-radius: 8px;
  overflow: hidden;
  font-size: 13px;
}
.opt-table th,
.opt-table td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--xh-border);
  text-align: left;
  vertical-align: middle;
}
.opt-table th {
  background: #f7f8fc;
  color: var(--xh-text-2);
  font-weight: 600;
  font-size: 12px;
}
.opt-table tbody tr:last-child td { border-bottom: none; }
.opt-table .col-center { text-align: center; width: 64px; }
.opt-table .col-bar { width: 170px; }
.opt-correct { background: #f0fdf4; }
.opt-text { overflow-wrap: anywhere; }
.opt-check { color: var(--el-color-success); font-weight: 700; font-size: 15px; }

.mini-bar-cell { display: flex; align-items: center; gap: 8px; }
.mini-track {
  flex: 1;
  min-width: 48px;
  height: 8px;
  background: #edf0f6;
  border-radius: 4px;
  overflow: hidden;
}
.mini-fill {
  height: 100%;
  background: #94a3b8;
  border-radius: 4px;
  transition: width 0.2s ease;
}
.mini-fill.ok { background: var(--el-color-success); }
.mini-fill.upper { background: var(--xh-primary); }
.mini-fill.lower { background: var(--xh-teal); }
.mini-val { font-size: 12px; color: var(--xh-text); white-space: nowrap; font-variant-numeric: tabular-nums; }

/* 手机端卡片 */
.m-list { display: grid; gap: 10px; }
.m-card {
  border: 1px solid var(--xh-border);
  border-radius: 10px;
  padding: 12px;
  background: var(--xh-card);
  display: grid;
  gap: 8px;
}
.m-head { display: flex; align-items: center; gap: 6px; }
.m-head .spacer { flex: 1; }
.m-no { font-weight: 650; color: var(--xh-text); }
.m-stem { font-size: 13px; line-height: 1.5; color: var(--xh-text); }
.m-metrics { display: flex; flex-wrap: wrap; gap: 8px 14px; align-items: center; }
.m-metric { display: inline-flex; align-items: center; gap: 6px; font-size: 13px; }
.m-p { flex: 1 1 160px; }
.m-p :deep(.el-progress) { flex: 1; min-width: 90px; }
.m-flags { margin-top: 2px; }
.m-expand {
  border-top: 1px dashed var(--xh-border);
  padding-top: 10px;
  display: grid;
  gap: 10px;
}
.m-opts { display: grid; gap: 8px; }
.m-opt {
  border: 1px solid var(--xh-border);
  border-radius: 8px;
  padding: 8px 10px;
  display: grid;
  gap: 6px;
}
.m-opt-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: 13px; }
.m-opt-bars { display: grid; gap: 4px; }
.m-opt-row { display: grid; grid-template-columns: 76px 1fr auto; align-items: center; gap: 8px; font-size: 12px; }

/* 说明区 */
.legend {
  margin-top: 20px;
  padding: 14px 16px;
  border-radius: 10px;
  border: 1px solid var(--xh-border);
  background: #f8fafc;
}
.legend-title { font-size: 13px; font-weight: 650; margin-bottom: 8px; color: var(--xh-text); }
.legend-list {
  margin: 0;
  padding-left: 18px;
  display: grid;
  gap: 6px;
  font-size: 12px;
  line-height: 1.6;
  color: var(--xh-text-2);
}
.legend-tag { margin-right: 6px; vertical-align: middle; }

@media (max-width: 767px) {
  .hist { gap: 4px; }
  .hist-track { height: 92px; }
  .hist-label { font-size: 10px; transform: scale(0.92); }
}
</style>
