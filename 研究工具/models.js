// 计算层只使用传入的归档数据，浏览器和发布校验共享同一算法
const models = (()=>{
  // 等权组合与单股分布统计
  const mean = xs=>xs.reduce((n,v)=>n+v,0)/xs.length
  // 按日期从开盘本金1开始追踪峰值，回撤为负数
  function drops(levels){
    let peak = 1
    return levels.map(v=>{
      peak = Math.max(peak,v)
      return v/peak-1
    })
  }
  // 归档按信号日分组，各组单独从下一交易日开盘起算
  function cohorts(market,archive){
    const groups = []
    // 年末旧标准为事后模拟，不冒充当年的公开日报
    for(const signal of new Set(market.legacy.map(x=>x.signal))){
      const rows = market.legacy.filter(x=>x.signal===signal)
      for(const [step,name] of [[16,'严格入选'],[15,'通过回撤'],[14,'通过单季'],[13,'通过现金流'],[12,'低位样本']]){
        groups.push({signal,name:'年末模拟 · '+name,rows:rows.filter(x=>x.step>=step)})
      }
    }
    // 首次记录使用当时的分类，不能把后来升级的信号提前
    const choices = archive.records.filter(x=>x.type==='A股')
    for(const signal of [...new Set(choices.map(x=>x.signal))].sort()){
      const list = choices.filter(x=>x.signal===signal)
      for(const group of new Set(list.map(x=>x.group))){
        groups.push({signal,name:'首次记录 · '+group,rows:list.filter(x=>x.group===group)})
      }
    }
    // 同一股票在同一池只计第一次，保留空池
    const seen = new Set()
    for(const report of archive.reports.filter(x=>x.pools)){
      for(const pool of ['A','B','C']){
        const rows = report.pools.filter(x=>x.pool===pool && !seen.has(pool+x.code))
        for(const x of rows) seen.add(pool+x.code)
        groups.push({signal:report.date,name:'V2.0 · '+pool+' 类首次入池',rows})
      }
    }
    return groups
  }
  // 持有月数按日历月计算，月末截断，取周年日当天或之前最近收盘
  function duration(days,months){
    if(!days.length || !months) return days.length
    if(months===-1) return days.length>=5?5:0
    const [y,m,d] = days[0].split('-').map(Number)
    const last = new Date(Date.UTC(y,m+months,0)).getUTCDate()
    const end = new Date(Date.UTC(y,m-1+months,Math.min(d,last))).toISOString().slice(0,10)
    return days.at(-1)<end?0:days.filter(x=>x<=end).length
  }
  // 同日同持有期，期初等额投入后不调仓。缺报价明确列出
  function simulate(market,group,months=0){
    const {days,index,etf,quotes,dividends} = market
    const start = days.findIndex(d=>d>group.signal)
    if(!group.rows.length) return {message:'该组没有入选样本，不计算收益。'}
    if(start<0) return {message:'等待信号日后的首个交易日开盘。'}
    const size = duration(days.slice(start),months)
    if(!size) return {message:'所选持有期尚未到期。'}
    const dates = days.slice(start,start+size)
    const stocks = [], missing = []
    for(const row of group.rows){
      let path = row.levels?.slice(0,size)
      if(!path){
        const series = quotes[row.code]
        const offset = series?start-days.indexOf(series.first):-1
        const bars = offset>=0?series.bars.slice(offset,offset+size):[]
        if(bars.length===size && bars.every(Boolean)) path = bars.map(x=>x[1]/bars[0][0])
      }
      if(path?.length!==size) missing.push(row.name)
      else stocks.push({code:row.code,name:row.name,path,ret:path.at(-1)-1,dd:Math.min(...drops(path))})
    }
    if(!stocks.length) return {message:'缺少开盘或连续收盘行情，无法计算。',missing}
    // 除息日按前收减每份派息调整，仅计算买入后享有的分红
    const cash = new Map(dividends)
    let units = 1
    const paths = [
      dates.map((d,i)=>mean(stocks.map(s=>s.path[i]))),
      dates.map((d,i)=>index[start+i][1]/index[start][0]),
      dates.map((d,i)=>{
        if(i && cash.has(d)){
          const prev = etf[start+i-1][1]
          units *= prev/(prev-cash.get(d))
        }
        return units*etf[start+i][1]/etf[start][0]
      })
    ]
    // 年化和零无风险利率夏普仅在样本满一年后展示
    const returns = stocks.map(x=>x.ret).sort((a,b)=>a-b)
    const gains = returns.filter(x=>x>0), losses = returns.filter(x=>x<0)
    const n = returns.length, span = (Date.parse(dates.at(-1))-Date.parse(dates[0]))/86400000+1
    const daily = paths[0].map((x,i)=>x/(i?paths[0][i-1]:1)-1)
    const avg = mean(daily)
    const sd = Math.sqrt(mean(daily.map(x=>(x-avg)**2)))
    const results = paths.map(path=>({ret:path.at(-1)-1,dd:Math.min(...drops(path))}))
    return {dates,paths,results,stocks,missing,win:gains.length/n,
      median:(returns[Math.floor(n/2)]+returns[Math.floor((n-1)/2)])/2,
      ratio:gains.length && losses.length?-mean(gains)/mean(losses):null,
      annual:span>=365?paths[0].at(-1)**(365/span)-1:null,
      sharpe:span>=365 && sd>1e-10?avg/sd*Math.sqrt(242):null}
  }
  // V2.0 参考价与自定义模型互相独立，金额以人民币元每股计
  function value(s,inputs){
    const {growth,discount,terminal,years,pe,yieldRate,margin,price,cash,dividend} = inputs
    const eps = Math.min(s.core,s.price/s.pe)
    const reference = eps*Math.min(25,s.medianPE)
    // 五年现金流折现加终值。永续增长必须低于折现率
    let dcf = null
    if(discount>terminal && cash>0){
      const factor = (1+growth/100)/(1+discount/100)
      const flows = Array.from({length:5},(_,i)=>cash*factor**(i+1))
      dcf = flows.reduce((a,b)=>a+b,0)+flows.at(-1)*(100+terminal)/(discount-terminal)
    }
    // 每股盈利按假设复合增长，期末卖价折现到今天
    const scenario = eps*((100+growth)/(100+discount))**years*pe
    return {reference,stress:reference*.7,eps,scenario,dcf,
      pb:s.price/s.pb*s.medianPB,peer:s.peerPE?eps*s.peerPE:null,
      income:dividend>0?dividend*100/yieldRate:null,limit:reference*(1-margin/100),gap:1-price/reference}
  }
  return {cohorts,simulate,drops,value}
})()
// 发布检查在 Node 中复用上述浏览器模型
if(typeof module!=='undefined') module.exports = models
