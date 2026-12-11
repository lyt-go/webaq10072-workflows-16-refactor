<template>
  <div class="app-shell">
    <aside class="app-side">
      <h1 class="app-title">注入过滤管理台</h1>
      <nav class="nav-list">
        <RouterLink v-for="item in navItems" :key="item.path" :to="item.path" class="nav-item">
          {{ item.label }}
        </RouterLink>
      </nav>
      <div class="side-footer">
        <button class="btn-side ghost" type="button" @click="downloadFullReport">完整导出JSON</button>
        <button class="btn-side ghost" type="button" @click="downloadCrossModule">跨模块CSV</button>
        <button class="btn-side ghost" type="button" @click="resetAll">重置全部数据</button>
      </div>
    </aside>
    <main class="app-main">
      <header class="app-head">
        <span class="head-desc">登记 XSS 注入过滤规则，核对白名单输入在各级渲染器中的通过情况。</span>
        <span class="head-meta">{{ metaInfo }}</span>
      </header>
      <RouterView :key="$route.path" />
    </main>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute } from 'vue-router'

const navItems = [{ label: "运营概览", path: "/" }, { label: "过滤规则", path: "/filter" }, { label: "白名单项", path: "/whitelist" }, { label: "净化记录", path: "/sanitize" }, { label: "转义规则", path: "/escape" }, { label: "事件属性", path: "/event2" }, { label: "URL解析", path: "/url" }, { label: "DOM携带", path: "/dompur" }, { label: "样式注入", path: "/style" }, { label: "SVG审查", path: "/svg" }, { label: "MathML审查", path: "/mathml" }, { label: "DOM变更", path: "/mutation" }, { label: "模板注入", path: "/template" }, { label: "属性检查", path: "/attr" }, { label: "注释审查", path: "/comment" }, { label: "JSONP检查", path: "/jsonp" }, { label: "盲注检测", path: "/blind" }, { label: "风险评分", path: "/score" }, { label: "批量审核", path: "/batch" }, { label: "交接材料", path: "/handover/materials" }, { label: "接班办理", path: "/handover/desk" }, { label: "发布目录", path: "/handover/published" }, { label: "交接核对", path: "/handover/audit" }, { label: "回执复核", path: "/handover/review" }]

// 工作台页头摘要沿用原有统计；交接页面不加载工作台数据层，只用静态说明，
// 这样冷开交接核对时不会附带旧工作台的查询/字段/导出脚本。
const route = useRoute()
const reportSummary = ref('')
const metaInfo = computed(() => reportSummary.value || `共 ${navItems.length - 5} 个业务模块 · 数据保存在本机浏览器`)

async function loadReportSummary() {
  if (route.path.startsWith('/handover')) return
  try {
    const { generateCrossModuleReport } = await import('@/api/local-service')
    const report = generateCrossModuleReport()
    reportSummary.value = `共${report.totalModules}个模块，${report.totalEntries}条记录 | 安全:${report.safeEntries} 危险:${report.dangerousEntries}`
  } catch { reportSummary.value = '' }
}

// 首次打开与切回旧工作台时加载摘要；交接页面保持静态说明。
watch(() => route.path, loadReportSummary, { immediate: true })

// 导出/重置仅在点击时加载工作台数据服务，避免交接核对等页面冷开时携带旧工作台脚本。
async function downloadFullReport() { try { const { downloadAllJson } = await import('@/api/local-service'); downloadAllJson() } catch { /* noop */ } }
async function downloadCrossModule() { try { const { downloadCrossModuleCsv } = await import('@/api/local-service'); downloadCrossModuleCsv() } catch { /* noop */ } }
async function resetAll() {
  if (!confirm('确定要重置全部模块数据为初始示例吗？')) return
  const { batchResetAll } = await import('@/api/local-service')
  batchResetAll(); location.reload()
}
</script>
