export default {
  "res": {
    "title": "在留信息",
    "list": "在留一览",
    "cases": "在留指导",
    "nationality": "国籍",
    "status": "在留资格",
    "expiresAt": "在留期限",
    "workPermit": "资格外活动许可",
    "workPermitAt": "许可日期",
    "passportExpiresAt": "护照有效期",
    "cardLast4": "在留卡末四位",
    "current": "本月",
    "previous": "上月",
    "recent": "近三个月",
    "cumulative": "入学以来出席率",
    "expected": "应出席课时",
    "attended": "出席课时",
    "leave": "请假课时",
    "class": "班级",
    "days": "几天内到期",
    "day": "天",
    "below": "出席率低于 (%)",
    "history": "变更历史",
    "OPEN": "待处理",
    "CLOSED": "已处理",
    "record": "指导记录",
    "interview": "面谈记录编号（可选）",
    "guardian": "保护者简报",
    "monthly": "月度简报",
    "low": "出席率预警",
    "expiry": "在留期限提醒",
    "monthlyRate": "月度出席率",
    "send": "发送查看链接",
    "revoke": "撤销链接",
    "privacy": "保护者隐私设置",
    "privacyHint": "选择允许保护者查看的内容。关闭出勤或成绩也会隐藏整份学习报告。",
    "minor": "学校不允许未满 18 岁的学员关闭共享。",
    "invalid": "链接不可用，请联系学校",
    "absent": "缺考",
    "residenceHint": "开启后按校区提醒到期，并按课时统计出席率。关闭时保留数据并停止提醒。",
    "guardianHint": "通过邮件发送限时只读链接，需配置 SMTP 和系统访问地址。未填写生日时允许自行关闭共享。"
  },
  "system": {
    "rules": {
      "groups": {
        "residence": "在留信息",
        "guardian": "保护者简报"
      },
      "fields": {
        "residenceEnabled": "启用在留管理",
        "residencePortal": "学生端显示在留信息",
        "residenceRemindDays": "提前提醒天数（输入后回车）",
        "residenceUnitMinutes": "每课时分钟数",
        "residenceLeaveCounts": "请假算出席",
        "residenceLateRule": "每月每几次迟到或早退扣一课时（0 不扣）",
        "residenceIncludeVip": "计入 VIP 课次",
        "residenceThreshold": "出席率阈值 (%)",
        "residenceLowMonths": "连续低出席月数",
        "guardianEnabled": "启用保护者简报",
        "guardianMinorCanOptOut": "未满 18 岁可关闭共享",
        "guardianLinkDays": "链接有效天数"
      }
    },
    "dicts": {
      "residenceStatuses": "在留资格"
    },
    "permGroups": {
      "residence": "在留信息"
    },
    "perms": {
      "residence": {
        "view": "查看在留信息",
        "manage": "编辑、导出与在留指导"
      }
    }
  },
  "home": {
    "todos": {
      "residence": "在留指导"
    }
  }
}
