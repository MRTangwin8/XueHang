import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
import path from 'node:path'

if (!process.connected || !process.env.DATA_DIR || process.env.DEMO_SANDBOX !== '1') throw new Error('只能由体验站网关生成样板')
process.once('disconnect', () => process.exit(1))
const { prisma } = await import('../lib/prisma')
const { seedDemo } = await import('../../prisma/seed')
const { saveRules } = await import('../lib/rules')
const { hashPassword } = await import('../lib/password')
const { readConfig } = await import('../modules/site/routes')

try {
  await seedDemo()
  const passwordHash = await hashPassword(randomBytes(32).toString('hex'))
  await prisma.user.updateMany({ data: { passwordHash } })
  await prisma.student.updateMany({ data: { portalPasswordHash: passwordHash } })
  await saveRules({ classAutoExtendWeeks: 8, uploadMaxMB: 5 })
  if (!await prisma.session.count({ where: { kind: 'CLASS', status: 'SCHEDULED', startAt: { gt: new Date() } } })) throw new Error('样板缺少未来班课')
  const site = { ...await readConfig(), siteName: '学航' }
  await prisma.setting.upsert({ where: { key: 'site' }, create: { key: 'site', value: JSON.stringify(site) }, update: { value: JSON.stringify(site) } })

  // 生成时固定身份，访客修改班级、删除账号后不能悄悄换成另一个人。
  const groups = await prisma.classGroup.findMany({
    where: { status: 'ACTIVE', deletedAt: null, teacher: { status: 'ACTIVE', deletedAt: null } },
    select: { id: true, campusId: true, teacherId: true, students: { select: { student: { select: {
      id: true, portalEnabled: true, deletedAt: true, status: true,
      assignmentTargets: { select: { assignment: { select: { classGroupId: true } } } },
      _count: { select: { assessmentScores: true, vipPackages: true } },
    } } } } },
  })
  const pairs = groups.flatMap(g => g.students.flatMap(({ student: s }) => {
    if (!s.portalEnabled || s.deletedAt || s.status !== 'ENROLLED') return []
    const shared = s.assignmentTargets.filter(t => t.assignment.classGroupId === g.id).length
    return [{ group: g, teacher: g.teacherId!, student: s.id, score: 10 * shared + s.assignmentTargets.length + s._count.assessmentScores + 5 * s._count.vipPackages }]
  }))
  const pair = pairs.sort((a, b) => b.score - a.score || a.teacher - b.teacher || a.student - b.student)[0]
  if (!pair) throw new Error('样板中没有同班师生')
  // 直接选「学生」进来的访客也有一份作业可交
  const { group } = pair
  const now = Date.now()
  await prisma.assignment.create({ data: {
    campusId: group.campusId, classGroupId: group.id, teacherId: pair.teacher, createdById: pair.teacher,
    title: '用日语写自我介绍（200 字）', body: '写写你的家乡、兴趣和想学的专业。写完直接提交，也可以拍照上传。',
    status: 'PUBLISHED', publishedAt: new Date(now - 3600_000), dueAt: new Date(now + 3 * 86400_000),
    targets: { create: group.students.map(m => ({ studentId: m.student.id })) },
  } })
  const staff = async (staffNo: string) => (await prisma.user.findUniqueOrThrow({ where: { staffNo } })).id
  const ids = { admin: await staff('admin'), office: await staff('jw01'), sales: await staff('sales01'), affairs: await staff('sw01'), teacher: pair.teacher, student: pair.student }
  await writeFile(path.join(process.env.DATA_DIR, 'roles.json'), JSON.stringify(ids))
  await writeFile(path.join(process.env.DATA_DIR, 'site.json'), JSON.stringify(site))
} finally {
  await prisma.$disconnect()
}
process.exit(0)
