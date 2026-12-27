export default {
  survey: {
    menu: {
      manage: "问卷与授课评价",
      mine: "我的授课评价",
      portal: "我的问卷"
    },
    kind: {
      GENERAL: "普通问卷",
      EVAL: "授课评价",
      PUBLIC: "公开问卷"
    },
    kindLabel: "问卷类型",
    status: {
      DRAFT: "草稿",
      WAITING: "未开始",
      OPEN: "进行中",
      CLOSED: "已结束",
      DONE: "已提交"
    },
    types: {
      SINGLE: "单选",
      MULTI: "多选",
      RATING: "评分",
      TEXT: "文字回答"
    },
    title: "问卷标题",
    create: "新建问卷",
    anonymous: "匿名",
    description: "问卷说明",
    thanksText: "提交后的感谢语",
    share: "结束后向主讲老师显示汇总",
    minShow: "每班最少答卷数（至少 3 份）",
    toLead: "经填写人同意，将联系方式登记为客户线索",
    help: "补充说明（选填）",
    up: "上移",
    down: "下移",
    saveDraft: "保存草稿",
    sync: "补加名单",
    remind: "催填",
    close: "结束问卷",
    confirm: {
      publish: "发布后题目和设置将锁定，系统会通知被指派的学员。确认发布？",
      close: "结束后不再接收回答。确认结束？",
      sync: "按原指派范围补加新学员，并保留原名单和回答。继续？",
      remind: "只提醒未交的学员，每 24 小时一次。发送提醒？"
    },
    notified: "已通知 {n} 位学员",
    report: "查看结果",
    responses: "已收 {n} 份",
    hidden: "本题回答人数不足，暂不显示",
    roster: "实名答卷",
    pending: "未提交",
    mineHint: "这里只显示已结束、允许分享且本班答卷数达到要求的授课评价。",
    portal: {
      renewed: '验证题已过期，已为你更换。填写的内容已保留，请回答新验证题后再次提交。',
      homeTitle: "待填问卷",
      empty: "暂无待填问卷",
      fill: "填写",
      confirm: "提交后不能修改。确认提交？",
      thanks: "感谢你的反馈！",
      privacy: "回答不关联姓名。请勿在文字回答中填写能识别你身份的信息。",
      contact: "如需课程咨询，可留下联系方式，也可全部留空。",
      consent: "我同意机构保存所填信息并联系我提供课程咨询。",
      unavailable: "问卷暂不可填写，请确认链接或开放时间。"
    }
  }
}
