import { listRows } from '@/data/local-store'
import { MODULE_BY_KEY } from '@/data/modules'

// 「交接材料」登记时可按需关联旧工作台记录。
// 独立成模块，只有登记/修订材料时才加载，交接核对与接班办理不依赖工作台查询数据。
export function listSourceRecords() {
  return ['filter', 'whitelist', 'sanitize', 'batch'].flatMap(module => {
    const info = MODULE_BY_KEY.get(module)
    return info ? listRows(module).map(row => ({ module, row: row.id, title: `${info.name} · ${row[info.fields[0]]}`, state: row.status })) : []
  })
}
