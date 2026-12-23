<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { splitPlan } from '../charges'
import { today } from '@/utils/time'
import { money } from '@/utils/format'
import type { Installment } from '../api'
const { t } = useI18n()
const props = defineProps<{ due: number; currency: string }>()
const rows = defineModel<Installment[]>({required:true})
const count = ref(rows.value.length || 3)
const diff = computed(()=>props.due-rows.value.reduce((s,r)=>s+(r.amount||0),0))
function split() {
  rows.value = splitPlan(props.due,count.value,rows.value[0]?.dueDate || today())
}
</script>
<template>
  <el-collapse>
    <el-collapse-item name="plan">
      <template #title>{{ t('orders.f.plan') }} <span v-if="rows.length" :class="{'text-danger':diff}">{{ t('orders.f.diff',{n:rows.length,d:money(diff,currency)}) }} {{ diff?t('orders.f.resplit'):'' }}</span></template>
      <div class="tools">
        <el-input-number v-model="count" :min="1" :max="36" :precision="0" controls-position="right" style="width:85px" />
        <el-button :disabled="!count || due<count" @click="split">{{ t('orders.f.split',{n:count}) }}</el-button>
        <el-button v-if="rows.length" link @click="rows=[]">{{ t('orders.f.clear') }}</el-button>
      </div>
      <div v-for="(r,i) in rows" :key="i" class="period">
        <el-date-picker v-model="r.dueDate" value-format="YYYY-MM-DD" :clearable="false" style="width:100%" />
        <el-input-number v-model="r.amount" :precision="0" :min="1" :max="2147483647" :controls="false" style="width:100%" />
        <el-button link type="danger" @click="rows.splice(i,1)">{{ t('common.delete') }}</el-button>
      </div>
    </el-collapse-item>
  </el-collapse>
</template>
<style scoped>
.tools {display:flex;gap:8px;flex-wrap:wrap}
.period {display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr) auto;gap:6px;margin-top:8px}
span {margin-left:8px;line-height:1.4}
</style>
