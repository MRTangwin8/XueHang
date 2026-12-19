import { prisma } from './prisma'
import { badRequest } from './errors'

/**
 * 学期制的开讲科目：名单只能经选课服务写入（定员、冲突、学分上限、候补都在那里检查）。
 * 排课、点名等处直接增删班级名单的接口先调用这里。
 */
export async function assertNotTermSection(classGroupId: number, action: 'roster' | 'class' = 'roster'): Promise<void> {
  const s = await prisma.academicSection.findUnique({ where: { classGroupId }, select: { id: true } })
  if (s) throw badRequest(action === 'roster' ? '学期科目的名单请在「选课管理」里调整' : '学期班课请在「开讲科目」里管理')
}
