import { prisma } from '../../lib/prisma'
import { customFieldSchema, type CustomField } from '../../lib/educonfig'

function field(key: string, label: string, type: CustomField['type'] = 'text') {
  return customFieldSchema.parse({ key, label, type, required: true })
}

const certificate = [field('purpose', '用途'), field('copies', '份数', 'number')]
const reason = field('reason', '理由', 'textarea')
const date = field('date', '日期', 'date')
const period = [field('start', '开始日期', 'date'), field('end', '结束日期', 'date'), reason]
const presets = [
  ['ENROLLMENT_CERT', '在学证明书', certificate, 'ONE'],
  ['GRADE_CERT', '成绩证明书', certificate, 'ONE'],
  ['LEAVE', '休学申请', period, 'TWO'],
  ['RESUME', '复学申请', [date, reason], 'TWO'],
  ['WITHDRAW', '退学申请', [date, reason], 'TWO'],
  ['ABSENCE', '公欠届', period, 'TWO'],
  ['RETAKE', '追试申请', [field('subject', '科目'), date, reason], 'TWO'],
  ['ADDRESS', '地址变更', [field('address', '新地址', 'textarea'), date], 'ONE'],
] as const

/** 标记和预置行一起提交，多实例同时启动由唯一键决定谁初始化。 */
export async function ensurePresets() {
  const key = 'migrated.applicationPresets'
  if (await prisma.setting.findUnique({ where: { key } })) return
  try {
    await prisma.$transaction(async tx => {
      await tx.setting.create({ data: { key, value: new Date().toISOString() } })
      await tx.applicationType.createMany({ data: presets.map(([preset, name, fields, flow], i) => ({
        preset, name, fields: JSON.stringify(fields), flow, active: false, sort: i + 1,
      })) })
    })
  } catch (err) {
    if (!(await prisma.setting.findUnique({ where: { key } }))) throw err
  }
}

export async function ensureCertificate() {
  const key = 'migrated.registrar.certificate'
  if (await prisma.setting.count({where:{key}})) return
  const choices = (key:string,label:string,options:string[]) => customFieldSchema.parse({key,label,options,type:'select',required:true})
  try {
    await prisma.$transaction(async tx => {
      await tx.setting.create({data:{key,value:'1'}})
      await tx.applicationType.create({data:{name:'证明书申请',preset:'CERTIFICATE',active:false,flow:'ONE',sort:9,
        fields:JSON.stringify([choices('kind','种类',['ENROLLMENT','GRADUATION','EXPECTED']),choices('lang','语言',['zh-CN','ja','en']),...certificate])}})
    })
  } catch(e) { if (!await prisma.setting.count({where:{key}})) throw e }
}
