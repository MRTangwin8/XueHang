<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { dictLabels } from '@/i18n'
import { money } from '@/utils/format'
import { printText,type Lang } from './printText'
const props=defineProps<{doc:any;lang?:Lang}>()
const {t}=useI18n()
const code=computed<Lang>(()=>props.lang ?? props.doc.lang)
const text=computed(()=>printText[code.value] ?? printText.ja)
const s=computed(()=>props.doc.snapshot)
const receipt=computed(()=>props.doc.kind==='RECEIPT')
const amount=(n:number)=>money(n,props.doc.currency)
const date=(d:string)=>code.value==='en'?d:d.replace(/^(\d+)-0?(\d+)-0?(\d+)$/,'$1年$2月$3日') // i18n-ignore
const method=computed(()=>dictLabels[code.value]?.paymentMethods?.[s.value.method] ?? s.value.method)
const has=(rate:string)=>s.value.lines.some((l:any)=>l.tax===rate)
</script>
<template>
  <el-alert v-if="doc.state === 'OUTDATED'" type="warning" :closable="false"
    :title="doc.serial + ' · ' + t('billing.state.OUTDATED')" :description="t('billing.portal.waitInvoice')" />
  <article v-else-if="s" class="sheet" :lang="lang || doc.lang">
    <div class="number">No. {{doc.serial}}<br>{{receipt?text.paid:text.issued}}　{{date(doc.issuedOn)}}</div>
    <h1>{{receipt?text.RECEIPT:text.INVOICE}}</h1>
    <strong v-if="doc.state==='VOID'||doc.state==='CANCELLED'" class="badge">{{text.void}}</strong>
    <strong v-else-if="doc.replacesId" class="badge">{{text.reissue}}</strong>
    <section>
      <div><h2>{{doc.addressee}}　{{s.honorific}}</h2>{{s.student.no}} · {{s.student.name}}<br>{{text.order}}　{{s.orderNo}}
        <div v-if="s.installment">{{text.part}}　{{s.installment.index}} / {{s.installment.total}}</div>
      </div>
      <aside><b>{{s.issuer.issuerName}}<img v-if="s.issuer.sealUrl" :src="s.issuer.sealUrl" alt=""></b>
        <div>{{s.issuer.representative}}</div><div>{{s.issuer.address}}</div><div>{{s.issuer.phone}}</div>
        <div v-if="s.issuer.registrationNo">{{text.registration}}　{{s.issuer.registrationNo}}</div>
      </aside>
    </section>
    <p v-if="!receipt">{{text.request}}</p>
    <div class="total">{{text.total}}<strong>{{amount(doc.amount)}}-</strong></div>
    <p v-if="receipt">{{s.proviso}}<br>{{text.received}}<br>{{text.method}}　{{method}}</p>
    <p v-else-if="doc.dueOn">{{text.due}}　<b>{{date(doc.dueOn)}}</b></p>
    <table><thead><tr><th>{{text.name}}</th><th v-if="has('T10')||has('EXEMPT')">{{text.tax}}</th><th>{{text.amount}}</th></tr></thead>
      <tbody><tr v-for="(line,i) in s.lines" :key="i"><td>{{line.name}}</td><td v-if="has('T10')||has('EXEMPT')">{{line.tax==='T10'?'10%':line.tax==='EXEMPT'?text.EXEMPT:''}}</td><td>{{amount(line.amount)}}</td></tr></tbody>
    </table>
    <div class="tax"><div v-if="has('T10')">{{text.T10}}　{{amount(s.taxes.T10)}}<br>{{text.included}}　{{amount(s.taxes.tax)}}</div><div v-if="has('EXEMPT')">{{text.EXEMPT}}　{{amount(s.taxes.EXEMPT)}}</div></div>
    <div v-if="s.stampBox" class="stamp">{{text.stamp}}</div>
    <p v-if="s.bank"><b>{{text.bank}}</b><br>{{s.bank}}</p><p v-if="s.note"><b>{{text.note}}</b><br>{{s.note}}</p>
  </article>
  <el-alert v-else type="error" :closable="false" :title="doc.serial+' · '+t('billing.broken')" />
</template>
<style scoped>
.sheet{position:relative;box-sizing:border-box;width:100%;max-width:210mm;margin:0 auto 20px;padding:7%;background:white;color:#182331;font:14px/1.75 "Yu Mincho",YuMincho,"Hiragino Mincho ProN","Noto Serif JP","Songti SC","Noto Serif SC","Microsoft YaHei",serif;overflow-wrap:anywhere;display:flow-root}.number,.tax{text-align:right;font-size:.93em}h1{text-align:center;letter-spacing:.18em;margin:1em 0 1.5em;font-size:2em}.badge{position:absolute;top:4%;left:7%;color:#a12826;border:2px solid;padding:4px 12px}section,.total{display:flex;justify-content:space-between;gap:6%;align-items:baseline}section>div{flex:1}h2{font-size:1.35em;border-bottom:1px solid}aside{width:41%;white-space:pre-line}aside b{position:relative;font-size:1.15em}img{position:absolute;right:-1.5em;top:-.65em;width:4.5em;height:4.5em;object-fit:contain;opacity:.83}.total{border-bottom:3px double;padding:0 1em;margin:1em 0}.total strong{font-size:2em}table{border-collapse:collapse;width:100%;margin:2em 0 .8em}th,td{border:1px solid #acb3bc;padding:.55em;text-align:left}th{background:#edf0f3}td:last-child,th:last-child{text-align:right;white-space:nowrap}tr,p,aside,.stamp{break-inside:avoid}p{white-space:pre-wrap}.stamp{float:right;border:1px dashed;display:grid;place-items:center;width:27mm;height:32mm;margin-top:2em}
@media screen and (max-width:650px){.sheet{font-size:12px;padding:5%}.total strong{font-size:1.5em}section{display:block}aside{width:70%;margin:2em 0 2em auto}}
@media print{.sheet{padding:0;margin:0;max-width:none}.sheet+.sheet{break-before:page}}
</style>
