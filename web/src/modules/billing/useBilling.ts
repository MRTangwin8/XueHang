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
  const docsReady=ref(false)
  const enabled=computed(()=>dict.rules?.billingEnabled && ['order.view','order.pay','order.all'].some(p=>auth.can(p)))
  const canIssue=computed(()=>enabled.value&&!order.value?.studentDeleted&&!auth.me?.readOnly&&(auth.can('order.all')||auth.can('order.pay')))
  const canInvoice=computed(()=>canIssue.value && order.value && ['UNPAID','PARTIAL'].includes(order.value.status))
  const stale=computed(()=>!!order.value?.installments.length && order.value.installments.reduce((n,i)=>n+i.amount,0)!==order.value.payableAmount)
  function unpaid(due:string){
    const o=order.value,part=o?.installments.find(i=>i.dueDate===due)
    if(!o||!part)return 0
    const total=o.installments.filter(i=>i.dueDate<=due).reduce((n,i)=>n+i.amount,0)
    return Math.max(0,Math.min(part.amount,total-o.paidAmount))
  }
  watch([order,visible,enabled],async ([o,show,on],_,cleanup)=>{
    docs.value=[]
    docsReady.value=false
    if(!o||!show||!on)return
    let current=true
    cleanup(()=>{current=false})
    const result=await api.get<any>('/billing',{orderId:o.id,pageSize:500}).catch(()=>null)
    if(current && result) {
      docs.value=result.items.filter((d:any)=>!['VOID','CANCELLED'].includes(d.state))
      docsReady.value=true
    }
  })
  function print(id:number){router.push({path:'/orders/billing/print',query:{ids:id}})}
  const existing=(pid:number)=>docs.value.find(d=>d.paymentId===pid)
  function receipt(pid:number){const old=existing(pid);if(old)print(old.id);else if(order.value)dialog.value?.open(order.value.id,undefined,pid)}
  return {dialog,docs,docsReady,canIssue,canInvoice,stale,unpaid,existing,receipt,print}
}
