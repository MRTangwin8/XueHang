<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { api } from '@/api/http'
import { applications, title, type RequestRow } from '@/modules/application/api'
import { portalOn, ruleOn } from '@/utils/portal'
import { money } from '@/utils/format'
import { homeFees, type Billing } from '@/modules/billing/homeFees'

const { t } = useI18n()
const requests = ref<RequestRow[]>([])
const total = ref(0)
const billing = ref<Billing>()
const loading = ref(false)
const failed = ref(false)
const fees = computed(() => billing.value ? homeFees(billing.value) : [])
async function load() {
  if (loading.value) return
  loading.value = true
  failed.value = false
  const results = await Promise.allSettled([
    portalOn('applications') && applications.list(true, { status: 'RETURNED', pageSize: 3 }).then(r => {
      requests.value = r.items
      total.value = r.total
    }),
    ruleOn('billingPortal') && api.get<Billing>('/billing/portal').then(r => { billing.value = r }),
  ])
  failed.value = results.some(r => r.status === 'rejected')
  loading.value = false
}
onMounted(load)
</script>

<template>
  <section v-if="requests.length || fees.length || failed || loading" class="page-card">
    <h3 class="page-title">{{ t('service.text.homeTasks') }}</h3>
    <router-link v-for="r in requests" :key="r.id" class="list-link" :to="{ path: '/portal/applications', query: { status: 'RETURNED', id: r.id } }">
      {{ t('application.status.RETURNED') }} · {{ title(r) }}
    </router-link>
    <router-link v-if="total > requests.length" class="list-link" to="/portal/applications?status=RETURNED">{{ t('application.mine') }} ({{ total }})</router-link>
    <router-link v-for="f in fees.slice(0, 3)" :key="`${f.to}-${f.id}`" class="list-link" :to="f.to">
      {{ t('billing.portal.title') }} <el-tag v-if="f.state === 'OVERDUE'" type="danger" size="small">{{ t('billing.state.OVERDUE') }}</el-tag><template v-else> · {{ t(f.state ? `billing.state.${f.state}` : 'billing.portal.next') }}</template><template v-if="f.dueOn"> · {{ f.dueOn }}</template> · <b>{{ money(f.amount, f.currency) }}</b>
    </router-link>
    <router-link v-if="fees.length > 3" class="list-link" to="/portal/billing">{{ t('billing.portal.title') }} ({{ fees.length }})</router-link>
    <span v-if="loading" class="meta">{{ t('common.loading') }}</span>
    <el-button v-else-if="failed" link type="primary" @click="load">{{ t('service.text.sectionRetry') }}</el-button>
  </section>
</template>
