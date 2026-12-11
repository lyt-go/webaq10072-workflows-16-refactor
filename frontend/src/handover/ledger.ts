// 交接台账只负责材料、送交、领取、办结、退回与续办本身。
// 注意：这里不依赖旧工作台的列表/字段/查询数据层；关联工作台记录的能力单独放在
// sourceRecords.ts，仅由「交接材料」页面按需加载，避免冷开交接核对时带上工作台脚本。

export const materialKinds = ['简报正文', '离线摘录', '发布清单'] as const
export const receivingDesks = ['早班', '晚班', '发布值守'] as const
export type MaterialKind = typeof materialKinds[number]
export type Desk = typeof receivingDesks[number]

type Source = { module: string; row: number; title: string; state: string }
type Revision = { number: number; body: string; createdAt: string; releasedAt?: string; state: '草稿' | '已核发' | '已撤回'; source?: Source }
export type HandoverState = '待核发' | '待领取' | '已领取' | '已办结' | '已退回'
export type ContinuationRequest = {
  originId: string
  originRevision: number
  reason: string
  requestedBy: '交接核对' | '接班办理'
  requestedAt: string
}
type Material = { id: string; title: string; kind: MaterialKind; revisions: Revision[] }
type Handover = {
  id: string
  materialId: string
  revision: number
  desk: Desk
  state: HandoverState
  createdAt: string
  receipt?: Receipt
  continuation?: ContinuationRequest
}
type Receipt = {
  materialTitle: string
  body: string
  kind: MaterialKind
  revision: number
  source?: Source
  receivedAt: string
  receivedBy?: Desk
  resolution?: string
}
type Event = { id: string; at: string; action: string; target: string; desk?: Desk; reason?: string }
export type ReceiptCheck = { id: string; title: string; revision: number; result: '相符' | '有出入'; note: string; checkedAt: string }
export type Ledger = { version: 1; materials: Material[]; handovers: Handover[]; events: Event[]; checks: ReceiptCheck[] }

export const handoverStateLabels: Record<HandoverState, string> = {
  待核发: '待补正核发',
  待领取: '待领取',
  已领取: '已领取',
  已办结: '已办结',
  已退回: '已退回',
}

const storageKey = 'inject-filter-desk:handover:v1'
const now = () => new Date().toISOString()
const id = () => globalThis.crypto?.randomUUID?.() ?? `local-${Date.now()}-${Math.random().toString(36).slice(2)}`

export function readLedger(): Ledger {
  const data = localStorage.getItem(storageKey)
  if (!data) return { version: 1, materials: [], handovers: [], events: [], checks: [] }
  const loaded = JSON.parse(data) as Partial<Ledger>
  if (loaded.version !== 1 || !Array.isArray(loaded.materials) || !Array.isArray(loaded.handovers) || !Array.isArray(loaded.events)) {
    throw new Error('交接台账格式无法读取')
  }
  return { version: 1, materials: loaded.materials, handovers: loaded.handovers, events: loaded.events,
    checks: Array.isArray(loaded.checks) ? loaded.checks : [] }
}

function update<T>(operation: (ledger: Ledger) => T): T {
  const ledger = readLedger()
  const result = operation(ledger)
  localStorage.setItem(storageKey, JSON.stringify(ledger))
  return result
}

function append(ledger: Ledger, action: string, target: string, desk?: Desk, reason?: string) {
  ledger.events.push({ id: id(), at: now(), action, target, desk, ...(reason ? { reason } : {}) })
}

function materialAt(ledger: Ledger, key: string) {
  const item = ledger.materials.find(r => r.id === key)
  if (!item) throw new Error('没有找到此材料')
  return item
}

function revisionAt(item: Material, number: number) {
  const revision = item.revisions.find(r => r.number === number)
  if (!revision) throw new Error('没有找到此材料版本')
  return revision
}

function handoverAt(ledger: Ledger, key: string) {
  const item = ledger.handovers.find(r => r.id === key)
  if (!item) throw new Error('没有找到此交接')
  return item
}

function latestCorrectedRevision(material: Material, originRevision: number) {
  return material.revisions
    .filter(r => r.number > originRevision && r.state === '已核发')
    .sort((a, b) => b.number - a.number)[0]
}

/** 同一退回记录已经提出的续办（无论处于什么状态）。 */
export function continuationForOrigin(ledger: Ledger, originId: string) {
  return ledger.handovers.find(r => r.continuation?.originId === originId) ?? null
}

/** 某材料上仍在进行的续办（待核发/待领取/已领取）。 */
export function activeContinuationForMaterial(ledger: Ledger, materialId: string) {
  return ledger.handovers.find(r => r.continuation && r.materialId === materialId
    && (r.state === '待核发' || r.state === '待领取' || r.state === '已领取')) ?? null
}

/** 某版本是否已被别的交接实际收货或办结，用于确保同一补正版本只有一次有效后续办理。 */
function processedElsewhere(ledger: Ledger, handoverId: string, materialId: string, revision: number) {
  return ledger.handovers.some(r => r.id !== handoverId && r.materialId === materialId && r.revision === revision
    && (r.state === '已领取' || r.state === '已办结'))
}

function makeRevision(number: number, body: string, source?: Source): Revision {
  const text = body.trim()
  if (!text || text.length > 60000) throw new Error('正文须为 1 至 60000 字符')
  return { number, body: text, createdAt: now(), state: '草稿', source }
}

export function registerMaterial(title: string, kind: MaterialKind, body: string, source?: Source) {
  const label = title.trim()
  if (!label || label.length > 80) throw new Error('标题须为 1 至 80 字符')
  if (!materialKinds.includes(kind)) throw new Error('材料类别无效')
  return update(ledger => {
    const item = { id: id(), title: label, kind, revisions: [makeRevision(1, body, source)] }
    ledger.materials.push(item)
    append(ledger, '登记材料', item.id)
    return item.id
  })
}

export function reviseMaterial(key: string, body: string, source?: Source) {
  return update(ledger => {
    const item = materialAt(ledger, key)
    const number = item.revisions[item.revisions.length - 1].number + 1
    item.revisions.push(makeRevision(number, body, source))
    append(ledger, '登记修订', item.id)
  })
}

export function changeRelease(key: string, number: number, next: '已核发' | '已撤回') {
  return update(ledger => {
    const material = materialAt(ledger, key)
    const revision = revisionAt(material, number)
    if (next === '已核发' && revision.state !== '草稿') throw new Error('只能核发草稿版本')
    if (next === '已撤回' && revision.state !== '已核发') throw new Error('只能撤回已核发版本')
    revision.state = next
    if (next === '已核发') revision.releasedAt = now()
    append(ledger, next === '已核发' ? '核发材料' : '撤回核发', key)
    if (next === '已核发') {
      // 补正版本真正核发后，待核发的续办才转为可领取；核发前不能替代原材料办结。
      for (const transfer of ledger.handovers) {
        if (!transfer.continuation || transfer.materialId !== key) continue
        if (transfer.state !== '待核发') continue
        if (number <= transfer.continuation.originRevision) continue
        transfer.revision = number
        transfer.state = '待领取'
        append(ledger, '补正版本可领取', transfer.id, transfer.desk)
      }
    }
  })
}

export function dispatchMaterial(key: string, number: number, desk: Desk) {
  if (!receivingDesks.includes(desk)) throw new Error('接班席无效')
  return update(ledger => {
    const item = materialAt(ledger, key)
    const revision = revisionAt(item, number)
    if (revision.state !== '已核发') throw new Error('该版本当前未核发')
    const bound = ledger.handovers.find(r => r.continuation && r.materialId === key && r.revision === number
      && (r.state === '待领取' || r.state === '已领取' || r.state === '已办结'))
    if (bound) throw new Error('该版本已由续办流程送交，不能重复送交')
    const pending = ledger.handovers.find(r => r.continuation && r.materialId === key && r.state === '待核发'
      && number > r.continuation.originRevision)
    if (pending) throw new Error('该材料有待核发的续办，补正版本应通过续办送交')
    const transfer: Handover = { id: id(), materialId: key, revision: number, desk, state: '待领取', createdAt: now() }
    ledger.handovers.push(transfer)
    append(ledger, '送交接班席', transfer.id, desk)
    return transfer.id
  })
}

export function receiveHandover(key: string) {
  return update(ledger => {
    const handover = handoverAt(ledger, key)
    const material = materialAt(ledger, handover.materialId)
    const continuation = handover.continuation
    if (handover.state === '待核发') {
      const corrected = continuation ? latestCorrectedRevision(material, continuation.originRevision) : undefined
      if (!corrected) throw new Error('补正版本尚未核发，暂不能领取或办结')
      handover.revision = corrected.number
      handover.state = '待领取'
    }
    if (handover.state !== '待领取') throw new Error('此交接已经受理')
    if (continuation && handover.revision <= continuation.originRevision) {
      throw new Error('补正版本尚未核发，暂不能领取或办结')
    }
    if (!continuation) {
      const bound = activeContinuationForMaterial(ledger, handover.materialId)
      if (bound && bound.revision === handover.revision && bound.state !== '待核发') {
        throw new Error('该补正版本只能通过续办领取，不能另行领取')
      }
    }
    const revision = revisionAt(material, handover.revision)
    if (revision.state !== '已核发') throw new Error('材料已失去领取资格')
    if (processedElsewhere(ledger, handover.id, handover.materialId, handover.revision)) {
      throw new Error('该版本已有一次有效的后续办理，不能重复领取或办结')
    }
    handover.receipt = { materialTitle: material.title, body: revision.body, revision: revision.number,
      kind: material.kind, source: revision.source, receivedAt: now(), receivedBy: handover.desk }
    handover.state = '已领取'
    append(ledger, '领取材料', key, handover.desk)
  })
}

export function resolveHandover(key: string, next: '已办结' | '已退回', explanation: string) {
  const reason = explanation.trim()
  if (!reason || reason.length > 300) throw new Error('办理说明须为 1 至 300 字符')
  return update(ledger => {
    const handover = handoverAt(ledger, key)
    if (handover.state !== '已领取' || !handover.receipt) throw new Error('只有已领取的交接可以办结或退回')
    handover.state = next
    handover.receipt.resolution = reason
    append(ledger, next === '已办结' ? '办结交接' : '退回交接', key, handover.desk, reason)
  })
}

/**
 * 从一笔已退回的交接提出续办。
 * 交接核对（班长）与接班办理（接班员）都可以提出，但同一退回只接受一次：
 * 后提出的申请直接判为冲突，不生成第二份交接，也不会产生貌似已办结的结果。
 * 补正版本核发前新交接停留在「待核发」，不能领取或办结；核发后才转为「待领取」。
 */
export function requestContinuation(originKey: string, desk: Desk, explanation: string,
  requestedBy: ContinuationRequest['requestedBy'] = '交接核对') {
  const reason = explanation.trim()
  if (!reason || reason.length > 300) throw new Error('续办理由须为 1 至 300 字符')
  if (!receivingDesks.includes(desk)) throw new Error('接班席无效')
  return update(ledger => {
    const origin = handoverAt(ledger, originKey)
    if (origin.state !== '已退回') throw new Error('只有已退回的交接可以提出续办')
    const existing = continuationForOrigin(ledger, originKey)
    if (existing) {
      throw new Error(`续办冲突：该退回已有${existing.continuation?.requestedBy ?? '其他席位'}提出的续办（${handoverStateLabels[existing.state]}），本次申请未生效`)
    }
    const active = activeContinuationForMaterial(ledger, origin.materialId)
    if (active) {
      throw new Error(`续办冲突：该材料已有${active.continuation?.requestedBy ?? '其他席位'}提出的续办（${handoverStateLabels[active.state]}），本次申请未生效`)
    }
    const material = materialAt(ledger, origin.materialId)
    const available = latestCorrectedRevision(material, origin.revision)
    const transfer: Handover = {
      id: id(),
      materialId: material.id,
      revision: available?.number ?? 0,
      desk,
      state: available ? '待领取' : '待核发',
      createdAt: now(),
      continuation: {
        originId: originKey,
        originRevision: origin.revision,
        reason,
        requestedBy,
        requestedAt: now(),
      },
    }
    ledger.handovers.push(transfer)
    append(ledger, '提出续办', transfer.id, desk, reason)
    if (available) append(ledger, '补正版本可领取', transfer.id, desk)
    return transfer.id
  })
}

export function publicCatalog(ledger: Ledger) {
  return ledger.materials.flatMap(material => material.revisions.filter(r => r.state === '已核发').map(revision => ({
    title: material.title, kind: material.kind, version: revision.number, body: revision.body,
  })))
}

export function internalReceipt(ledger: Ledger, key: string) {
  const handover = handoverAt(ledger, key)
  if (!handover.receipt) throw new Error('尚无领取凭据')
  return { version: 1, ...handover }
}

export function recordReceiptCheck(title: string, revision: number, result: ReceiptCheck['result'], note: string) {
  const explanation = note.trim()
  if (!explanation || explanation.length > 300) throw new Error('核对说明须为 1 至 300 字符')
  return update(ledger => {
    const item = { id: id(), title, revision, result, note: explanation, checkedAt: now() }
    ledger.checks.push(item)
    append(ledger, `回执核对${result}`, item.id)
    return item.id
  })
}
