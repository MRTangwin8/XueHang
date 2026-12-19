export default {
  application: {
    menu: { manage: '各种申请', types: '申请类型设置', portal: '各种申请' },
    presets: {
      ENROLLMENT_CERT: '在学证明书', GRADE_CERT: '成绩证明书', LEAVE: '休学申请', RESUME: '复学申请',
      WITHDRAW: '退学申请', ABSENCE: '公欠届', RETAKE: '追试申请', ADDRESS: '地址变更',
    },
    labels: { purpose: '用途', copies: '份数', start: '开始日期', end: '结束日期', reason: '理由', date: '日期', subject: '科目', address: '新地址' },
    status: {
      SUBMITTED: '审批中', RETURNED: '待补充', APPROVED: '已同意，待办理',
      REJECTED: '已驳回', DONE: '已办结', CANCELLED: '已撤回',
    },
    actions: {
      SUBMIT: '提交申请', RESUBMIT: '重新提交', APPROVE: '同意', REJECT: '驳回', RETURN: '退回补充',
      DONE: '办结', CANCEL: '撤回申请',
    },
    flow: { ONE: '教务审批', TWO: '担当老师 → 教务' },
    step: { teacher: '担当老师审批', office: '教务审批' },
    type: '申请类型', typeName: '类型名称', preset: '预置', process: '审批流程',
    fields: '表单字段', needFile: '必须上传附件', attachments: '申请附件', resultFiles: '办理结果文件',
    setupHint: '预置类型默认停用。启用后，适用校区的学员可以提交申请。修改设置只影响新申请。',
    teacherHint: '没有担当老师的学员直接由教务审批。',
    manualHint: '办结后请按需手动更新学员档案，系统不会自动更改学籍。',
    fileHint: '最多 5 份：PDF、JPG、PNG、WebP、Word 或 Excel。',
    fileNeeded: '请上传申请附件', limit: '最多上传 5 份文件', mustAgree: '请勾选确认',
    available: '可申请的事项', mine: '我的申请', pending: '待我审批', processing: '待办理',
    noTypes: '暂未开放新的申请', empty: '暂无申请记录', apply: '填写申请', submittedAt: '提交时间',
    version: '第 {n} 版', history: '处理记录', previous: '查看修改前的内容', result: '办理结果',
    note: '审批意见', reason: '请填写理由', search: '姓名或学号', confirm: '确认执行「{action}」？',
  },
}
