<script setup lang="ts">
import { computed, ref } from 'vue'
import { continuationForOrigin, handoverStateLabels, receivingDesks, requestContinuation, type Desk } from '@/handover/ledger'
import { useLedger } from '@/handover/useLedger'

const { ledger, notice, error, run } = useLedger()
const filter = ref('全部')
const reason = ref('')
const target = ref('')
const events = computed(() => ledger.value.events.filter(r => filter.value === '全部' || r.desk === filter.value).slice().reverse())
const labels = computed(() => new Map([
  ...ledger.value.checks.map(r => [r.id, r.title] as const),
  ...ledger.value.materials.map(r => [r.id, r.title] as const),
  ...ledger.value.handovers.map(r => [r.id, ledger.value.materials.find(m => m.id === r.materialId)?.title ?? '归档材料'] as const),
]))
// 原退回记录：从它们的行里提出续办。
const returned = computed(() => ledger.value.handovers.filter(r => r.state === '已退回').slice().reverse())
const titles = (key: string) => ledger.value.materials.find(m => m.id === key)?.title ?? '归档材料'
const nextDesk = ref<Desk>('早班')
function continuationOf(key: string) {
  const origin = ledger.value.handovers.find(r => r.id === key)
  return origin ? continuationForOrigin(ledger.value, origin.id) : null
}
function describe(key: string) {
  const next = continuationOf(key)
  return next ? `${next.continuation?.requestedBy} · ${handoverStateLabels[next.state]}` : '尚未提出'
}
const continuationEvents = computed(() => ledger.value.events.filter(r => r.action === '提出续办').slice().reverse())
const received = computed(() => ledger.value.handovers.filter(r => r.receipt).slice().reverse())

function submit() {
  const origin = target.value
  if (!origin) return
  if (run(() => { requestContinuation(origin, nextDesk.value, reason.value, '交接核对'); return true }, '续办已提出')) {
    reason.value = ''
  }
}
</script>

<template>
  <section class="page handover-page">
    <header class="page-head"><div><h2>交接核对</h2><p class="page-desc">按席位核对核发、领取及办结等实际办理记录，并可从原退回记录发起续办。</p></div></header>
    <label>办理席位 <select v-model="filter"><option>全部</option><option v-for="desk in receivingDesks" :key="desk">{{ desk }}</option></select></label>
    <div class="table-scroll">
      <table class="data-table"><thead><tr><th>办理时间</th><th>材料</th><th>办理动作</th><th>接班席</th><th>办理原因</th></tr></thead><tbody>
        <tr v-for="event in events" :key="event.id"><td>{{ new Date(event.at).toLocaleString() }}</td><td>{{ labels.get(event.target) }}</td><td>{{ event.action }}</td><td>{{ event.desk ?? '—' }}</td><td>{{ event.reason ?? '—' }}</td></tr>
      </tbody></table>
    </div>
    <p v-if="!events.length">暂无匹配的办理记录</p>

    <section aria-label="退回续办">
      <h3>退回记录与续办</h3>
      <ul class="handover-list">
        <li v-for="item in returned" :key="item.id">
          <button class="btn" type="button" @click="target = item.id; reason = ''">{{ titles(item.materialId) }} · 第 {{ item.revision }} 版</button>
          <span>退回原因：{{ item.receipt?.resolution ?? '未填写原因' }}</span>
          <span>续办：{{ describe(item.id) }}</span>
          <span v-if="continuationOf(item.id)?.continuation">续办理由：{{ continuationOf(item.id)?.continuation?.reason }}</span>
        </li>
        <li v-if="!returned.length">暂无已退回的交接</li>
      </ul>
      <form v-if="target" class="handover-form" @submit.prevent="submit">
        <p>从 {{ titles(ledger.handovers.find(r => r.id === target)?.materialId ?? '') }} 第 {{ ledger.handovers.find(r => r.id === target)?.revision }} 版发起续办</p>
        <label>续办接班席 <select v-model="nextDesk"><option v-for="name in receivingDesks" :key="name">{{ name }}</option></select></label>
        <label>续办理由 <input v-model="reason" maxlength="300" required /></label>
        <button class="btn primary" type="submit">提出续办</button>
      </form>
    </section>
    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="error" role="alert" class="error-text">{{ error }}</p>

    <section aria-label="领取凭据">
      <h3>领取凭据回查</h3>
      <article v-for="item in received" :key="item.id" class="handover-card">
        <h4>{{ titles(item.materialId) }} · 第 {{ item.receipt!.revision }} 版 · {{ handoverStateLabels[item.state] }}</h4>
        <p>实际收货人：{{ item.receipt!.receivedBy ?? item.desk }} · 领取时间 {{ new Date(item.receipt!.receivedAt).toLocaleString() }}</p>
        <p class="handover-body">{{ item.receipt!.body }}</p>
        <p v-if="item.continuation">续办自第 {{ item.continuation.originRevision }} 版退回 · 理由：{{ item.continuation.reason }}</p>
        <p v-if="item.receipt!.resolution">本次办理原因：{{ item.receipt!.resolution }}</p>
      </article>
      <p v-if="!received.length">暂无领取凭据</p>
    </section>

    <section aria-label="续办申请记录">
      <h3>续办申请记录</h3>
      <ul class="handover-list">
        <li v-for="event in continuationEvents" :key="event.id">{{ new Date(event.at).toLocaleString() }} · {{ event.desk ?? '—' }} · 理由：{{ event.reason ?? '—' }}</li>
        <li v-if="!continuationEvents.length">暂无续办申请</li>
      </ul>
      <p class="page-desc">同一退回只受理一次续办；后提出的申请会提示冲突且不会生成同名结果。</p>
    </section>
  </section>
</template>
