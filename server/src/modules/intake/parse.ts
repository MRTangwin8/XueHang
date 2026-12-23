import type { z } from 'zod'
import { badRequest } from '../../lib/errors'

const labels: Record<string, string> = {
  name: '姓名', nativeName: '原文名', nationality: '国籍', gender: '性别', birthday: '生日',
  email: '邮箱', phone: '电话', language: '语言', education: '最终学历', graduatedSchool: '毕业学校',
  graduatedAt: '毕业年月', languageSchool: '日语学习机构', hours: '日语学习时长', exams: '日语考试',
  duration: '预定在籍期间', course: '希望课程', organizationId: '来源机构', ownerId: '负责人', channelId: '渠道',
  termId: '入学期', campusId: '校区', capacity: '募集定员', startsAt: '入学日', docsDue: '资料截止日',
  submissionDue: '入管提交预定日', items: '材料条目', countries: '适用国籍', category: '类别',
  submittedAt: '入管提交日', receipt: '受理番号', bureau: '管辖入管局', issuedAt: 'COE 交付日',
  expiresAt: '有效期', tuitionAt: '学费缴纳日', tuition: '学费金额', tuitionNote: '学费备注',
  visaAppliedAt: '签证申请日', visaIssuedAt: '签证发给日', expectedAt: '预计入境日', arrivedAt: '实际入境日',
  sponsorName: '经费支付人', relation: '关系', income: '收入', deposit: '存款', incomeCurrency: '收入币种',
  depositCurrency: '存款币种', employer: '单位', occupation: '职业', status: '状态', reason: '原因',
  note: '备注', date: '日期', examiner: '考官', method: '选考方式', result: '结论', score: '分数',
  feedback: '补正意见', classGroupId: '预定班级', cardLast4: '在留卡后四位', address: '地址',
  sentAt: '发送日', tracking: '快递单号', delivery: '交付方式', flight: '航班', airport: '到达机场',
}

export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data)
  if (result.success) return result.data
  const issues = result.error.issues.map(issue => {
    const key = String(issue.path.at(-1) ?? '')
    let label = labels[key] ?? '填写内容'
    if (key === 'name' && data && typeof data === 'object') {
      if ('items' in data || 'startsAt' in data) label = issue.path.length > 1 ? '材料名称' : '名称'
    }
    let message = '请检查填写内容'
    if (issue.code === 'invalid_value' || issue.code === 'custom') message = '请从列表中选择'
    else if (key === 'email') message = '请输入有效的邮箱地址'
    else if (issue.code === 'too_big') message = `不能超过 ${issue.maximum}`
    else if (key.endsWith('At') || key.endsWith('Due') || ['date', 'birthday'].includes(key)) message = '请选择有效日期'
    else if (issue.code === 'too_small' || issue.code === 'invalid_type') message = '请填写有效内容'
    return { path: issue.path, message: `${label}：${message}` }
  })
  throw badRequest(issues[0]!.message, issues)
}
