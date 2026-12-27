/**
 * 权限点目录。角色编辑器从 GET /api/auth/permissions 读取此列表。
 * 新增权限点：在对应分组追加即可（code 全局唯一）。"*" = 全部权限。
 */
export interface PermDef {
  code: string
  name: string
}
export interface PermGroup {
  key: string
  group: string
  items: PermDef[]
}

export const PERMISSIONS: PermGroup[] = [
  { key: 'intake', group: '入学流程', items: [
    { code: 'intake.view', name: '查看出愿者和非财务材料' },
    { code: 'intake.manage', name: '管理入学流程、财务材料与导出' },
  ] },
  { key: 'residence', group: '在留管理', items: [
    { code: 'residence.view', name: '查看在留信息' },
    { code: 'residence.manage', name: '编辑、导出与在留指导' },
  ] },
  {
    key: 'home',
    group: '信息中心 / 教师中心',
    items: [
      { code: 'daily.write', name: '写日报' },
      { code: 'crm.daily.all', name: '全员日报（查看所有人的日报）' },
      { code: 'wage.claim', name: '工资申报' },
      { code: 'teacher.students', name: '我担当的学生' },
    ],
  },
  {
    key: 'crm',
    group: '客户管理',
    items: [
      { code: 'crm.customer.view', name: '我的客户' },
      { code: 'crm.customer.all', name: '全部客户（查看全部）' },
      { code: 'crm.pool', name: '公海客户（领取 / 分配）' },
      { code: 'crm.channel', name: '渠道与合作机构管理' },
      { code: 'crm.report', name: '报表统计 / 业绩排行' },
    ],
  },
  {
    key: 'students',
    group: '学员管理',
    items: [
      { code: 'student.enroll', name: '新学员报名' },
      { code: 'student.import', name: '迁入在读学生' },
      { code: 'student.view', name: '我的在籍学员' },
      { code: 'student.all', name: '全部在籍学员' },
      { code: 'student.edit', name: '编辑学员档案' },
      { code: 'order.view', name: '订单记录 / 缴费明细（本人）' },
      { code: 'order.all', name: '订单记录 / 缴费明细（全部）' },
      { code: 'order.pay', name: '登记到账' },
      { code: 'order.refund', name: '退费' },
      { code: 'order.billing', name: '请求书 / 领收书设置（开具方、收款账户、编号）' },
      { code: 'product.manage', name: '单期课程 / 套餐课程管理' },
      { code: 'grade.view', name: '成绩管理：查看考试与成绩' },
      { code: 'grade.enter', name: '成绩管理：录入成绩（已有的考试）' },
      { code: 'grade.publish', name: '成绩管理：发布 / 撤回到学生端' },
      { code: 'grade.manage', name: '成绩管理：创建 / 编辑 / 删除考试、管理名单（含录入与发布）' },
    ],
  },
  {
    key: 'schedule',
    group: '教务管理',
    items: [
      { code: 'schedule.view', name: '查看课程表 / 月课表 / 教室预约' },
      { code: 'schedule.own', name: '教师：安排本人的 VIP 课次，修改 / 确认本人课次' },
      { code: 'schedule.class_own', name: '教师：为本人任课的班级排班课（不勾选则班课只能由教务排）' },
      { code: 'schedule.edit', name: '教务：安排 / 修改数据范围内的全部课次' },
      { code: 'room.manage', name: '教室管理' },
      { code: 'class.manage', name: '班课管理（建班、改班、名单、结课）' },
      { code: 'vip.manage', name: 'VIP 班级管理' },
      { code: 'vip.delete_confirmed', name: '删除已确认的 VIP 课次' },
      { code: 'attendance.manage', name: '出勤管理' },
    ],
  },
  {
    key: 'service',
    group: '教学服务',
    items: [
      { code: 'interview.manage', name: '面谈 / 面试时间段与记录' },
      { code: 'document.manage', name: '文书修改：分配批改教师' },
      { code: 'document.review', name: '文书修改：批改返还' },
      { code: 'print.manage', name: '资料打印处理' },
      { code: 'notice.manage', name: '发布通知公告' },
      { code: 'file.manage', name: '资料下载管理' },
      { code: 'quiz.manage', name: '题库与测验：录题、组卷、发布、指派' },
      { code: 'quiz.view', name: '题库与测验：查看测验与成绩' },
      { code: 'homework.own', name: '作业：给本人的课次 / 班课布置作业、批改' },
      { code: 'homework.manage', name: '作业：查看和管理数据范围内的全部作业' },
      { code: 'course.own', name: '课程内容：编辑本人任课班课的课程内容' },
      { code: 'course.manage', name: '课程内容：查看和编辑数据范围内全部班课的课程内容' },
      { code: 'survey.own', name: '问卷：查看本人的授课评价结果' },
      { code: 'survey.manage', name: '问卷：创建、发布问卷和授课评价，查看数据范围内的结果' },
      { code: 'gradebook.own', name: '成绩册：管理本人主讲班课的加权成绩册' },
      { code: 'gradebook.manage', name: '成绩册：查看和管理数据范围内全部班课的成绩册' },
      { code: 'application.review', name: '各种申请：审批、办理数据范围内学员的申请' },
      { code: 'application.manage', name: '各种申请：设置申请类型和表单' },
    ],
  },
  {
    key: 'hr',
    group: '人事管理',
    items: [
      { code: 'wage.review', name: '薪资申请审核' },
      { code: 'wage.rules', name: '工资规则（上课自动生成工资的计算方式）' },
    ],
  },
  {
    key: 'academic',
    group: '学期制教务（业务规则里开启后生效）',
    items: [
      { code: 'academic.manage', name: '学期制教务：学期、节次、科目目录、开讲科目和时间割' },
      { code: 'academic.register', name: '学期制教务：选课管理（确认名单、抽签、批量登记）' },
      { code: 'academic.grade', name: '学期制教务：确认科目成绩、认定学分、签发成绩单' },
    ],
  },
  {
    key: 'system',
    group: '系统设置',
    items: [
      { code: 'system.campus', name: '校区管理' },
      { code: 'system.user', name: '工号账户管理' },
      { code: 'system.role', name: '职务权限' },
      { code: 'system.subject', name: '教授课程（科目）' },
      { code: 'system.log', name: '操作日志' },
      { code: 'system.site', name: '站点设置（名称 / Logo / 登录页文案 / 主题色）' },
      { code: 'system.rules', name: '业务规则与下拉选项' },
      { code: 'system.edu', name: '成绩与档案设置 / 行业模板' },
      { code: 'system.mail', name: '邮件（SMTP）设置' },
      { code: 'system.line', name: 'LINE 通知设置' },
    ],
  },
]

export const ALL_PERMISSION_CODES = PERMISSIONS.flatMap((g) => g.items.map((i) => i.code))
