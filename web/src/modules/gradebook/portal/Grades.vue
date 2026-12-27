<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { books, pct, type Group, type PortalBook } from '../api'

const { t } = useI18n()
const groups = ref<Group[]>([]), selected = ref<number>(), data = ref<PortalBook>(), loading = ref(true)
onMounted(async () => {
  try {
    groups.value = await books.portalList()
    selected.value = groups.value[0]?.id
  } finally { loading.value = false }
})
watch(selected, async id => {
  data.value = undefined
  if (!id) return
  loading.value = true
  try {
    const result = await books.portal(id)
    if (id === selected.value) data.value = result
  } finally { if (id === selected.value) loading.value = false }
})
</script>

<template>
  <div v-loading="loading" class="page">
    <div class="page-head"><h2>{{ t('gradebook.portal') }}</h2><span class="spacer" />
      <el-select v-if="groups.length" v-model="selected" filterable style="max-width: 340px" :aria-label="t('gradebook.group')">
        <el-option v-for="g in groups" :key="g.id" :label="g.name" :value="g.id" />
      </el-select>
    </div>
    <el-empty v-if="!groups.length && !loading" :description="t('gradebook.empty')" />
    <template v-if="data">
      <div v-for="row in data.rows" :key="row.studentId" class="cards">
        <section class="page-card summary">
          <div>{{ data.name }} · {{ t('gradebook.total') }}</div>
          <strong>{{ pct(row.total) }} {{ row.letter }}</strong>
          <el-tag v-if="row.adjusted" type="warning">{{ t('gradebook.adjusted') }}</el-tag>
          <div class="muted">{{ t('gradebook.policy') }}：{{ t('gradebook.' + data.missingPolicy) }}</div>
        </section>
        <section v-for="(c, n) in data.categories" :key="c.id" class="page-card">
          <div class="line"><b>{{ c.name }} · {{ c.weight }}%</b><b>{{ t('gradebook.average') }} {{ pct(row.categories[n].average) }}</b></div>
          <div v-for="item in data.items.filter(i => i.categoryId === c.id)" :key="item.id" class="line entry">
            <div>{{ item.name }}<div class="muted">{{ t('gradebook.kind.' + item.source) }} <span v-if="row.categories[n].dropped.includes(item.id)">· {{ t('gradebook.dropped') }}</span></div></div>
            <b v-if="row.cells[item.id].status === 'scored'">{{ row.cells[item.id].score }} / {{ row.cells[item.id].max }}</b>
            <el-tag v-else :type="row.cells[item.id].status === 'missing' ? 'danger' : 'info'">{{ t('gradebook.status.' + row.cells[item.id].status) }}</el-tag>
            <el-tag v-if="row.cells[item.id].incomplete" type="warning">{{ t('gradebook.incomplete') }}</el-tag>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<style scoped>
.page-head { flex-wrap: wrap; }
.cards { display: grid; gap: 14px; overflow-wrap: anywhere; }
.summary { border-top: 3px solid var(--xh-primary); }
strong { font-size: 30px; color: var(--xh-primary); display: inline-block; margin: 8px 12px 8px 0; }
.line { display: flex; justify-content: space-between; align-items: center; gap: 14px; }
.line > :last-child { flex-shrink: 0; }
.entry { border-top: 1px solid var(--xh-border); margin-top: 12px; padding-top: 12px; }
.muted { font-size: 12px; margin-top: 4px; }
</style>
