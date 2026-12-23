<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage } from 'element-plus'
import { money, useIsMobile } from '@/utils/format'
import { lineAmount, productLines } from '../charges'
import UserSelect from '@/components/UserSelect.vue'
import { ordersApi, type Line, type Product } from '../api'

const { t } = useI18n()
const props = defineProps<{ campusId?: number | null; currency: string }>()
const rows = defineModel<Line[]>({ required: true })
const mobile = useIsMobile()
const products = ref<Product[]>([])
onMounted(async () => { products.value = await ordersApi.products({ active: true }) })
const available = computed(() => products.value.filter(p => !p.campusId || !props.campusId || p.campusId === props.campusId))
const packages = computed(() => available.value.filter(p => p.type === 'PACKAGE'))
const singles = computed(() => available.value.filter(p => p.type === 'SINGLE'))
const max = 2147483647
function add(value?: number | string) {
  const p = available.value.find(p => p.id === value)
  const additions: Line[] = p ? productLines(p) : value === undefined
    ? [{ kind:'VIP', name:t('orders.messages.vipHours'), price:0, quantity:1, amount:0, hours:1, teacherIds:[] }]
    : [{ kind:'GENERAL', name:String(value), price:0, quantity:1, amount:0 }]
  if (rows.value.length + additions.length > 50) return ElMessage.warning(t('orders.f.limit'))
  rows.value.push(...additions)
}
function recalc(i: Line) { i.amount = lineAmount(i) }
function original(i: Line) { return Math.round(i.listPrice! * (i.hours ?? i.quantity)) }
</script>
<template>
  <div :class="{ mobile }">
    <p v-if="!rows.length" class="muted">{{ t('orders.f.guide') }}</p>
    <div class="tools">
      <el-select :model-value="null" filterable :placeholder="t('orders.f.package')" @change="add">
        <el-option v-for="p in packages" :key="p.id" :value="p.id" :label="p.name">{{ p.name }} · {{ money(p.price,currency) }} {{ p.vipHours ? t('orders.messages.includesVipHours',{p1:p.vipHours}) : '' }}</el-option>
      </el-select>
      <el-select :model-value="null" filterable allow-create default-first-option :placeholder="t('orders.f.add')" @change="add">
        <el-option v-for="p in singles" :key="p.id" :value="p.id" :label="p.name">{{ p.name }} · {{ money(p.price,currency) }}</el-option>
      </el-select>
      <el-button type="primary" plain @click="add()">{{ t('orders.f.vip') }}</el-button>
    </div>
    <div v-for="(i,index) in rows" :key="i.id ?? -index" class="line" :class="{vip:i.kind==='VIP'}">
      <label class="name">{{ t('orders.messages.name') }}<el-input v-model="i.name" /></label>
      <label>{{ t(i.kind==='VIP'?'orders.f.hourPrice':'orders.f.unit') }}<el-input-number v-model="i.price" :min="0" :max="max" :precision="0" :controls="false" @update:model-value="recalc(i)" /></label>
      <label v-if="i.kind==='VIP'">{{ t('orders.f.hours') }}<el-input-number v-model="i.hours" :min="0.01" :max="99999" :step="0.5" :precision="2" :disabled="!!i.vipPackage?.deletedAt" controls-position="right" @update:model-value="recalc(i)" /></label>
      <label v-else>{{ t('orders.f.qty') }}<el-input-number v-model="i.quantity" :min="1" :max="999" :precision="0" controls-position="right" @update:model-value="recalc(i)" /></label>
      <label>{{ t('orders.f.sub') }}<el-input-number v-model="i.amount" :min="0" :max="max" :precision="0" :controls="false" /></label>
      <el-button class="remove" link type="danger" :disabled="!i.vipPackage?.deletedAt && !!(i.vipPackage?.usedHours || i.vipPackage?.pendingHours)" @click="rows.splice(index,1)">{{ t('common.delete') }}</el-button>
      <small v-if="i.listPrice!=null" class="wide muted" :class="{lower:i.amount<original(i)}">{{ t('orders.messages.listPrice') }} {{ money(original(i),currency) }}</small>
      <template v-if="i.kind==='VIP'">
        <div class="wide meta">
          <label>{{ t('orders.f.subject') }}<el-input v-model="i.subject" /></label>
          <label>{{ t('orders.f.teacher') }}<UserSelect v-model="i.teacherIds" multiple identity="TEACHER" /></label>
          <label>{{ t('orders.messages.validUntil') }}<el-date-picker v-model="i.expireAt" value-format="YYYY-MM-DD" :placeholder="t('orders.f.inherit')" /></label>
        </div>
        <small v-if="i.amount===0 && (i.included || rows.some(r=>r.productId && r.name+' VIP'===i.name))" class="wide">{{ t('orders.f.included') }}</small>
        <small v-if="i.vipPackage" class="wide">{{ i.vipPackage.deletedAt ? t('orders.f.removed') : t('orders.f.used',i.vipPackage) }}</small>
      </template>
    </div>
  </div>
</template>
<style scoped>
.tools,.line,.meta {display:grid;gap:10px;align-items:end;grid-template-columns:1fr 1fr auto}
.tools :deep(.el-select__wrapper){box-shadow:0 0 0 1px var(--el-color-primary-light-5) inset;background:var(--el-color-primary-light-9)}
.tools :deep(.el-select__placeholder){color:var(--el-color-primary)}
.line {grid-template-columns: minmax(0,1.6fr) 1fr 1fr 1fr auto; padding:12px 8px;border-bottom:1px solid var(--xh-border);margin-top:8px;font-size:13px}
.vip {background:var(--xh-kind-vip-bg);border-radius:10px}
label {display:grid;gap:4px;min-width:0}
.remove {height:32px}
.wide {grid-column:1/-1}
.meta {grid-template-columns:1fr 1.4fr 1.2fr}
.line :deep(.el-input-number),.line :deep(.el-date-editor){width:100%;min-width:0}
.lower {text-decoration:line-through}
.mobile .tools {grid-template-columns:1fr 1fr}
.mobile .line {grid-template-columns:repeat(3,minmax(0,1fr));border:1px solid var(--xh-border);border-radius:10px;gap:8px}
.mobile .name {grid-column:1/3}
.mobile .remove {grid-area:1/3;justify-self:end}
.mobile .meta {grid-template-columns:minmax(0,1fr)}
.mobile :deep(.el-input__wrapper){padding-inline:5px}
.mobile :deep(.is-controls-right .el-input__wrapper){padding-right:26px}
</style>
