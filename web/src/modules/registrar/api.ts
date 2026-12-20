import { api } from '@/api/http'
import { ElMessageBox } from 'element-plus'
import { t } from '@/i18n'
export const get=(path:string,q?:object)=>api.get<any>('/registrar/'+path,q)
export const post=(path:string,b:object)=>api.post<any>('/registrar/'+path,b)
export const types=['LEAVE','RETURN','WITHDRAW','EXPEL','GRADUATE','COMPLETE','REPEAT','TRANSFER']
export async function ask(title:string){
  const r=await ElMessageBox.prompt(t('transcript.reason'),title,{inputPattern:/\S/,inputErrorMessage:t('common.pleaseInput')}).catch(()=>null)
  return r?.value
}
