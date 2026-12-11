<script setup lang="ts">
import { computed, ref } from 'vue'
import {
  continuationForOrigin, handoverStateLabels, internalReceipt, receivingDesks, receiveHandover,
  requestContinuation, resolveHandover, type Desk,
} from '@/handover/ledger'
import { useLedger } from '@/handover/useLedger'

const { ledger, notice, error, run } = useLedger()
const desk = ref<Desk>('早班')
const selected = ref('')
const explanation = ref('')
const continuationReason = ref<Record<string, string>>({})
const transfers = computed(() => ledger.value.handovers.filter(r => r.desk === desk.value))
const active = computed(() => transfers.value.find(r => r.id === selected.value))
const title = (key: string) => ledger.value.materials.find(r => r.id === key)?.title ?? '已归档材料'
const originOf = (key: string) => {
  const next = ledger.value.handovers.find(r => r.id === key)
  const originKey = next?.continuation?.originId
  return originKey ? ledger.value.handovers.find(r => r.id === originKey) : undefined
}
const returnedHere = computed(() => ledger.value.handovers.filter(r => r.desk === desk.value && r.state === '已退回'))

function resolve(next: '已办结' | '已退回') {
  if (run(() => { resolveHandover(selected.value, next, explanation.value); return true }, '办理结果已登记')) explanation.value = ''
}

function continuationLabel(originKey: string) {
  const next = continuationForOrigin(ledger.value, originKey)
  return next ? `${next.continuation?.requestedBy}提出 · ${handoverStateLabels[next.state]}` : '尚未提出'
}

function submitContinuation(originKey: string) {
  if (run(() => { requestContinuation(originKey, desk.value, continuationReason.value[originKey] ?? '', '接班办理'); return true }, '续办已提出')) continuationReason.value[originKey] = ''
}

async function exportReceipt() {
  const { downloadJson } = await import('@/handover/download')
  run(() => downloadJson('handover-receipt.json', internalReceipt(ledger.value, selected.value)), '内部回执已生成')
}
</script>

<template>
  <section class="page handover-page">
    <header class="page-head"><div><h2>接班办理</h2><p class="page-desc">领取已核发材料、核对实收正文，再办结或退回；也可从原退回记录提出续办。</p></div></header>
    <label>值守席 <select v-model="desk" @change="selected = ''; explanation = ''"><option v-for="name in receivingDesks" :key="name">{{ name }}</option></select></label>
    <ul class="handover-list">
      <li v-for="item in transfers" :key="item.id">
        <button class="btn" @click="selected = item.id; explanation = ''">{{ title(item.materialId) }} · {{ item.revision ? `第 ${item.revision} 版` : '补正待核发' }}</button>
        <span>{{ handoverStateLabels[item.state] }}</span>
      </li>
      <li v-if="!transfers.length">这个席位暂无交接</li>
    </ul>
    <section v-if="active" class="handover-card" aria-label="本次交接">
      <h3>{{ title(active.materialId) }} · {{ handoverStateLabels[active.state] }}</h3>
      <p v-if="active.revision === 0" class="page-desc">补正版本尚未登记核发，当前仅登记了续办申请。</p>
      <p v-if="active.continuation" class="continuation-note">
        续办自第 {{ active.continuation.originRevision }} 版的退回记录 · {{ active.continuation.requestedBy }}提出 · 理由：{{ active.continuation.reason }}
      </p>
      <p v-if="active.state === '待核发'" class="error-text">补正版本尚未核发，暂不能领取或办结。</p>
      <button v-if="active.state === '待领取'" class="btn primary" @click="run(() => receiveHandover(selected), '已领取材料')">领取材料</button>
      <template v-if="active.receipt">
        <h4>第 {{ active.receipt.revision }} 版实收正文</h4>
        <p class="handover-body">{{ active.receipt.body }}</p>
        <p>实际收货人：{{ active.receipt.receivedBy ?? active.desk }} · 领取时间 {{ new Date(active.receipt.receivedAt).toLocaleString() }}</p>
        <p v-if="active.receipt.source">来源 {{ active.receipt.source.title }} · {{ active.receipt.source.state }}</p>
        <p v-if="active.receipt.resolution">本次办理原因：{{ active.receipt.resolution }}</p>
        <p v-if="originOf(active.id)?.receipt?.resolution">原退回原因：{{ originOf(active.id)?.receipt?.resolution }}</p>
        <button class="btn" @click="exportReceipt">下载内部回执</button>
      </template>
      <div v-if="active.state === '已领取'" class="handover-form">
        <label>办理说明 <input v-model="explanation" maxlength="300" /></label>
        <div><button class="btn primary" @click="resolve('已办结')">办结交接</button><button class="btn" @click="resolve('已退回')">退回交接</button></div>
      </div>
    </section>

    <section v-if="returnedHere.length" aria-label="退回续办">
      <h3>本席退回记录的续办</h3>
      <form v-for="item in returnedHere" :key="item.id" class="handover-form" @submit.prevent="submitContinuation(item.id)">
        <p>{{ title(item.materialId) }} · 第 {{ item.revision }} 版 · 退回原因：{{ item.receipt?.resolution ?? '未填写原因' }}</p>
        <p>续办状态：{{ continuationLabel(item.id) }}</p>
        <label>续办理由 <input v-model="continuationReason[item.id]" maxlength="300" required /></label>
        <button class="btn primary" type="submit">提出续办</button>
      </form>
    </section>

    <p v-if="notice" role="status">{{ notice }}</p>
    <p v-if="error" role="alert" class="error-text">{{ error }}</p>
  </section>
</template>
