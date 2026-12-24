export const printText = {
  ja:{INVOICE:'請求書',RECEIPT:'領収書',issued:'発行日',paid:'領収日',total:'合計金額',name:'内訳',amount:'金額',tax:'税区分',T10:'10%対象（税込）',included:'うち消費税',EXEMPT:'非課税',bank:'振込先',due:'お支払期限',note:'備考',stamp:'収入印紙',reissue:'再発行',void:'無効',method:'お支払方法',order:'注文番号',registration:'登録番号',part:'分割',received:'上記金額を正に領収いたしました。',request:'下記の通りご請求申し上げます。'}, // i18n-ignore
  'zh-CN':{INVOICE:'请求书',RECEIPT:'领收书',issued:'开具日期',paid:'收款日期',total:'合计金额',name:'明细',amount:'金额',tax:'税种',T10:'10% 含税金额',included:'其中消费税',EXEMPT:'非课税',bank:'收款账户',due:'缴费期限',note:'备注',stamp:'印花税票',reissue:'补发',void:'无效',method:'缴费方式',order:'订单号',registration:'登记号',part:'分期',received:'上述款项已收讫。',request:'请按以下明细缴费。'}, // i18n-ignore
  en:{INVOICE:'Invoice',RECEIPT:'Receipt',issued:'Issue date',paid:'Payment date',total:'Total',name:'Description',amount:'Amount',tax:'Tax',T10:'Subject to 10% (incl. tax)',included:'Tax included',EXEMPT:'Exempt',bank:'Bank details',due:'Due date',note:'Notes',stamp:'Revenue stamp',reissue:'Reissued',void:'Void',method:'Payment method',order:'Order No.',registration:'Registration No.',part:'Installment',received:'Payment received in full for the amount above.',request:'Please pay the amount shown below.'},
}
export type Lang = keyof typeof printText
export const languages = {ja:'日本語','zh-CN':'简体中文',en:'English'} // i18n-ignore
export const honorifics = ['様','御中','殿'] // i18n-ignore
