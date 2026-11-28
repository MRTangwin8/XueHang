/**
 * 班课按周续排（命令行）：按每个进行中班课最近四周的上课规律，把课次补到未来 N 周。
 *   node --import tsx scripts/extend-classes.ts --weeks 12
 * Docker 部署：./deploy.sh extend-classes 12
 * 与后台「业务规则 → 排课看板 → 班课按周自动续排」使用同一套逻辑；可重复运行，不会重复排课。
 */
import '../src/env'
import { prisma } from '../src/lib/prisma'
import { extendWeeklyClasses } from '../src/modules/schedule/extend'

const i = process.argv.indexOf('--weeks')
const weeks = i > 0 ? Number(process.argv[i + 1]) : 12
if (!Number.isInteger(weeks) || weeks < 1 || weeks > 52) {
  console.error('--weeks 需要 1–52 之间的整数')
  process.exit(1)
}
try {
  const r = await extendWeeklyClasses(weeks, (m) => console.log(m))
  console.log(`完成：${r.classes} 个班课共续排 ${r.created} 节，因教室 / 老师冲突跳过 ${r.skippedConflicts} 节（排到今天起 ${weeks} 周）`)
} finally {
  await prisma.$disconnect()
}
