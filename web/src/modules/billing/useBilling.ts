import {computed,ref,watch,type Ref} from 'vue'
import {useRouter} from 'vue-router'
import {useAuth} from '@/stores/auth'
import {useDict} from '@/stores/dict'
import {api} from '@/api/http'
import type {OrderDetail} from '../orders/api'
import type IssueDialog from './IssueDialog.vue'
export function useBilling(order:Ref<OrderDetail|null>,visible:Ref<boolean>){
  const auth=useAuth(),dict=useDict(),router=useRouter()
  const dialog=ref<InstanceType<typeof IssueDialog>>()
  const docs=ref<any[]>([])
  const enabled=computed(()=>dict.rules?.billingEnabled && ['order.view','order.pay','order.all'].some(p=>auth.can(p)))
  const canIssue=computed(()=>enabled.value&&!auth.me?.readOnly&&(auth.can('order.all')||auth.can('order.pay')))
  const canInvoice=computed(()=>canIssue.value && order.value && ['UNPAID','PARTIAL'].includes(order.value.status))
  const stale=computed(()=>!!order.value?.installments.length && order.value.installments.reduce((n,i)=>n+i.amount,0)!==order.value.payableAmount)
  function unpaid(due:string){const o=order.value;return o && o.installments.filter(i=>i.dueDate<=due).reduce((n,i)=>n+i.amount,0)>o.paidAmount}
  watch([order,visible,enabled],async ([o,show,on],_,cleanup)=>{
    docs.value=[]
    if(!o||!show||!on)return
    let current=true
    cleanup(()=>{current=false})
    const result=await api.get<any>('/billing',{orderId:o.id,pageSize:500})
    if(current) docs.value=result.items.filter((d:any)=>!['VOID','CANCELLED'].includes(d.state))
  })
  function print(id:number){router.push({path:'/orders/billing/print',query:{ids:id}})}
  const existing=(pid:number)=>docs.value.find(d=>d.paymentId===pid)
  function receipt(pid:number){const old=existing(pid);if(old)print(old.id);else if(order.value)dialog.value?.open(order.value.id,undefined,pid)}
  return {dialog,docs,canIssue,canInvoice,stale,unpaid,existing,receipt,print}
}
