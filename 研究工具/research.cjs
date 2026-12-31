// 校验分类 JSON 档案，生成回测和自选页共用的研究快照。
const fs = require('node:fs')
const assert = require('node:assert/strict')
const market = require('../策略回测/回测.json')
const values = require('../估值中心/估值.json')
// 读取 UTF-8 JSON，证券代码由源文件以字符串保存。
function read(file){
  return JSON.parse(fs.readFileSync(file,'utf8'))
}
// 拒绝非法日历日期及先披露后报告等时间倒置
function date(s){
  assert(/^\d{4}-\d\d-\d\d$/.test(s) && new Date(s).toISOString().slice(0,10)===s,'日期错误 '+s)
  return s
}
// 用于报告路径及历史入选日期
function iso(d){
  return date(d.replace(/^(\d{4})(\d\d)(\d\d)$/,'$1-$2-$3'))
}
// 批量校验数值，禁止空值参与计算
function positive(list,key){
  assert(list.length && list.every(x=>Number.isFinite(x) && x>0),'非正值或缺数 '+key)
}
// 校验复权序列及两条基准的日历，分红按除息日唯一
const {days,index,etf,dividends,legacy,quotes} = market
assert(days.length && days.length===index.length && days.length===etf.length)
days.forEach((d,i)=>{
  assert(date(d)>(days[i-1]||''),'交易日重复或乱序 '+d)
  for(const bar of [index[i],etf[i]]){
    assert.equal(bar.length,2)
    positive(bar,d)
  }
})
assert.equal(new Set(dividends.map(x=>x[0])).size,dividends.length,'ETF重复分红')
for(const [d,cash] of dividends){
  const i = days.indexOf(d)
  assert(i>0 && cash>0 && cash<etf[i-1][1],'ETF派息异常 '+d)
}
// 截面模拟以次日开盘为1，避免错用信号日收盘
assert.equal(new Set(legacy.map(x=>x.signal+x.code)).size,legacy.length)
for(const x of legacy){
  assert(Number.isInteger(x.step) && x.step>=12 && x.step<=16)
  assert.equal(x.levels.length,days.filter(d=>d>date(x.signal)).length,x.code)
  positive(x.levels,x.code)
}
for(const [code,series] of Object.entries(quotes)){
  assert(days.includes(series.first) && series.bars.length===days.length-days.indexOf(series.first),code+' 行情长度异常')
  for(const bar of series.bars) if(bar!==null){
    assert.equal(bar.length,2)
    positive(bar,code)
  }
}
// 校验分池价格、风险与增长门槛。未入池名单允许基本面未过
function parsePool(cells){
  const [id,name,...fields] = cells
  const reason = fields.pop()
  const pool = reason.startsWith('未入池')?'未入池':reason[0]
  assert(fields.length===8 && fields.every(x=>x && Number.isFinite(Number(x))),id+' 数据缺失')
  const [price,pe,rank,position,drawdown,growth,quarter,nonnegative] = fields.map(Number)
  positive([price,pe],id)
  assert([rank,position,-drawdown].every(x=>x>=0 && x<=100) && Number.isInteger(nonnegative) && nonnegative>=0 && nonnegative<=4,id)
  if(pool!=='未入池'){
    const low = rank<=30 && position<=25
    const expected = drawdown< -30 ? (low?'C':'') : low?'A':rank<=50 && position<=50?'B':''
    assert(expected===pool && pe<=25 && growth>=0 && nonnegative>=3,id+' 不符合'+pool+'类条件')
  }
  // 一行对应一个信号，保留分类理由与原表量纲
  return {code:id.slice(0,6),name,pool,price,pe,rank,position,drawdown,growth,quarter,nonnegative,reason}
}
// 旧日报保留原有表格列名和行，不倒推当时尚不存在的分池
const reports = []
for(const file of fs.readdirSync('选股',{recursive:true}).sort()){
  // 日报模板与归档同目录，生成研究数据时跳过模板。
  if(file==='日报模板.json') continue
  if(!file.endsWith('.json')) continue
  const key = file.slice(-13,-5)
  const {date:day,title,blocks} = read('选股/'+file)
  assert(file.replaceAll('\\','/')===key.slice(0,4)+'/'+key.slice(4,6)+'/'+key+'.json' && day===key && title && blocks.length,file)
  const notes = blocks.flatMap(block=>[block.text ?? block.caption].filter(Boolean))
  const tables = blocks.filter(block=>block.columns)
  const pools = key>='20261231'?tables.filter(table=>table.pool).flatMap(table=>table.rows.map(parsePool)):null
  if(pools){
    for(const [,group,count] of notes.join('\n').matchAll(/([ABC])\s*类\s*(\d+)\s*只/g)){
      assert.equal(pools.filter(x=>x.pool===group).length,+count,key+' 分池数量不符')
    }
  }
  reports.push({date:iso(key),title,notes,pools,tables:pools?undefined:tables.flatMap(table=>[table.columns,...table.rows])})
}
// 历史快照与原日报关联，复算涨跌并校验唯一性
const history = read('历史涨跌/历史涨跌.json')
assert(date(history.asOf) && history.market && history.method.length)
const records = history.records.map(row=>{
  const {code,name,type,signal,baseDate,base,time,last,currency,change,group,reason} = row
  assert([code,name,type,base,last,currency,reason,group].every(v=>typeof v==='string' && v.trim()) &&
    reports.some(x=>x.date===signal) && date(baseDate)<=signal && date(time.slice(0,10))>=baseDate,code)
  positive([+base,+last],code)
  assert(Number.isFinite(change) && Math.abs((last/base-1)*100-change)<0.011,code+' 涨跌计算有误')
  return {...row,base:+base,last:+last}
})
assert(records.length && new Set(records.map(x=>x.code)).size===records.length,'历史记录重复或缺失')
// 核对 16 项的顺序、内容和 HTTPS 资料来源。
const finance = fs.readdirSync('财务分析').filter(f=>f.endsWith('.json')).map(file=>{
  const {title,period,sections} = read('财务分析/'+file)
  assert(title && period && sections.length,file)
  const {items} = sections.find(section=>section.title==='按选股标准逐项核对')
  items.forEach(({id,status,name,lines},i)=>{
    assert(+id===i+1 && status && name && ['标准','核算','解读'].every(k=>lines.some(l=>l.startsWith(k+'：') && l.length>3)),file+' '+id)
  })
  assert.equal(items.length,16,file)
  for(const entry of sections.flatMap(section=>section.entries ?? [])){
    if(typeof entry!=='string') assert(entry.name && new URL(entry.url).protocol==='https:',file+' 资料链接无效')
  }
  return {file,title,items}
})
// 同日估值不得引用未来披露，年度分红分期计一次
const {asOf,period,stocks} = values
assert(date(asOf)<=days.at(-1) && date(period)<=asOf && stocks.length && new Set(stocks.map(s=>s.code)).size===stocks.length)
const snapshot = reports.find(x=>x.date===values.reportDate)
assert(snapshot?.pools && days.filter(d=>d<date(values.reportDate)).at(-1)===asOf,'估值与信号日期不一致')
for(const x of snapshot.pools) assert(stocks.some(s=>s.code===x.code),x.code+' 缺少估值')
for(const s of stocks){
  assert(date(s.notice)>=period && s.notice<=asOf && s.days>=1180 && s.fcf.length===3 && s.fcf.every(Number.isFinite),s.code)
  positive([s.price,s.pe,s.pb,s.core,s.medianPE,s.medianPB,s.shares],s.code)
  if(s.peers) positive([s.peerPE],s.code)
  assert.equal(new Set(s.payouts.map(p=>p.period)).size,s.payouts.length,s.code+' 重复分红')
  for(const p of s.payouts) positive([p.amount],s.code)
  const row = snapshot.pools.find(x=>x.code===s.code)
  if(row) assert(row.price===s.price && Math.abs(row.pe-s.pe)<0.006,s.code+' 日报价格或PE不一致')
  if(row && row.pool!=='未入池'){
    assert(s.pb/s.pe>=.15 && s.fcf.filter(v=>v>0).length>=2 && s.fcf.reduce((a,b)=>a+b,0)>0,s.code+' 基础盈利或现金流不符')
  }
  const analysis = finance.find(x=>x.title.includes(s.code) && x.title.includes('V2.0') && x.title.includes('2026年第三季度'))
  if(analysis && asOf==='2026-12-30'){
    const reference = Math.min(s.price/s.pe,s.core)*Math.min(25,s.medianPE)
    assert(analysis.items[14].lines[0].includes(reference.toFixed(2)),s.code+' 参考估值不一致')
    const coverage = s.fcf[2]/s.payouts.reduce((n,p)=>n+p.amount,0)
    assert(analysis.items[9].lines[0].includes(coverage.toFixed(2)),s.code+' 分红覆盖不一致')
  }
}
// 通过所有检查后才写入公开目录
fs.mkdirSync('site',{recursive:true})
fs.writeFileSync('site/archive.json',JSON.stringify({reports,records,finance}))
console.log('校验通过',reports.length,'期日报',records.length,'条入选',finance.length,'份财报',stocks.length,'份估值')
