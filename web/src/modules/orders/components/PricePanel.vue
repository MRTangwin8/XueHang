<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import DictSelect from '@/components/DictSelect.vue'
import { money } from '@/utils/format'
const { t } = useI18n()
const props = defineProps<{ currency: string; sum: number; list: number; paid?: number; editing: boolean }>()
const discount = defineModel<number>('discount',{ required:true })
const reason = defineModel<string | null>('reason',{ required:true })
const percent = ref(false), rate = ref(0)
// 切换展示方式不改变已经填好的优惠金额。
function applyRate() {
  if (percent.value) discount.value = Math.round(props.sum * Math.round((rate.value || 0)*100) / 10000)
}
watch(percent,on => { if (on) rate.value = props.sum ? Math.round(discount.value * 10000 / props.sum)/100 : 0 })
watch(()=>props.sum,applyRate)
</script>
<template>
  <aside>
    <div>{{ t('orders.messages.listPriceTotal') }}<b>{{ money(list,currency) }}</b></div>
    <div>{{ t('orders.f.sum') }}<b>{{ money(sum,currency) }}</b></div>
    <div>{{ t('orders.messages.discount') }}<el-radio-group v-model="percent" size="small"><el-radio-button :value="false">{{ t('orders.messages.amount') }}</el-radio-button><el-radio-button :value="true">{{ t('orders.f.percent') }}</el-radio-button></el-radio-group></div>
    <el-input-number v-if="percent" v-model="rate" @change="applyRate" :min="0" :max="100" :precision="2" :controls="false" />
    <el-input-number v-else v-model="discount" :min="0" :max="2147483647" :precision="0" :controls="false" />
    <div v-if="percent">− {{ money(discount,currency) }}</div>
    <DictSelect v-if="discount" v-model="reason" dict="discountReasons" :placeholder="t('orders.messages.selectADiscountReason')" />
    <div class="due">{{ t('orders.messages.amountDue') }}<b>{{ money(sum-(discount||0),currency) }}</b></div>
    <template v-if="paid!=null">
      <div>{{ t(editing?'orders.f.net':'orders.f.now') }}<b>{{ money(paid,currency) }}</b></div>
      <div>{{ t('orders.f.left') }}<b>{{ money(sum-(discount||0)-paid,currency) }}</b></div>
    </template>
  </aside>
</template>
<style scoped>
aside {display:grid;gap:12px;align-self:start;background:var(--xh-primary-soft);border-radius:12px;padding:16px;position:sticky;top:16px;font-size:14px;min-width:0}
aside>div {display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap}
aside .el-input-number {width:100%}
.due {border-top:1px solid var(--xh-border);padding-top:12px;color:var(--xh-primary);font-size:18px}
</style>
