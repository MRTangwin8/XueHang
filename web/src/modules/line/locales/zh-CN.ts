export default {
  line: {
    title: 'LINE 通知', settings: 'LINE 通知设置', bind: '绑定 LINE', unbind: '解绑',
    confirm: '解绑后将不再收到 LINE 通知，确定解绑吗？', bound: '已绑定', time: '绑定时间',
    intro: '绑定后，学校的重要提醒也会发到你的 LINE。', guide: '扫码添加学校为好友，再将下方绑定码发给学校官方账号。',
    manual: '请将下方绑定码发给学校的 LINE 官方账号。', open: '打开 LINE 发送绑定码', friend: '添加好友',
    remain: '剩余 {time}', expired: '绑定码已过期', renew: '重新生成',
    first: '1. 连接学校官方账号', setup: '在 LINE Developers 创建 Messaging API 频道，将两个密钥填在这里。',
    configured: '已保存，留空保留原值', check: '保存并检查连接', checked: '已连接', second: '2. 设置 Webhook',
    copy: '复制地址', copied: '地址已复制', copyManual: '请手动复制上方地址', hook: '把地址粘贴到频道的 Webhook URL，开启 Use webhook。启用通知后，点击 Verify 验证。',
    noSite: '请先在「邮件（SMTP）设置」中填写系统访问地址。', third: '3. 选择通知并启用', enabled: '启用 LINE 通知',
    privacy: "课程提醒显示标题和正文，课程公告只显示标题。其他通知只显示类别和登录链接。",
    kinds: { schedule: '课程变动与课前提醒', notice: '通知公告', study: '学习与成绩', billing: '学费', residence: '在留与打工', service: '面谈、文书、打印与申请', work: '教职工待办' },
    status: '连接状态', account: '官方账号', usage: '本月已用 / 额度', unlimited: '不限', error: '最近错误', count: '已绑定人数',
    test: '给自己发测试通知', sent: '测试通知已发送', saved: '设置已保存', list: '绑定列表', search: '姓名、工号或学号',
    person: '姓名', no: '工号或学号', testHint: '先在个人设置里绑定自己的 LINE。', monthly: '本月额度已用完', network: '网络连接失败',
    authError: '请检查频道密钥', limited: '请求过多，稍后重试',
  },
}
