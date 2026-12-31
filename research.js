// 研究页面按需读取静态数据，独立作用域避免影响原日报
async function openResearch(page){
  const root = byId(page)
  if(root.childElementCount) return
  root.textContent = '正在读取已校验的研究数据…'
  // 百分数、小数统一保留两位，未到期或不可算显示横线
  const num = v=>Number.isFinite(v)?v.toFixed(2):'—'
  const pct = v=>Number.isFinite(v)?num(v*100)+'%':'—'
  const money = v=>Number.isFinite(v)?num(v)+' 元':'—'
  // 标题和原始数据下载入口
  function heading(title,note,link){
    root.replaceChildren()
    const row = add(root,'div','','row')
    const titleBox = add(row,'div')
    add(titleBox,'h1',title)
    add(titleBox,'small',note)
    // 下载沿用原数据地址，点击直接保存文件。
    const download = add(row,'a','下载 JSON 数据')
    download.href = link
    download.download = ''
  }
  // 生成带文字标签的选项
  function select(parent,title,options){
    const input = add(add(parent,'label',title),'select')
    for(const [value,name] of options) input.add(new Option(name,value))
    return input
  }
  // 指标分组，避免用颜色作为唯一判断
  function tiles(parent,items){
    const row = add(parent,'div','','tiles')
    for(const [title,value] of items){
      const card = add(row,'div')
      add(card,'small',title)
      add(card,'strong',value)
    }
  }
  // 横向滚动明细，数值与正文统一口径
  function grid(parent,headers,rows){
    const table = add(add(parent,'div','','scroll'),'table')
    const head = add(add(table,'thead'),'tr')
    headers.forEach(h=>add(head,'th',h))
    const body = add(table,'tbody')
    for(const items of rows){
      const row = add(body,'tr')
      items.forEach(value=>add(row,'td',value))
    }
    return body
  }
  // 按同一纵轴绘制组合与两项基准。零点包含开盘本金
  function plot(parent,result,mode){
    const labels = ['等权组合','沪深300','510300 含分红']
    const colors = ['#087366','#bf691e','#5163b7']
    const paths = result.paths.map(xs=>[0,...(mode==='dd'?models.drops(xs):xs.map(x=>x-1))])
    const low = Math.min(...paths.flat()), high = Math.max(...paths.flat())
    const width = Math.max(330,parent.clientWidth-40)
    const x = i=>62+(width-74)*i/result.dates.length
    const y = v=>14+185*(high-v)/(high-low || 1)
    const legend = add(parent,'div','','tools')
    labels.forEach((s,i)=>add(legend,'small','━ '+s).style.color = colors[i])
    // 仅创建固定 SVG 元素，文本通过 textContent 写入
    function shape(tag,attrs,container){
      const el = document.createElementNS('http://www.w3.org/2000/svg',tag)
      for(const [key,v] of Object.entries(attrs)) el.setAttribute(key,v)
      container.append(el)
      return el
    }
    const svg = shape('svg',{viewBox:'0 0 '+width+' 230',role:'img','aria-label':mode==='dd'?'逐日回撤':'累计收益'},parent)
    for(let k=0;k<=4;k++){
      const v = high-(high-low)*k/4
      shape('line',{x1:62,x2:width-12,y1:y(v),y2:y(v),stroke:'#e0e9eb'},svg)
      shape('text',{x:0,y:y(v)+4,fill:'#54707b','font-size':12},svg).textContent = (v*100).toFixed(1)+'%'
    }
    paths.forEach((p,j)=>shape('polyline',{fill:'none',stroke:colors[j],'stroke-width':j?1.6:2.5,points:p.map((v,i)=>x(i)+','+y(v)).join(' ')},svg))
    for(const i of [0,1]) shape('text',{x:i?width-12:62,y:221,'text-anchor':i?'end':'start','font-size':12},svg).textContent = i?result.dates.at(-1):result.dates[0]
    // 鼠标或触摸定位某一交易日
    const cursor = shape('line',{y1:12,y2:200,stroke:'#6b808b','stroke-dasharray':'3 4'},svg)
    const note = add(parent,'small')
    function inspect(i){
      cursor.setAttribute('x1',x(i))
      cursor.setAttribute('x2',x(i))
      note.textContent = result.dates[i-1]+'　'+labels.map((s,k)=>s+' '+pct(paths[k][i])).join('　')
    }
    svg.onpointermove = event=>{
      const rect = svg.getBoundingClientRect()
      const i = Math.round(((event.clientX-rect.left)*width/rect.width-62)/(width-74)*result.dates.length)
      inspect(Math.max(1,Math.min(i,result.dates.length)))
    }
    inspect(result.dates.length)
  }
  // 回测以同一信号日为组合，避免不同持有天数的样本直接拼接
  function backtest(market,archive){
    heading('策略回测','完整收盘截至 '+market.days.at(-1)+' · 次交易日开盘投入 · 期初等权持有','./market.json')
    const groups = models.cohorts(market,archive)
    const controls = add(root,'div','','tools')
    const source = select(controls,'样本来源',[['年末模拟','旧规则 · 年末模拟'],['首次记录','历史日报 · A股首次记录'],['V2.0','V2.0 · 分池跟踪']])
    const date = select(controls,'信号日',[])
    const group = select(controls,'筛选组',[])
    const horizons = [[0,'截至最新完整收盘'],[-1,'5 个交易日'],[1,'1 个月'],[3,'3 个月'],[6,'6 个月'],[12,'1 年'],[24,'2 年'],[36,'3 年']]
    const horizon = select(controls,'持有期',horizons)
    const output = add(root,'div')
    const notes = add(root,'details','','panel')
    add(notes,'summary','如何计算？查看数据来源、限制和校验范围')
    add(notes,'p','年末组按 2026-12-30 版条件事后重建，仅覆盖三个年末截面，组间有重合。财报追溯修订和退市样本缺失会带来偏差。首次记录按历史涨跌表分类，V2.0 按每只股票首次进入各池的日期统计。')
    add(notes,'p','旧规则首日采用腾讯开盘到收盘比值，之后连乘东方财富每日涨跌幅。日报名单用腾讯前复权行情。沪深300为价格指数，510300按除息前收与派息调整。未计税费、滑点和停牌交易限制。')
    add(notes,'p','最大回撤含开盘本金，后续取每日收盘。上涨比例按正收益个股计，盈亏比为平均盈利除以平均亏损绝对值。满365天才显示年化及夏普，夏普按零无风险利率、242个交易日及日收益总体标准差计算。')
    add(notes,'p','已校验 '+archive.reports.length+' 期日报、'+archive.records.length+' 条首次记录、'+archive.finance.length+' 份财报。自动检查覆盖日期、字段、涨跌计算、分组阈值和重复记录，不能替代公告复核。')
    // 保留研究快照下载，避免跳转到原始 JSON 页面。
    const download = add(notes,'a','下载结构化档案')
    download.href = './archive.json'
    download.download = ''
    // 来源变化时只列出实际存档日期
    function options(){
      date.replaceChildren()
      const days = [...new Set(groups.filter(x=>x.name.startsWith(source.value)).map(x=>x.signal))]
      if(source.value==='V2.0') days.reverse()
      days.forEach(d=>date.add(new Option(d,d)))
      filters()
    }
    // 保持同名策略，便于切换年份比较
    function filters(){
      const previous = group.value
      group.replaceChildren()
      for(const x of groups.filter(x=>x.signal===date.value && x.name.startsWith(source.value))){
        group.add(new Option(x.name.split(' · ')[1]+' · '+x.rows.length+' 只',x.name))
      }
      if([...group.options].some(o=>o.value===previous)) group.value = previous
      renderRun()
    }
    // 展示所选区间和全期限对照，空池与未到期不填零
    function renderRun(){
      output.replaceChildren()
      const sample = groups.find(x=>x.signal===date.value && x.name===group.value)
      if(!sample){add(output,'p','暂无对应记录。');return}
      const result = models.simulate(market,sample,+horizon.value)
      const box = add(output,'section','','panel')
      if(source.value!=='年末模拟') add(box,'a','查看当期日报 ↗').href = '#'+date.value.replaceAll('-','')
      if(result.message){
        add(box,'h2',result.message)
        add(box,'p',sample.rows.map(x=>x.name).join('、'))
      }else{
        const [basket,base] = result.results
        add(box,'h2',result.dates[0]+' 至 '+result.dates.at(-1)+' · '+result.stocks.length+'/'+sample.rows.length+' 只可计算')
        tiles(box,[['累计收益',pct(basket.ret)],['最大回撤',pct(basket.dd)],['相对沪深300',num(100*(basket.ret-base.ret))+' 个百分点'],['上涨比例',pct(result.win)],['年化收益',pct(result.annual)],['夏普比率',num(result.sharpe)],['收益中位数',pct(result.median)],['盈亏比',num(result.ratio)]])
        const chart = add(output,'section','','panel')
        const bar = add(chart,'div','','head')
        add(bar,'h2','组合与基准')
        const mode = select(bar,'曲线',[['returns','累计收益'],['dd','逐日回撤']])
        const canvas = add(chart,'div')
        mode.onchange = ()=>{canvas.replaceChildren();plot(canvas,result,mode.value)}
        mode.onchange()
        grid(chart,['统计','等权组合','沪深300','510300 含分红'],[['累计收益',...result.results.map(x=>pct(x.ret))],['最大回撤',...result.results.map(x=>pct(x.dd))]])
        const details = add(output,'section','','panel')
        add(details,'h2','个股贡献 · 按收益排序')
        grid(details,['样本','代码','持有收益','最大回撤','相对沪深300'],result.stocks.sort((a,b)=>b.ret-a.ret).map(s=>[s.name,s.code,pct(s.ret),pct(s.dd),num(100*(s.ret-base.ret))+' 个百分点']))
      }
      if(result.missing?.length) add(box,'p','开盘或连续行情缺失，已剔除 '+result.missing.join('、'))
      const comparison = add(output,'section','','panel')
      add(comparison,'h2','各组收益 · '+date.value)
      add(comparison,'p','仅比较同日同来源的组。空池、缺行情或未到期显示 —。')
      const peers = groups.filter(x=>x.signal===date.value && x.name.startsWith(source.value))
      const rows = peers.map(x=>[x.name.split(' · ')[1]+' · '+x.rows.length+' 只',...horizons.map(([term])=>{
        const run = models.simulate(market,x,term)
        return run.results?pct(run.results[0].ret)+(run.missing.length?' *':''):'—'
      })])
      // 对照使用相同起止日，避免基准受个股缺失影响
      const reference = peers.find(x=>x.rows.length)
      if(reference){
        for(const [i,name] of [[1,'沪深300'],[2,'510300 含分红']]){
          rows.push([name,...horizons.map(([term])=>pct(models.simulate(market,reference,term).results?.[i].ret))])
        }
      }
      grid(comparison,['分组',...horizons.map(x=>x[1])],rows)
      if(rows.some(row=>row.some(x=>x.endsWith('*')))) add(comparison,'small','* 部分样本行情缺失，按可计算样本等权统计。')
    }
    source.onchange = options
    date.onchange = filters
    group.onchange = horizon.onchange = renderRun
    options()
  }
  // 公司选择与情景估值。输入只供本页试算，不改动档案
  function valuation(data){
    heading('估值中心',data.asOf+' 收盘 · '+data.period+' 财报期 · '+data.stocks.length+' 家复核样本','./values.json')
    const toolbar = add(root,'div','','tools')
    const search = add(toolbar,'input')
    search.type = 'search'
    search.placeholder = '搜索名称、代码或行业'
    search.ariaLabel = search.placeholder
    const company = select(toolbar,'选择公司',[])
    const output = add(root,'div')
    // 搜索结果保持已选公司，首次默认展示美的集团
    function filter(){
      const old = company.value || '000333'
      company.replaceChildren()
      const list = data.stocks.filter(s=>[s.name,s.code,s.industry].join(' ').includes(search.value.trim()))
      for(const s of list) company.add(new Option(s.name+' · '+s.code,s.code))
      if(list.some(s=>s.code===old)) company.value = old
      showStock()
    }
    // 重新选股时使用该公司自己的价格、历史倍数和现金流
    function showStock(){
      output.replaceChildren()
      const s = data.stocks.find(s=>s.code===company.value)
      if(!s){add(output,'p','没有匹配的股票，请更换搜索词。');return}
      const overview = add(output,'section','','panel')
      add(overview,'h2',s.name+' · '+s.industry+' · 收盘 '+money(s.price))
      // 沿用当前公司，无需到财务页重复搜索
      tracking.links(add(overview,'div','','tools'),s.code,s.name)
      add(overview,'small','财报披露 '+s.notice+'　历史样本 '+s.days+' 日　PE '+num(s.pe)+' 倍　PB '+num(s.pb)+' 倍')
      const summary = add(overview,'div')
      const form = add(output,'section','','panel')
      const row = add(form,'div','','head')
      add(row,'h2','情景计算器')
      add(row,'button','恢复初始假设').onclick = showStock
      add(form,'p','默认增长 0%、折现 10%、永续增长 0%，仅作试算。调整参数后，下方估值即时更新。')
      const fields = add(form,'div','','tiles')
      const inputs = {}
      // 数字输入的标签、默认值、下限及上限，百分数按百分单位输入
      function number(key,title,initial,min,max){
        const input = add(add(fields,'label',title),'input')
        input.type = 'number'
        input.value = initial
        input.min = min
        input.max = max
        input.step = key==='years'?1:'any'
        input.required = true
        input.oninput = update
        inputs[key] = input
      }
      number('price','试算价格（元）',s.price,.01,100000)
      number('margin','要求安全边际（%）',30,0,99)
      number('growth','年增长率（%）',0,-90,100)
      number('discount','折现率（%）',10,.1,100)
      number('years','期末 PE 模型年数',3,1,10)
      number('pe','期末 PE（倍）',num(Math.min(25,s.medianPE)),.1,200)
      number('terminal','永续增长率（%）',0,-20,20)
      number('cash','每股自由现金流（元）',num(s.fcf.reduce((n,x)=>n+x,0)*1e8/3/s.shares),-10000,10000)
      number('yieldRate','要求股息率（%）',4,.1,100)
      const dividend = s.payouts.reduce((n,p)=>n+p.amount,0)*1e8/s.shares
      number('dividend','每股分红假设（元）',num(dividend),0,10000)
      add(form,'small',s.payouts.length?data.year+' 年已核对派息总额按当前总股本摊算，含特别分红或非参与股份的影响，不能假设未来持续。':'未核实完整年度派息，默认不计算股息估值，可自行填入每股分红假设。')
      const results = add(output,'section','','panel')
      const info = add(output,'details','','panel')
      add(info,'summary','口径、数据来源与适用范围')
      add(info,'p','V2.0 使用归母与扣非滚动每股盈利中的低值，乘五年正 PE 中位数，上限25倍。安全边际 = 1 − 试算价格 ÷ 参考价。历史分位与绝对估值是两个判断。')
      add(info,'p','历史 PB 采用正值中位数。行业 PE 取东方财富同行业其他正 PE 股票中位数，未调整业务差异。DCF 用过去三年简化自由现金流平均值按现有股本摊算，未调整净债务、少数股东和资本结构，不能等同完整股权估值。')
      add(info,'p','2023 至 2025 年简化自由现金流（亿元） '+s.fcf.join(' / ')+'。估值来自东方财富行情和财务数据，试算不预测未来，也不构成买卖信号。')
      add(info,'a','查看估值数据源 ↗').href = 'https://data.eastmoney.com/gzfx/detail/'+s.code+'.html'
      // 区分固定参考值和用户假设，避免把无效参数算成价格
      function update(){
        summary.replaceChildren()
        results.replaceChildren()
        const params = {}
        for(const [key,field] of Object.entries(inputs)){
          if(!field.validity.valid){
            add(results,'p','请检查「'+field.parentNode.firstChild.textContent+'」，范围 '+field.min+' 至 '+field.max+'。')
            return
          }
          params[key] = field.valueAsNumber
        }
        const v = models.value(s,params)
        tiles(summary,[['V2.0 参考价',money(v.reference)],['七折压力情景',money(v.stress)],['试算安全边际',pct(v.gap)],['要求边际对应价格',money(v.limit)]])
        const gauge = add(summary,'div','','track')
        gauge.setAttribute('aria-hidden','true')
        add(gauge,'i').style.left = Math.min(100,50*params.price/v.reference)+'%'
        add(summary,'small','中点为参考价，刻度右端为参考价两倍。试算价为参考价的 '+num(params.price/v.reference)+' 倍。')
        add(results,'h2','六种估算 · 各模型独立比较')
        if(params.terminal>=params.discount) add(results,'p','永续增长率必须低于折现率，已暂停 DCF 计算。')
        const rows = [
          ['历史 PE · V2.0',v.reference,'每股盈利 '+num(v.eps)+' × min（历史 '+num(s.medianPE)+'，25）'],
          ['历史 PB',v.pb,'每股净资产 '+num(s.price/s.pb)+' × 历史 PB '+num(s.medianPB)],
          ['行业 PE',v.peer,s.peers+' 家同行正 PE 中位数 '+num(s.peerPE)+' × 每股盈利'],
          ['股息率',v.income,'每股派息假设 ÷ 要求股息率，未提供派息则留空'],
          ['简化 DCF',v.dcf,'五年现金流与永续终值折现，现金流非正时不估值'],
          ['期末 PE 折现',v.scenario,params.years+' 年后盈利 × 期末 PE，再折现，不含期间分红']
        ]
        grid(results,['方法','每股估算','安全边际','核算依据'],rows.map(([title,price,note])=>[title,money(price),price?pct(1-params.price/price):'—',note]))
        add(results,'p','期末 PE 模型敏感性分析 · 其余参数不变')
        grid(results,['盈利增长假设','年增长率','折现结果'],[-5,0,5].map((delta,i)=>{
          const growth = params.growth+delta
          return [['偏低','基准','偏高'][i],num(growth)+'%',money(models.value(s,{...params,growth}).scenario)]
        }))
      }
      update()
    }
    search.oninput = filter
    company.onchange = showStock
    filter()
  }
  try{
    if(page==='backtest'){
      const [market,archive] = await Promise.all([read('./market.json'),read('./archive.json')])
      backtest(JSON.parse(market),JSON.parse(archive))
    } else valuation(JSON.parse(await read('./values.json')))
  }catch(error){
    console.error(error)
    root.textContent = '研究数据加载失败，请重新进入本页。'
  }
}
