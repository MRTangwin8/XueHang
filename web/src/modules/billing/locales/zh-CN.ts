import { printText } from '../printText'
export default { billing:{
  title:'学费单据',settings:'请求书设置',pending:'待开请求书',ledger:'单据台账',printAction:'打印',batch:'批量开具并打印',issue:'开请求书',confirm:'确认开具',more:'更多',notify:'通知学生',
  search:'订单号、姓名或学号',searchLedger:'编号、姓名、学号或抬头',group:'班级',before:'到期日截至',part:'第 {n} 期',balance:'未收余额',custom:'自填金额',installment:'按分期',voidPrevious:'同时作废这一期以前开的请求书',voidAll:'同时作废这张订单其他未结清的请求书',
  state:{OPEN:'待缴',OVERDUE:'已逾期',VOID:'已作废',SETTLED:'已结清',CANCELLED:'已取消',VALID:'有效',REFUNDED:'此后有退费'},
  kind:'单据类型',serial:'编号',addressee:'抬头',honorific:'敬称',proviso:'款项用途（但し書き）',lang:'打印语言',stampBox:'印「收入印纸」粘贴框',void:'作废',reason:'请填写作废原因',reissue:'补发',add:'添加明细',mismatch:'明细合计与单据金额不符',broken:'单据内容无法读取',stale:'分期合计与应收不符，请先调整分期计划',
  tax:{NONE:'不显示税',EXEMPT:'非课税',T10:'内税 10%'},defaultTax:'税务显示',defaultLang:'默认语言',issuerName:'开具方名称',representative:'代表人',address:'地址',phone:'电话',registrationNo:'登録番号（T 加 13 位数字，没有可不填）',sealUrl:'印章图片（角印，建议透明背景）',bank:'收款账户',invoiceNote:'请求书备注',receiptNote:'领收书备注',base:'全部校区',override:'本校区单独设置',preview:'样张',example:'示例学生',fee:'学费',issued:'已开具',limit:'每次最多选择 100 张',
  portal:{title:'学费',payable:'应缴',paid:'已缴',next:'下一期',docs:'我的单据'},print:printText['zh-CN'],
} }
