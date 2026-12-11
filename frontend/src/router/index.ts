import { createRouter, createWebHistory } from 'vue-router'

// 所有业务页面都按路由懒加载：
// 冷开 /handover/audit 时只下载交接核对自身的脚本，不会带上旧工作台的查询/字段/导出数据。
// 旧工作台的直接打开（/filter、/whitelist 等）与查询、字段、导出行为保持不变，只是改为按需加载。
const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'overview', component: () => import('@/views/Overview.vue') },
    { path: '/handover/materials', name: 'handover-materials', component: () => import('@/views/MaterialDesk.vue') },
    { path: '/handover/desk', name: 'handover-desk', component: () => import('@/views/HandoverDesk.vue') },
    { path: '/handover/published', name: 'handover-published', component: () => import('@/views/PublishedMaterial.vue') },
    { path: '/handover/audit', name: 'handover-audit', component: () => import('@/views/HandoverAudit.vue') },
    { path: '/handover/review', name: 'receipt-review', component: () => import('@/views/ReceiptReview.vue') },
    { path: '/:moduleKey', name: 'module', component: () => import('@/views/WorkbenchView.vue'), props: true },
  ],
})

export default router
