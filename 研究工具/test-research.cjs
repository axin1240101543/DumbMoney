// 以归档复盘表和两份报告为独立参照，防止计算口径静默改变
const assert = require('node:assert/strict')
const models = require('./models.js')
const market = require('../策略回测/回测.json')
const archive = require('../site/archive.json')
const values = require('../估值中心/估值.json')
// 固定截止日，不随新增行情改变基准答案
const size = market.days.indexOf('2026-12-30')+1
const data = {...market,days:market.days.slice(0,size)}
const groups = models.cohorts(data,archive)
const base = groups.find(x=>x.signal==='2023-12-29' && x.name==='年末模拟 · 严格入选')
const run = models.simulate(data,base)
assert.equal(run.stocks.length,3)
assert.equal(run.dates[0],'2024-01-02')
assert.equal(run.results[0].ret.toFixed(4),'0.2336')
assert.equal(run.results[0].dd.toFixed(4),'-0.2510')
assert.equal(run.results[2].ret.toFixed(4),'0.2338')
assert(models.simulate(data,base,36).message)
assert(models.simulate(data,groups.find(x=>x.signal==='2026-12-31' && x.name.includes('C 类'))).message)
assert.equal(models.simulate(data,base,-1).dates.length,5)
// 覆盖缺数、空名单及起始日回撤
assert(models.simulate(data,{...base,rows:[]}).message)
assert(models.simulate(data,{...base,rows:[{code:'missing'}]}).message)
assert.equal(models.drops([.75,1,.5])[0],-.25)
for(const group of groups){
  const output = models.simulate(data,group)
  if(!output.message) assert(output.results.every(x=>Number.isFinite(x.ret) && x.dd<=0))
}
// 校验永续增长越界及 V2.0 原始参考价
for(const s of values.stocks){
  const result = models.value(s,{discount:3,terminal:3,cash:1,growth:0,years:3,pe:15,margin:30,price:s.price})
  assert.equal(result.dcf,null)
  assert(result.reference>0 && result.limit===result.stress)
}
console.log('回测与估值模型检查通过')
