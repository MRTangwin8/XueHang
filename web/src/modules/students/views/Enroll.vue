<script setup lang="ts">
import { useI18n } from 'vue-i18n'
/**
 * 新学员报名：① 学员档案 → ② 项目缴费 → 完成（显示学号与学生端初始密码，仅显示一次）。
 * 支持 ?customerId= 从客户信息预填（读取失败时需重试）。
 * 第一步只做本地校验；第二步提交时依次创建学员与订单，订单失败可重试（不会重复建档）。
 */
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { http } from '@/api/http'
import { useAuth } from '@/stores/auth'
import BatchImport from '@/components/BatchImport.vue'
import { useDict } from '@/stores/dict'
import { money } from '@/utils/format'
import DictTag from '@/components/DictTag.vue'
import OrderForm from '@/modules/orders/components/OrderForm.vue'
import OrderDrawer from '@/modules/orders/components/OrderDrawer.vue'
import { ordersApi, type Quote } from '@/modules/orders/api'
import { courseNames, originalSubmission, outstanding, requestId, submission } from '@/modules/orders/charges'
import StudentForm from '../components/StudentForm.vue'
import { emptyStudentForm, studentPayload, studentsApi, type StudentFormModel } from '../api'

const { t } = useI18n()

const route = useRoute()
const router = useRouter()
const auth = useAuth()
const dict = useDict()

const quotes = ref<Quote[]>([])
const quoteId = ref<number>()
const selected = computed(()=>quotes.value.find(q=>q.id===quoteId.value))
const resetKey = ref(0)
const step = ref(0)
const form = ref<StudentFormModel>(emptyStudentForm())
const studentRef = ref<InstanceType<typeof StudentForm>>()
const orderRef = ref<InstanceType<typeof OrderForm>>()
const saving = ref(false)
let orderRequest = requestId()
const customer = ref<{ id: number; name: string } | null>(null)
/** 已创建的学员（第二步订单失败后重试时复用） */
const created = ref<Awaited<ReturnType<typeof studentsApi.create>> | null>(null)
const organization = ref<CustomerLite['organization']>(null)
const canDelegate = computed(() => auth.can(['student.all', 'order.all']) || (auth.can('teacher.students') &&
  [form.value.mainTeacherId, form.value.contractTeacherId].includes(auth.me?.id ?? -1)))
watch(canDelegate, allowed => { if (!allowed) form.value.salesId = auth.me?.id ?? null })
let savedProfile = ''
const result = ref<Awaited<ReturnType<typeof ordersApi.create>> | null>(null)
const original = ref<ReturnType<typeof originalSubmission>>()
const payOpen = ref(false)

interface CustomerLite {
  organization: { id: number; name: string } | null
  id: number; name: string; gender: string | null; phone: string | null; wechat: string | null; qq: string | null; email: string | null
  campusId: number | null; education: string | null; currentSchool: string | null; subjectCategory: string | null; targetSchool: string | null
  channelId: number | null; organizationId: number | null; ownerId: number | null; studentId: number | null
}

const top = ref<HTMLElement>()
const scrollTop = () => nextTick(() => top.value?.scrollIntoView())
const pending = ref(true), failed = ref(false), existing = ref<number>()
const existingName = ref('')
let revision = 0
async function refreshOrder() {
  const order = result.value
  if (!order) return
  const seq = ++revision
  const fresh = await ordersApi.get(order.id)
  if (seq === revision && order === result.value) Object.assign(order, fresh)
}
async function another() {
  await router.replace({ path: route.path })
  resetAll()
  scrollTop()
}
function resetAll() {
  resetKey.value++
  quoteId.value=undefined
  quotes.value=[]
  form.value = emptyStudentForm()
  form.value.salesId = auth.me?.id ?? null
  form.value.campusId = auth.me?.campusId ?? null
  step.value = 0
  created.value = null
  organization.value = null
  result.value = null
  original.value = undefined
  customer.value = null
}

async function prefill() {
  pending.value = true
  failed.value = false
  try {
    await dict.load()
    resetAll()
    if (route.query.customerId === undefined && route.query.quoteId === undefined) return
    const cid = Number(route.query.customerId) || (route.query.quoteId ? (await ordersApi.quote(Number(route.query.quoteId))).customerId : 0)
    if (!Number.isSafeInteger(cid) || cid <= 0) { failed.value = true; return }
    const c = (await http.get<CustomerLite>(`/crm/customers/${cid}`, { silent: true } as object)).data
    if (c.studentId) {
      existing.value = c.studentId
      existingName.value = c.name
      return
    }
    customer.value = { id: c.id, name: c.name }
    const f = form.value
    f.name = c.name ?? ''
    f.gender = c.gender
    f.phone = c.phone ?? ''
    f.wechat = c.wechat ?? ''
    f.qq = c.qq ?? ''
    f.email = c.email ?? ''
    if (c.campusId) f.campusId = c.campusId
    if (c.education && dict.options('educations').some((o) => o.value === c.education)) f.education = c.education
    if (c.subjectCategory && dict.options('subjectCategories').some((o) => o.value === c.subjectCategory)) f.subjectCategory = c.subjectCategory
    if (c.currentSchool) f.graduatedSchool = c.currentSchool
    if (c.targetSchool) f.targetUniversity = c.targetSchool
    f.channelId = c.channelId
    f.organizationId = c.organizationId
    organization.value = c.organization
    if (c.ownerId && canDelegate.value) f.salesId = c.ownerId
    quotes.value=(await ordersApi.quotes(cid)).filter(q=>q.status==='DRAFT'||q.status==='ACCEPTED')
    quoteId.value=route.query.quoteId ? quotes.value.find(q=>q.id===Number(route.query.quoteId))?.id : quotes.value.find(q=>q.status==='ACCEPTED')?.id
    if (route.query.quoteId && !quoteId.value) ElMessage.warning(t('orders.f.missing'))
  } catch {
    if (!customer.value) failed.value = true
    else if (route.query.quoteId) ElMessage.warning(t('orders.f.missing'))
  } finally {
    pending.value = false
  }
}

onMounted(prefill)

async function next() {
  if (await studentRef.value?.validate()) {
    step.value = 1
    scrollTop()
  }
}
function back() {
  step.value = 0
  scrollTop()
}

async function submit() {
  if (pending.value || existing.value || failed.value || saving.value || !orderRef.value || (route.query.customerId !== undefined && Number(route.query.customerId) !== customer.value?.id)) return
  saving.value = true
  let ordering = false
  try {
    if (!orderRef.value.validate()) return
    const order = submission(orderRef.value.payload(created.value?.id ?? 0))
    const profile = submission(studentPayload(form.value))
    const snapshot = JSON.stringify(profile)
    if (!created.value) {
      created.value = await studentsApi.create({ ...profile, customerId: customer.value?.id ?? null })
      scrollTop()
    } else if (savedProfile !== snapshot) {
      const saved = await studentsApi.update(created.value.id, { ...profile, updatedAt: created.value.updatedAt })
      created.value.updatedAt = saved.updatedAt
    }
    savedProfile = snapshot
    ordering = true
    const o = await ordersApi.create({ ...order, studentId: created.value.id, requestId: orderRequest })
    orderRequest = requestId()
    result.value = o
    step.value = 2
    scrollTop()
  } catch (err: any) {
    const previous = ordering && originalSubmission(err)
    if (previous) {
      original.value = previous
      orderRequest = requestId()
      payOpen.value = true
      return
    }
    if (ordering && created.value) ElMessage.warning(t('students.messages.studentRecordCreatedCorrectThePaymentDetails', { p1: created.value.studentNo }))
    if (ordering && quoteId.value && customer.value && err.response?.status === 409) {
      // 只刷新候选项，保留当前已填写的订单，重新选择后才带入新版报价。
      quotes.value = (await ordersApi.quotes(customer.value.id)).filter(q => q.status === 'DRAFT' || q.status === 'ACCEPTED')
    }
  } finally {
    saving.value = false
  }
}

async function copyAccount() {
  if (!created.value) return
  const text = t('students.messages.studentIdNinitialPasswordNstudentPortalPortal', { p1: created.value.studentNo, p2: created.value.initialPassword,
    p3: location.origin })
  try {
    await navigator.clipboard.writeText(text)
    ElMessage.success(t('students.messages.copied'))
  } catch {
    ElMessage.info(text)
  }
}
</script>

<template>
  <div ref="top" class="page enroll" v-loading="pending">
    <div v-if="failed || existing" class="page-card">
      <p v-if="existing">{{ t('students.messages.customerIsAlreadyAStudent', { p1: existingName }) }}</p>
      <p v-else>{{ t('students.messages.prefillFailed') }}</p>
      <el-button @click="router.back()">{{ t('common.back') }}</el-button>
      <el-button v-if="existing" type="primary" @click="router.push(`/students/${existing}`)">{{ t('students.messages.viewStudentRecord') }}</el-button>
      <el-button v-else type="primary" @click="prefill">{{ t('crm.messages.retryLoad') }}</el-button>
    </div>
    <template v-else-if="!pending">
    <div class="page-card steps-card">
      <el-steps :active="step" finish-status="success" align-center>
        <el-step :title="t('students.messages.studentRecord')" />
        <el-step :title="t('students.messages.coursePayment')" />
        <el-step :title="t('students.messages.complete')" />
      </el-steps>
    </div>
    <div v-if="created && step < 2" class="page-card tip">
      <h3 v-if="!original" class="page-title">{{ t('students.messages.pendingOrder') }}</h3>
      <el-alert v-else type="warning" :closable="false" :title="original.message">
        <el-button link type="primary" @click="payOpen = true">{{ t('students.messages.viewOrder') }} #{{ original.id }}</el-button>
        <OrderDrawer v-model="payOpen" :order-id="original.id" />
      </el-alert>
      <div class="acc">
        <div>{{ t('students.messages.studentIdPortalUsername') }}<b>{{ created.studentNo }}</b></div>
        <div>{{ t('students.messages.initialPortalPassword') }}<b class="pw">{{ created.initialPassword }}</b></div>
      </div>
      <p>{{ t('students.messages.theInitialPasswordIsShownOnlyOnce') }}</p>
      <div class="toolbar">
        <el-button type="primary" icon="CopyDocument" @click="copyAccount">{{ t('students.messages.copyAccountDetails') }}</el-button>
        <el-button :disabled="saving" @click="router.push(`/students/${created.id}`)">{{ t('students.messages.openProfile') }}</el-button>
      </div>
    </div>
    <el-alert v-else-if="customer && step < 2" type="info" show-icon :closable="false" class="tip">
      {{ t('students.messages.prefilledFromCustomerTheCustomerWillBe', { p1: customer.name }) }}
    </el-alert>
    <!-- ① 学员档案（用 v-show 保留填写内容） -->
    <div v-if="step<2 && (quotes.length || quoteId)" class="page-card tip quote-pick">
      <el-select v-model="quoteId" :disabled="saving" clearable :placeholder="t('orders.f.choose')" style="width:min(320px,100%)">
        <el-option v-for="q in quotes" :key="q.id" :value="q.id" :label="q.title+' · '+t('orders.f.'+q.status)+(q.expired?' · '+t('orders.f.expired'):'')" />
      </el-select>
      <span v-if="selected"> {{ t('orders.f.use',{title:selected.title}) }}</span>
      <span v-else-if="quoteId">{{ t('orders.f.missing') }}</span>
    </div>
    <div v-show="step === 0" class="page-card">
      <div class="toolbar"><h3 class="page-title">{{ t('students.messages.studentRecord') }}</h3>
        <BatchImport v-if="!customer && !route.query.customerId" kind="students" />
      </div>
      <StudentForm enroll ref="studentRef" v-model="form" :organization="organization" :fixed-sales="canDelegate ? undefined : auth.me?.name" />
      <div class="foot-bar">
        <el-button @click="router.back()">{{ t('common.cancel') }}</el-button>
        <el-button type="primary" @click="next">
          {{ t('students.messages.nextCoursePayment') }}
          <el-icon class="el-icon--right">
            <ArrowRight />
          </el-icon>
        </el-button>
      </div>
    </div>
    <!-- ② 项目缴费 -->
    <div v-show="step === 1" class="page-card">
      <h3 class="page-title">
        {{ t('students.messages.coursePayment') }}
        <span class="muted" style="font-weight: 400">
          {{ [form.name, form.languageSchool].filter(Boolean).join(' · ') }}
        </span>
      </h3>
      <OrderForm :key="resetKey+':'+quoteId" :initial="selected" ref="orderRef" :campus-id="form.campusId" :disabled="saving" />
      <div class="foot-bar">
        <el-button :disabled="saving" @click="back"><el-icon class="el-icon--left"><ArrowLeft /></el-icon>{{ t('students.messages.previous') }}</el-button>
        <el-button type="primary" :loading="saving" @click="submit">{{ original ? t('orders.messages.courseEnrollmentPayment') : created ? t('students.messages.resumeOrder') : t(orderRef?.withPayment ? 'students.messages.submitAndPay' : 'students.messages.submitEnrollment') }}</el-button>
      </div>
    </div>
    <!-- 完成 -->
    <div v-if="step === 2 && created" class="page-card">
      <el-result icon="success" :title="t('students.messages.enrollmentSuccessful')">
        <template #sub-title>
          <div class="done">
            <div class="acc">
              <div><span class="muted">{{ t('students.messages.studentIdPortalUsername') }}</span><b>{{ created.studentNo }}</b></div>
              <div><span class="muted">{{ t('students.messages.initialPortalPassword') }}</span><b class="pw">{{ created.initialPassword }}</b></div>
            </div>
            <el-alert type="warning" :closable="false" show-icon :title="t('students.messages.theInitialPasswordIsShownOnlyOnce')" />
            <div v-if="result" class="receipt">
              <DictTag dict="orderStatuses" :value="result.status" />
              <div>{{ t('orders.messages.amountDue') }} {{ money(result.payableAmount, result.currency) }}</div>
              <div>{{ t('orders.messages.paid') }} {{ money(result.paidAmount, result.currency) }}</div>
              <b>{{ t('orders.messages.outstanding') }} {{ money(outstanding(result), result.currency) }}</b>
            </div>
            <div v-if="result" class="muted order-line">{{ t('students.messages.order', { p1: result.orderNo, p2: courseNames(result) }) }}</div>
          </div>
        </template>
        <template #extra>
          <el-button type="primary" icon="CopyDocument" @click="copyAccount">{{ t('students.messages.copyAccountDetails') }}</el-button>
          <el-button v-if="result" @click="payOpen = true">{{ t(result.status === 'UNPAID' && auth.can('order.pay') ? 'students.messages.viewAndPay' : 'students.messages.viewOrder') }}</el-button>
          <el-button v-if="auth.can(['schedule.edit', 'class.manage'])" @click="router.push(`/students/${created.id}?tab=classes`)">{{ t('students.messages.arrangeClasses') }}</el-button>
          <el-button @click="router.push(`/students/${created.id}`)">{{ t('students.messages.viewStudentRecord') }}</el-button>
          <el-button @click="another">{{ t('students.messages.enrollAnotherStudent') }}</el-button>
        </template>
      </el-result>
      <OrderDrawer v-if="result" v-model="payOpen" :order-id="result.id" @changed="refreshOrder" />
    </div>
    </template>
  </div>
</template>

<style scoped>
.enroll { max-width: 1100px; margin: 0 auto; }
.toolbar .page-title { margin: 0; }
.steps-card { padding: 10px 14px; }
.receipt { display: flex; gap: 8px 16px; flex-wrap: wrap; align-items: center; }
.enroll { min-height: 100px; }
.enroll .el-button { height: auto; min-height: 36px; white-space: normal; }
.tip { margin-bottom: 16px; }
.foot-bar {
  display: flex;
  justify-content: flex-end;
  gap: 10px;
  border-top: 1px solid var(--xh-border);
  padding-top: 14px;
  margin-top: 8px;
  position: sticky;
  bottom: 0;
  background: #fff;
  z-index: 2;
}
.done { display: grid; gap: 14px; max-width: 460px; margin: 0 auto; text-align: left; }
.acc { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.acc > div { background: var(--xh-primary-soft); border-radius: 10px; padding: 12px 14px; display: flex; flex-direction: column; gap: 4px; }
.acc b { font-size: 22px; letter-spacing: 1px; color: var(--xh-text); }
.acc .pw { color: var(--xh-primary); font-family: ui-monospace, Consolas, monospace; }
.order-line { text-align: center; }
@media (max-width: 767px) {
  .steps-card :deep(.el-step__title) { padding: 0 4px; font-size: 13px; line-height: 1.4; overflow-wrap: anywhere; }
  .receipt { flex-direction: column; align-items: flex-start; }
  .enroll .el-button { min-height: 44px; margin: 3px; }
  .enroll :deep(.el-result__extra .el-button:first-child) { width: 100%; }
  .acc { grid-template-columns: 1fr; }
  .foot-bar { margin: 8px -14px -14px; padding: 12px 14px; }
  .foot-bar .el-button { flex: 1; }
}
.quote-pick { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
</style>
