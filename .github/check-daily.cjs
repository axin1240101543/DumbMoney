// 用 JSON 模板校验新版日报的栏目、分池和代码，旧日报沿用各自的表格。
const fs = require('node:fs')
const assert = require('node:assert/strict')
const template = require('../模板/日报模板.json')
// 模板是栏目及表头的唯一来源，正文允许增加其他说明。
const pools = template.blocks.filter(block=>block.pool)
const sections = ['重点复核','持有跟踪与新买入条件分开判断','全球与ETF']
for(const file of fs.readdirSync('选股',{recursive:true})){
  const date = file.match(/(\d{8})\.json$/)?.[1]
  if(!date || date<'20261231') continue
  const data = JSON.parse(fs.readFileSync('选股/'+file,'utf8'))
  // 空池也保留表头和空数组，避免将漏档误认为零只。
  assert(data.date===date && data.title && data.blocks.at(-1)?.text?.startsWith('口径与资料。'),file+' 日期、标题或来源不符合模板')
  // 只检查固定栏目，避免把额外正文误判为栏目。
  const markers = block=>block.pool ?? (sections.includes(block.text)?block.text:null)
  assert.deepEqual(data.blocks.map(markers).filter(Boolean),template.blocks.map(markers).filter(Boolean),file+' 栏目或分池顺序不符')
  const codes = new Set()
  const groups = data.blocks.filter(block=>block.pool)
  groups.forEach(({pool,title,columns,rows},i)=>{
    assert.equal(title,pools[i].title,file+' 分池标题不符')
    assert.deepEqual(columns,pools[i].columns,file+' 表头不符')
    assert(Array.isArray(rows),file+' 缺少名单')
    for(const row of rows){
      assert(Array.isArray(row) && row.length===columns.length && row.every(value=>typeof value==='string') &&
        row.at(-1).startsWith(pool) && /^\d{6}\.(SH|SZ|BJ)$/.test(row[0]) && !codes.has(row[0]),file+' 分池、列数或代码不符 '+row)
      codes.add(row[0])
    }
  })
}
