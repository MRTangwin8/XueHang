/**
 * 行业模板数据（纯数据，不访问数据库；安装向导在建库前即可读取）。
 * 导入逻辑见 presets.ts。
 */
import { DICTS, EDITABLE_DICTS, type EditableDictKey } from '../dict'
import type { EduConfig, ExamTypeDef, FieldConf, GradeTemplate, ProfileField, SubjectDef } from './educonfig'

export const PRESET_RULES = ['intakeEnabled', 'residenceEnabled', 'workHoursEnabled', 'academicEnabled', 'billingEnabled', 'guardianEnabled'] as const
export type PresetRule = (typeof PRESET_RULES)[number]

export interface Preset {
  id: string
  rules: PresetRule[]
  name: string
  description: string
  edu: Omit<EduConfig, 'preset' | 'customFields'>
  dicts: Partial<Record<EditableDictKey, string[]>>
  /** 教授课程：分类 → 课程名 */
  subjects: Record<string, string[]>
}

export const PRESET_PARTS = ['exams', 'grades', 'profile', 'dicts', 'subjects'] as const
export type PresetPart = (typeof PRESET_PARTS)[number]

// ------------------------------------------------------------------
// 构造工具
// ------------------------------------------------------------------
const sub = (key: string, name: string, max: number, extra: Partial<SubjectDef> = {}): SubjectDef => ({ key, name, max, ...extra })
export const exam = (e: Partial<ExamTypeDef> & Pick<ExamTypeDef, 'code' | 'name'>): ExamTypeDef => ({
  group: '',
  levels: [],
  scoreMax: null,
  scoreStep: 1,
  subjects: [],
  totalMode: 'sum',
  maxAttempts: 1,
  months: [],
  hidden: false,
  ...e,
})
const tpl = (id: string, name: string, subjects: SubjectDef[], totalMode: GradeTemplate['totalMode'] = 'sum', scoreStep = 1): GradeTemplate => ({
  id,
  name,
  subjects,
  totalMode,
  scoreStep,
})
const single = tpl('single', '单科测验', [sub('score', '成绩', 100)])

// 内置默认字典（导入时 DICTS 尚未被后台设置覆盖）
const BUILTIN_DICTS = Object.fromEntries(EDITABLE_DICTS.map((k) => [k, [...(DICTS[k] as readonly string[])]])) as Record<EditableDictKey, string[]>
const pick = (o: Record<EditableDictKey, string[]>, keys: EditableDictKey[]) => Object.fromEntries(keys.map((k) => [k, o[k]])) as Partial<Record<EditableDictKey, string[]>>

const EJU_SUBJECTS = [
  sub('japanese', '日语', 400, { highlight: true }),
  sub('writing', '记述', 50),
  sub('general', '综合科目', 200),
  sub('math1', '数学1', 200),
  sub('math2', '数学2', 200),
  sub('physics', '物理', 100),
  sub('chemistry', '化学', 100),
  sub('biology', '生物', 100),
]
const JLPT_LEVELS = ['N1', 'N2', 'N3', 'N4', 'N5']
const jlpt = (withSections: boolean) =>
  exam({
    code: 'JLPT',
    name: '日语能力考试 JLPT',
    group: '语言能力',
    levels: JLPT_LEVELS,
    scoreMax: 180,
    months: [7, 12],
    subjects: withSections ? [sub('vocab', '言语知识', 60), sub('reading', '读解', 60), sub('listening', '听解', 60)] : [],
    maxAttempts: withSections ? 6 : 1,
  })
const ielts = exam({
  code: 'IELTS', name: '雅思 IELTS', group: '英语能力', scoreMax: 9, scoreStep: 0.5, totalMode: 'avg', maxAttempts: 6,
  subjects: [sub('listening', '听力', 9), sub('reading', '阅读', 9), sub('writing', '写作', 9), sub('speaking', '口语', 9)],
})
const toefl = exam({
  code: 'TOEFL', name: '托福 TOEFL（120 分制）', group: '英语能力', scoreMax: 120, maxAttempts: 6,
  subjects: [sub('reading', '阅读', 30), sub('listening', '听力', 30), sub('speaking', '口语', 30), sub('writing', '写作', 30)],
})
const toefl6 = exam({
  code: 'TOEFL6', name: '托福 TOEFL（1～6 分制）', group: '英语能力', scoreMax: 6, scoreStep: 0.5, totalMode: 'avg', maxAttempts: 6,
  subjects: toefl.subjects.map((s) => ({ ...s, max: 6 })),
})
const toeic = exam({
  code: 'TOEIC', name: '托业 TOEIC', group: '英语能力', scoreMax: 990, scoreStep: 5, maxAttempts: 6,
  subjects: [sub('listening', '听力', 495), sub('reading', '阅读', 495)],
})
const other = (hidden = true) => exam({ code: 'OTHER', name: '其他证书 / 竞赛', group: '其他', maxAttempts: 10, hidden })

const f = (o: Partial<Record<ProfileField, FieldConf>>) => o
const jlptMany = { ...jlpt(false), maxAttempts: 6 }
const eju = exam({ code: 'EJU', name: 'EJU 日本留学考试', group: '升学考试', subjects: EJU_SUBJECTS, maxAttempts: 3, months: [6, 11] })
const jft = exam({ code: 'JFT', name: 'JFT-Basic', group: '语言能力', scoreMax: 250, maxAttempts: 6 })
const theory = tpl('theory-practice', '理论 + 实操', [sub('theory', '理论', 100), sub('practice', '实操', 100)])
const jlptMock = tpl('jlpt', 'JLPT 模考', [sub('vocab', '言语知识', 60, { pass: 19 }), sub('reading', '读解', 60, { pass: 19 }), sub('listening', '听解', 60, { pass: 19 })])
const toefl6Mock = tpl('toefl6', '托福模考（1～6 分制）', toefl6.subjects, 'avg', 0.5)
const ieltsMock = tpl('ielts', '雅思模考', ielts.subjects, 'avg', 0.5)
const primary = [sub('japanese', '国语', 100), sub('math', '算数', 100), sub('science', '理科', 100), sub('social', '社会', 100)]
const junior = [primary[0], sub('math', '数学', 100), sub('english', '英语', 100), ...primary.slice(2)]
const sat = [sub('readingWriting', '阅读与写作', 800), sub('math', '数学', 800)]
const art = [sub('sketch', '素描', 100), sub('color', '色彩', 100), sub('design', '设计', 100)]

// ------------------------------------------------------------------
// 模板
// ------------------------------------------------------------------
export const PRESETS: Preset[] = [
  {
    id: 'jp-juku',
    rules: [],
    name: '日本升学私塾',
    description: '面向赴日留学生的升学辅导：JLPT / EJU（多回、分科）/ 英语考试，学部·大学院志望与合格校管理。',
    edu: {
      examTypes: [
        jlpt(false),
        eju,
        exam({ code: 'TOEFL', name: '托福 TOEFL', group: '英语能力', scoreMax: 120 }),
        exam({ code: 'TOEIC', name: '托业 TOEIC', group: '英语能力', scoreMax: 990, scoreStep: 5 }),
        exam({ code: 'IELTS', name: '雅思 IELTS', group: '英语能力', scoreMax: 9, scoreStep: 0.5 }),
        other(),
      ],
      gradeTemplates: [
        tpl('eju-arts', 'EJU 文科模考', [sub('japanese', '日语', 400), sub('writing', '记述', 50), sub('general', '综合科目', 200), sub('math1', '数学1', 200)]),
        tpl('eju-science', 'EJU 理科模考', [sub('japanese', '日语', 400), sub('writing', '记述', 50), sub('math2', '数学2', 200), sub('physics', '物理', 100), sub('chemistry', '化学', 100)]),
        jlptMock,
        single,
      ],
      profileFields: {},
    },
    dicts: pick(BUILTIN_DICTS, ['educations', 'subjectCategories', 'targetDegrees', 'visaStatuses', 'docTypes', 'assessmentKinds']),
    subjects: {
      EJU: ['EJU日语', 'EJU文综', 'EJU文科数学', 'EJU生物', 'EJU物理', 'EJU化学', 'EJU理科数学'],
      语言与通识: ['JLPT', 'MBA', '英语', '国语', '世界史', '日本史'],
      TA: ['学部文科TA', '学部理科TA', '大学院文科TA', '大学院理科TA', '学部美术TA', '大学院美术TA'],
      大学院文科: ['大学院日本语教育学', '大学院教育学', '大学院经济学', '大学院经营学', '大学院国际关系学', '大学院社会学', '大学院传媒'],
      大学院理科: ['大学院电子电气', '大学院高数', '大学院情报', '大学院土木工程', '大学院生物', '大学院建筑'],
      美术: ['设计', '纯艺', 'ACG', '日式素描', '服装', '映像写真', '作品集排版'],
    },
  },
  {
    id: 'jp-language-school',
    name: '日本语学校',
    description: '日语分班、学期考核与升学辅导，跟踪入学手续、在留和升学就职结果。',
    rules: ['intakeEnabled', 'residenceEnabled', 'workHoursEnabled', 'billingEnabled'],
    edu: {
      examTypes: [
        // N4 / N5 的言语知识和读解合并计分（满分 120），N1～N3 分开
        { ...jlpt(true), subjects: [...jlpt(true).subjects, sub('combined', '言语知识·读解（N4 / N5）', 120)] },
        eju,
        exam({ code: 'JTEST', name: 'J.TEST', group: '语言能力', levels: ['特A', 'A', '準A', 'B', '準B', 'C', 'D', 'E', 'F', 'G'], scoreMax: 1000, maxAttempts: 6 }),
        exam({ code: 'NAT', name: 'NAT-TEST', group: '语言能力', levels: ['1Q', '2Q', '3Q', '4Q', '5Q'], scoreMax: 180, maxAttempts: 6 }),
        exam({ code: 'BJT', name: 'BJT 商务日语', group: '语言能力', scoreMax: 800, levels: ['J1+', 'J1', 'J2', 'J3', 'J4', 'J5'], maxAttempts: 6 }),
        jft, other(false),
      ],
      gradeTemplates: [
        tpl('term', '期中 / 期末', [sub('vocab', '文字词汇', 100), sub('grammar', '语法', 100), sub('reading', '读解', 100), sub('listening', '听解', 100), sub('speaking', '会话', 100), sub('writing', '作文', 100)]),
        tpl('placement', '分班测试', [sub('written', '笔试', 100), sub('interview', '面试', 100)]),
        jlptMock, tpl('eju-japanese', 'EJU 日语', [sub('japanese', '日语', 400), sub('writing', '记述', 50)]), single,
      ],
      profileFields: f({
        languageSchool: { label: '来日前日语学习机构', required: false }, subjectCategory: { label: '班级程度' }, researchTheme: { hidden: true },
        targetDegree: { label: '目标' }, admissions: { label: '升学 / 就职结果' },
      }),
    },
    dicts: {
      ...pick(BUILTIN_DICTS, ['educations', 'visaStatuses']),
      subjectCategories: ['初级', '初中级', '中级', '中上级', '上级'],
      targetDegrees: ['大学', '大学院', '短期大学', '专门学校', '就职', '回国'],
      assessmentKinds: ['分班测试', '小测', '期中考试', '期末考试', 'JLPT 模考', 'EJU 模考', '其他'],
      docTypes: ['志望理由书', '研究计划书', '履历书', '小论文', '其他'],
    },
    subjects: {
      日本語: ['文字・語彙', '文法', '読解', '聴解', '会話', '作文'],
      進路指導: ['JLPT対策', 'EJU日本語', 'ビジネス日本語', '面接対策'],
    },
  },
  {
    id: 'jp-college',
    name: '大学 / 专门学校',
    description: '学期制教务：选课、学分、平时与期末成绩、实操考核和毕业去向。',
    rules: ['academicEnabled', 'residenceEnabled', 'billingEnabled'],
    edu: {
      examTypes: [jlptMany, eju, toeic, other(false)],
      gradeTemplates: [tpl('term', '平时 + 期末', [sub('attendance', '出席', 20), sub('homework', '作业', 30), sub('final', '期末', 50)]), theory, single],
      profileFields: f({
        targetUniversity: { hidden: true }, targetMajor: { hidden: true }, targetDegree: { hidden: true }, researchTheme: { hidden: true },
        languageSchool: { label: '入学前学校', required: false }, subjectCategory: { label: '在籍类型' }, admissions: { label: '毕业去向' },
      }),
    },
    dicts: {
      ...pick(BUILTIN_DICTS, ['educations', 'visaStatuses']),
      subjectCategories: ['学部', '专门课程', '大学院', '留学生别科', '科目等履修生', '交换留学'],
      assessmentKinds: ['小测', '报告', '期中考试', '期末考试', '补考', '其他'],
      docTypes: ['报告', '毕业论文', '研究计划书', '履历书', '其他'],
    },
    subjects: { 一般教養: ['日本語', '英語', '情報リテラシー'], 専門教育: ['経営学', '簿記', 'プログラミング', '実習', '卒業研究'] },
  },
  {
    id: 'jp-gakushujuku',
    name: '日本学习塾（小中高）',
    description: '日本小学、初中和高中学科辅导，跟踪升学考试、模考与各类检定成绩。',
    rules: ['guardianEnabled', 'billingEnabled'],
    edu: {
      examTypes: [
        exam({ code: 'CHUGAKU', name: '中学入学考试', group: '升学考试', subjects: primary, maxAttempts: 6 }),
        exam({ code: 'KOKO', name: '高中入学考试', group: '升学考试', subjects: junior, maxAttempts: 6 }),
        exam({
          code: 'KYOTSU', name: '大学入学共通测试', group: '升学考试', months: [1], totalMode: 'manual', maxAttempts: 3,
          subjects: [
            sub('japanese', '国语', 200), sub('math1', '数学ⅠA', 100), sub('math2', '数学ⅡBC', 100),
            sub('reading', '英语阅读', 100), sub('listening', '英语听力', 100), sub('physics', '物理', 100),
            sub('chemistry', '化学', 100), sub('biology', '生物', 100), sub('earth', '地学', 100), sub('basicScience', '理科基础', 100),
            sub('geography', '地理', 100), sub('japan', '日本史', 100), sub('world', '世界史', 100), sub('politics', '公共与政治经济', 100), sub('ethics', '公共与伦理', 100), sub('info', '信息Ⅰ', 100),
          ],
        }),
        exam({ code: 'EIKEN', name: '英检', group: '证书', levels: ['1級', '準1級', '2級', '準2級プラス', '準2級', '3級', '4級', '5級'], maxAttempts: 10 }),
        exam({ code: 'KANKEN', name: '汉检', group: '证书', levels: ['1級', '準1級', '2級', '準2級', '3級', '4級', '5級', '6級', '7級', '8級', '9級', '10級'], maxAttempts: 10 }),
        exam({ code: 'SUKEN', name: '数检', group: '证书', levels: ['1級', '準1級', '2級', '準2級', '3級', '4級', '5級', '6級', '7級', '8級', '9級', '10級', '11級'], maxAttempts: 10 }),
        other(false),
      ],
      gradeTemplates: [tpl('primary', '小学 4 科', primary), tpl('junior', '初中 5 科', junior), tpl('senior', '高中模考（英数国）', [junior[2], junior[1], junior[0]].map((s) => ({ ...s, max: 200 }))), single],
      profileFields: f({
        nameAlt: { label: '假名' }, wechat: { hidden: true }, qq: { hidden: true }, visaStatus: { hidden: true }, arrivedAt: { hidden: true },
        phoneCn: { label: '家长电话' }, emergency: { label: '监护人' }, education: { label: '年级', required: true },
        languageSchool: { label: '就读学校', required: true }, subjectCategory: { label: '辅导类型' },
        graduatedSchool: { hidden: true }, graduatedMajor: { hidden: true }, graduatedAt: { hidden: true },
        targetUniversity: { label: '目标学校' }, targetMajor: { hidden: true }, targetDegree: { label: '升学目标' },
        researchTheme: { hidden: true }, admissions: { label: '升学结果' },
      }),
    },
    dicts: {
      educations: ['小1', '小2', '小3', '小4', '小5', '小6', '中1', '中2', '中3', '高1', '高2', '高3', '既卒'],
      subjectCategories: ['全科辅导', '单科辅导', '升学班', '一对一'], targetDegrees: ['中学升学', '高中升学', '大学升学', '其他'],
      docTypes: ['志望理由书', '小论文', '作文', '其他'],
      assessmentKinds: ['小测', '单元测试', '期中考试', '期末考试', '模拟考试', '其他'],
    },
    subjects: { 小学生: ['小学国語', '算数', '小学理科', '小学社会'], 中学生: ['中学国語', '中学数学', '中学英語', '中学理科', '中学社会'], 高校生: ['高校英語', '高校数学', '高校国語', '物理', '化学', '生物', '地理', '日本史', '世界史', '情報Ⅰ'] },
  },
  {
    id: 'cn-k12',
    rules: [],
    name: '中国中小学培训机构',
    description: '小学 / 初中 / 高中学科辅导：语数外及理化生政史地，月考、期中期末、中考高考成绩跟踪。',
    edu: {
      examTypes: [
        exam({
          code: 'ZHONGKAO', name: '中考', group: '升学考试', months: [6],
          subjects: [sub('chinese', '语文', 120), sub('math', '数学', 120), sub('english', '英语', 120), sub('physics', '物理', 100), sub('chemistry', '化学', 100), sub('politics', '道德与法治', 100), sub('history', '历史', 100)],
        }),
        exam({
          code: 'GAOKAO', name: '高考', group: '升学考试', months: [6],
          subjects: [
            sub('chinese', '语文', 150), sub('math', '数学', 150), sub('english', '英语', 150),
            sub('physics', '物理', 100), sub('chemistry', '化学', 100), sub('biology', '生物', 100),
            sub('politics', '政治', 100), sub('history', '历史', 100), sub('geography', '地理', 100),
          ],
        }),
        exam({ code: 'CAMBRIDGE', name: '剑桥英语 KET / PET', group: '英语能力', levels: ['KET', 'PET', 'FCE'], scoreMax: 230, maxAttempts: 3 }),
        exam({ code: 'CONTEST', name: '学科竞赛', group: '其他', levels: ['国家级', '省级', '市级', '区级'], maxAttempts: 10 }),
      ],
      gradeTemplates: [
        tpl('primary', '小学语数英', [sub('chinese', '语文', 100), sub('math', '数学', 100), sub('english', '英语', 100)]),
        tpl('junior', '初中五科', [sub('chinese', '语文', 120), sub('math', '数学', 120), sub('english', '英语', 120), sub('physics', '物理', 100), sub('chemistry', '化学', 100)]),
        tpl('senior-science', '高中（物化生）', [sub('chinese', '语文', 150), sub('math', '数学', 150), sub('english', '英语', 150), sub('physics', '物理', 100), sub('chemistry', '化学', 100), sub('biology', '生物', 100)]),
        tpl('senior-arts', '高中（政史地）', [sub('chinese', '语文', 150), sub('math', '数学', 150), sub('english', '英语', 150), sub('politics', '政治', 100), sub('history', '历史', 100), sub('geography', '地理', 100)]),
        single,
      ],
      profileFields: f({
        nameAlt: { hidden: true },
        visaStatus: { hidden: true },
        arrivedAt: { hidden: true },
        phoneCn: { label: '家长电话' },
        emergency: { label: '监护人' },
        education: { label: '年级', required: true },
        languageSchool: { label: '就读学校', required: true },
        subjectCategory: { label: '辅导类型' },
        graduatedSchool: { hidden: true },
        graduatedMajor: { hidden: true },
        graduatedAt: { hidden: true },
        targetUniversity: { label: '目标学校' },
        targetMajor: { hidden: true },
        targetDegree: { label: '升学目标' },
        researchTheme: { hidden: true },
        admissions: { label: '升学结果' },
      }),
    },
    dicts: {
      educations: ['一年级', '二年级', '三年级', '四年级', '五年级', '六年级', '初一', '初二', '初三', '高一', '高二', '高三', '其他'],
      subjectCategories: ['全科辅导', '单科辅导', '培优', '竞赛', '艺术素养', '编程科技'],
      targetDegrees: ['小升初', '中考', '高考', '竞赛', '其他'],
      docTypes: ['作文', '周记', '读书笔记', '其他'],
      assessmentKinds: ['课堂小测', '单元测试', '月考', '期中考试', '期末考试', '模拟考试', '入学测试', '其他'],
    },
    subjects: {
      小学: ['小学语文', '小学数学', '小学英语'],
      初中: ['初中语文', '初中数学', '初中英语', '初中物理', '初中化学'],
      高中: ['高中语文', '高中数学', '高中英语', '高中物理', '高中化学', '高中生物', '高中政治', '高中历史', '高中地理'],
      素质拓展: ['编程', '书法', '美术', '口才'],
    },
  },
  {
    id: 'language',
    rules: [],
    name: '语言培训机构',
    description: '雅思 / 托福 / 托业 / 四六级 / 日语及小语种：分项成绩（含雅思均分算法）、多次考试、模考分析。',
    edu: {
      examTypes: [
        ielts,
        toefl,
        toefl6,
        toeic,
        exam({ code: 'CET4', name: '大学英语四级 CET-4', group: '英语能力', scoreMax: 710, months: [6, 12], maxAttempts: 6, subjects: [sub('listening', '听力', 248.5), sub('reading', '阅读', 248.5), sub('writing', '写作与翻译', 213)] }),
        exam({ code: 'CET6', name: '大学英语六级 CET-6', group: '英语能力', scoreMax: 710, months: [6, 12], maxAttempts: 6, subjects: [sub('listening', '听力', 248.5), sub('reading', '阅读', 248.5), sub('writing', '写作与翻译', 213)] }),
        jlpt(true),
        other(false),
      ],
      gradeTemplates: [
        ieltsMock,
        tpl('toefl', '托福模考', [sub('reading', '阅读', 30), sub('listening', '听力', 30), sub('speaking', '口语', 30), sub('writing', '写作', 30)]),
        toefl6Mock,
        tpl('toeic', '托业模考', [sub('listening', '听力', 495), sub('reading', '阅读', 495)]),
        jlptMock,
        single,
      ],
      profileFields: f({
        nameAlt: { label: '英文名' },
        visaStatus: { hidden: true },
        arrivedAt: { hidden: true },
        languageSchool: { label: '所在学校 / 单位' },
        subjectCategory: { label: '课程方向' },
        targetDegree: { label: '学习目的' },
        researchTheme: { hidden: true },
        admissions: { label: '录取 / 成果' },
      }),
    },
    dicts: {
      educations: ['初中', '高中', '中专', '大专', '本科', '硕士', '博士', '其他'],
      subjectCategories: ['雅思', '托福', '托业', '四六级', '日语', '韩语', '法语', '德语', '西班牙语', '少儿英语', '商务英语'],
      targetDegrees: ['留学', '升学', '求职', '移民', '兴趣'],
      docTypes: ['作文', '个人陈述', '推荐信', '简历', '其他'],
      assessmentKinds: ['入学分级测试', '课堂测验', '阶段测试', '全真模考', '结课考试', '其他'],
    },
    subjects: {
      英语: ['雅思听力', '雅思阅读', '雅思写作', '雅思口语', '托福', '托业', '四六级', '少儿英语', '商务英语'],
      小语种: ['日语', '韩语', '法语', '德语', '西班牙语'],
    },
  },
  {
    id: 'study-abroad',
    name: '欧美留学',
    description: '欧美院校申请、标准化考试和文书辅导。',
    rules: ['billingEnabled'],
    edu: {
      examTypes: [
        exam({ code: 'SAT', name: 'SAT', group: '升学考试', subjects: sat, maxAttempts: 6 }),
        exam({ code: 'ACT', name: 'ACT', group: '升学考试', subjects: [sub('english', '英语', 36), sub('math', '数学', 36), sub('reading', '阅读', 36)], totalMode: 'avg', scoreMax: 36, maxAttempts: 6 }),
        exam({ code: 'IB', name: 'IB', group: '升学考试', scoreMax: 45 }),
        exam({ code: 'ALEVEL', name: 'A-Level', group: '升学考试', levels: ['A*', 'A', 'B', 'C', 'D', 'E'], maxAttempts: 10 }),
        exam({ code: 'AP', name: 'AP', group: '升学考试', levels: ['5', '4', '3', '2', '1'], maxAttempts: 10 }),
        exam({ code: 'GRE', name: 'GRE', group: '升学考试', subjects: [sub('verbal', '语文推理', 170), sub('quant', '数量推理', 170), sub('writing', '分析性写作', 6)], totalMode: 'manual', scoreMax: 340, scoreStep: 0.5, maxAttempts: 6 }),
        exam({ code: 'GMAT', name: 'GMAT', group: '升学考试', scoreMax: 805, maxAttempts: 6 }),
        ielts, toefl, toefl6,
        exam({ code: 'DET', name: 'Duolingo English Test', group: '英语能力', scoreMax: 160, scoreStep: 5, maxAttempts: 6 }),
        exam({ code: 'PTE', name: 'PTE Academic', group: '英语能力', scoreMax: 90, maxAttempts: 6 }),
        other(false),
      ],
      gradeTemplates: [tpl('sat', 'SAT 模考', sat), ieltsMock, toefl6Mock, single],
      profileFields: f({
        nameAlt: { label: '英文名' }, visaStatus: { hidden: true }, arrivedAt: { hidden: true },
        languageSchool: { label: '就读学校', required: false }, subjectCategory: { label: '课程方向' }, admissions: { label: '录取结果' },
      }),
    },
    dicts: {
      educations: ['初中', '高中', '大专', '本科', '硕士', '博士', '其他'], subjectCategories: ['语言能力', '升学考试', '文书辅导', '其他'],
      targetDegrees: ['高中', '本科', '硕士', '博士', '其他'], docTypes: ['个人陈述', '活动列表', '推荐信', '简历', '补充文书', '其他'],
      assessmentKinds: ['入学分级测试', '课堂测验', '阶段测试', '全真模考', '其他'],
    },
    subjects: { 升学考试: ['SAT', 'ACT', 'IB', 'A-Level', 'AP', 'GRE', 'GMAT'], 英语: ['雅思', '托福'], 留学申请: ['文书辅导', '面试辅导'] },
  },
  {
    id: 'art',
    name: '美术·音乐培训',
    description: '美术与音乐实技考核、作品集评审、考级和比赛展览记录。',
    rules: ['billingEnabled'],
    edu: {
      examTypes: [
        exam({ code: 'ART', name: '美术实技考试', subjects: art, maxAttempts: 6 }), exam({ code: 'MUSICART', name: '音乐实技考试', maxAttempts: 6 }),
        exam({ code: 'ARTEXAM', name: '美术联考', subjects: [...art.slice(0, 2), sub('quick', '速写', 100)] }),
        exam({ code: 'MUSIC', name: '音乐考级', levels: ['1级', '2级', '3级', '4级', '5级', '6级', '7级', '8级', '9级', '10级'], maxAttempts: 10 }),
        exam({ code: 'CONTEST', name: '比赛与展览', maxAttempts: 10 }), other(false),
      ],
      gradeTemplates: [
        tpl('art', '美术实技', art), tpl('music', '音乐实技', [sub('performance', '演奏', 100), sub('theory', '乐理', 100), sub('ear', '视唱练耳', 100)]),
        tpl('portfolio', '作品集评审', [sub('idea', '创意', 30), sub('technique', '技法', 30), sub('completion', '完成度', 30), sub('expression', '表达', 10)]), single,
      ],
      profileFields: f({
        visaStatus: { hidden: true }, arrivedAt: { hidden: true }, languageSchool: { label: '就读学校', required: false },
        subjectCategory: { label: '课程方向' }, researchTheme: { hidden: true }, admissions: { label: '录取 / 成果' },
      }),
    },
    dicts: {
      educations: ['小学', '初中', '高中', '中专', '大专', '本科', '硕士', '其他'],
      subjectCategories: ['美术', '设计', '音乐', '其他'], targetDegrees: ['升学', '考级', '兴趣', '其他'],
      docTypes: ['作品集', '创作说明', '志望理由书', '其他'], assessmentKinds: ['课堂测验', '实技考试', '作品集评审', '其他'],
    },
    subjects: { 美术: ['素描', '色彩', '设计', '作品集辅导'], 音乐: ['声乐', '钢琴', '乐理', '视唱练耳'] },
  },
  {
    id: 'vocational',
    name: '职业资格与技能培训',
    description: '簿记、信息技术、特定技能与语言证书管理，支持理论和实操考核。',
    rules: ['billingEnabled'],
    edu: {
      examTypes: [
        exam({ code: 'BOKI', name: '日商簿记', group: '证书', levels: ['1級', '2級', '3級'], scoreMax: 100, maxAttempts: 10 }),
        exam({ code: 'IP', name: 'IT Passport', group: '证书', subjects: [sub('strategy', '战略类', 1000, { pass: 300 }), sub('management', '管理类', 1000, { pass: 300 }), sub('technology', '技术类', 1000, { pass: 300 })], totalMode: 'manual', scoreMax: 1000, maxAttempts: 10 }),
        exam({ code: 'FE', name: '基本情报技术者', group: '证书', subjects: [sub('a', '科目A', 1000, { pass: 600 }), sub('b', '科目B', 1000, { pass: 600 })], totalMode: 'manual', maxAttempts: 10 }),
        exam({ code: 'SSW', name: '特定技能评价考试', group: '证书', levels: ['1号合格', '2号合格', '不合格'], maxAttempts: 10 }),
        jft, jlptMany, toeic, exam({ code: 'CERT', name: '其他证书', group: '证书', maxAttempts: 10 }),
      ],
      gradeTemplates: [theory, tpl('boki3', '日商簿记 3 级模考', [sub('commercial', '商业簿记', 100, { pass: 70 })]), tpl('boki2', '日商簿记 2 级模考', [sub('commercial', '商业簿记', 60, { pass: 42 }), sub('industrial', '工业簿记', 40, { pass: 28 })]), single],
      profileFields: f({
        languageSchool: { label: '所在学校 / 单位', required: false },
        subjectCategory: { label: '课程方向' }, targetUniversity: { hidden: true }, targetMajor: { hidden: true },
        targetDegree: { label: '学习目的' }, researchTheme: { hidden: true }, admissions: { hidden: true },
      }),
    },
    dicts: {
      educations: ['初中', '高中', '中专', '大专', '本科', '硕士', '博士', '其他'],
      docTypes: ['履历书', '职务经历书', '报告', '其他'],
      subjectCategories: ['簿记', '信息技术', '特定技能', '语言能力', '其他'], targetDegrees: ['考证', '求职', '升学', '其他'],
      assessmentKinds: ['课堂测验', '阶段考核', '模拟考试', '结课考核', '其他'],
    },
    subjects: { 簿记: ['商业簿记', '工业簿记'], 信息技术: ['IT Passport', '基本情报技术者'], 特定技能: ['理论', '实操'], 语言能力: ['JFT-Basic', 'JLPT', '托业'] },
  },
  {
    id: 'general',
    rules: [],
    name: '通用培训机构（精简）',
    description: '职业技能、兴趣培训等：精简档案字段，通用证书记录与理论 / 实操考核。',
    edu: {
      examTypes: [exam({ code: 'CERT', name: '证书 / 等级考试', group: '证书', maxAttempts: 10 })],
      gradeTemplates: [theory, single],
      profileFields: f({
        nameAlt: { hidden: true },
        phoneCn: { hidden: true },
        qq: { hidden: true },
        visaStatus: { hidden: true },
        arrivedAt: { hidden: true },
        graduatedMajor: { hidden: true },
        graduatedAt: { hidden: true },
        languageSchool: { label: '所在学校 / 单位' },
        subjectCategory: { label: '课程方向' },
        targetUniversity: { hidden: true },
        targetMajor: { hidden: true },
        targetDegree: { hidden: true },
        researchTheme: { hidden: true },
        admissions: { hidden: true },
      }),
    },
    dicts: {
      educations: ['初中', '高中', '中专', '大专', '本科', '硕士', '博士', '其他'],
      subjectCategories: ['基础班', '提高班', '精品班', '一对一'],
      assessmentKinds: ['课堂测验', '阶段考核', '结课考核', '其他'],
    },
    subjects: { 通用: ['基础课程', '进阶课程', '一对一辅导'] },
  },
]

export const DEFAULT_PRESET = 'jp-juku'
export const findPreset = (id: string) => PRESETS.find((p) => p.id === id)

export function presetRuleError(id: string, rules: PresetRule[], residenceEnabled = false) {
  const preset = findPreset(id)
  if (!preset) return '行业模板不存在'
  if (rules.some((key) => !preset.rules.includes(key))) return '只能开启该模板推荐的功能'
  if (rules.includes('workHoursEnabled') && !residenceEnabled && !rules.includes('residenceEnabled')) return '启用打工时间管理需要先启用在留管理'
}

/** 模板摘要（给前端预览） */
export function presetSummaries() {
  return PRESETS.map((p) => ({
    id: p.id,
    rules: p.rules,
    name: p.name,
    description: p.description,
    examTypes: p.edu.examTypes.filter((e) => !e.hidden).map((e) => e.name),
    gradeTemplates: p.edu.gradeTemplates.map((t) => t.name),
    dicts: p.dicts,
    subjects: p.subjects,
    profileFields: p.edu.profileFields,
  }))
}

