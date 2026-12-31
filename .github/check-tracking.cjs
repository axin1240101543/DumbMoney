// 上线前核对行情截面、财报缺失值、估值口径和提醒边界
const assert = require('node:assert/strict')
const data = require('../数据/公司.json')
const values = require('../数据/估值.json')
const archive = require('../site/archive.json')
const tracking = require('../tracking.js')
// 报告日期、股票主键及指标表必须一致
const {stocks,periods,metrics,units,prior,asOf,signal} = data
const byCode = new Map(stocks.map(s=>[s.code,s]))
assert(stocks.length && stocks.length===byCode.size)
assert(prior<asOf && asOf<signal && archive.reports.some(r=>r.date===signal))
assert.equal(metrics.length,13)
assert.equal(units.length,metrics.length)
assert.equal(periods.length,7)
for(const [i,t] of periods.entries()){
  assert(t.endsWith(i<5?'1231':'0930'))
  if(i!==0 && i!==5) assert.equal(+t.slice(0,4),+periods[i-1].slice(0,4)+1)
}
assert.equal(periods[5].slice(0,4),periods[4].slice(0,4))
// 空值不可当作零。每条非空财务记录必须有完整的列结构
const nullable = v=>v===null || Number.isFinite(v)
for(const s of stocks){
  assert(/^\d{6}$/.test(s.code) && s.name && s.industry && s.reason,s.code)
  for(const snapshot of [s.previous,s.latest]){
    assert(snapshot.length===6 && snapshot.every(nullable) && snapshot[0]>0,s.code+' 价格快照')
    assert(snapshot.slice(3,5).every(v=>v===null || v>=0 && v<=100),s.code+' 分位')
    assert(snapshot[5]===null || snapshot[5]>=-100 && snapshot[5]<=0,s.code+' 回撤')
  }
  assert(s.history.length===periods.length && s.history.every(a=>a===null || a.length===metrics.length && a.every(nullable)),s.code+' 财报列')
  assert(nullable(s.growth) && (s.quarters===null || Number.isInteger(s.quarters) && s.quarters>=0 && s.quarters<=4))
}
// 同日估值与分池原始表应能复算同一价格和现金流
if(values.asOf===asOf){
  for(const s of values.stocks){
    const row = byCode.get(s.code)
    assert.equal(row.latest[0],s.price,s.code)
    assert.deepEqual(row.history.slice(2,5).map(a=>a?.[7]),s.fcf,s.code+' 三年现金流')
    if(s.payouts.length) assert(Math.abs(s.payouts.reduce((n,x)=>n+x.amount,0)-row.history[4][9])<.001,s.code+' 现金分红')
  }
}
for(const row of archive.reports.find(r=>r.date===signal).pools){
  assert.equal(row.price,byCode.get(row.code)?.latest[0],row.code+' 日报收盘')
}
// 用独立测试数据覆盖首次入池、间隔未列示、跨池和关注价等值
assert.equal(tracking.median([1,null,3,7,9]),5)
assert.equal(tracking.median([null]),null)
assert.match(tracking.priceSignal(12,10,10),/本期降至/)
assert.match(tracking.priceSignal(10,11,10),/升回/)
assert.equal(tracking.priceSignal(10,11,null),'')
const reports = ['C',null,'B','A'].map((pool,i)=>({date:'2027-01-0'+(i+1),pools:pool?[{pool,code:'test'}]:[]}))
assert.deepEqual(tracking.timeline(reports,'test').map(x=>x.pool),['C','B','A'])
const sample = {...stocks[0],previous:[100,26,5,31,26,-31],latest:[99,25,5,30,25,-30]}
assert.equal(tracking.checks(sample).filter(x=>x[4].startsWith('新达标')).length,4)
console.log('自选及财务趋势校验通过',stocks.length,'家公司')
