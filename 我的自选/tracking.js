// 全市场公开快照按需加载，自选信息只写浏览器本地
const tracking = (()=>{
  // 存储键只属于本站，不读取其他网页的偏好
  const key = 'DumbMoney.watch.v1'
  // 已选公司、首次加入时的基准及可选目标价
  let saved = {}
  // 公开数据缓存、上次查看公司及页面请求序号
  let cache, current = '000333', sequence = 0
  // 所有比较都先确认有数字，不能用零代替空白
  const valid = Number.isFinite
  const fmt = (n,unit='')=>valid(n)?n.toFixed(2)+unit:'—'
  const pct = n=>fmt(n,'%')
  // 正基数才显示增长率，亏损或零基数显示金额差额
  const growth = (v,base)=>valid(v) && base>0?(v/base-1)*100:null
  // 只使用已披露数据计算中位数
  function median(values){
    const a = values.filter(valid).sort((a,b)=>a-b)
    const n = a.length
    return n?(a[Math.floor(n/2)]+a[Math.floor((n-1)/2)])/2:null
  }
  // 在各入口同步星标，保留股票原名称供搜索
  function refresh(){
    for(const button of document.querySelectorAll('button.star')){
      const selected = !!saved[button.dataset.code]
      button.setAttribute('aria-pressed',String(selected))
      button.textContent = selected?'★':'☆'
      button.ariaLabel = (selected?'移出自选 ':'加入自选 ')+button.dataset.name
    }
  }
  // 读取自选清单，浏览器禁用存储时允许在本次会话内操作
  function restore(){
    try{
      const value = JSON.parse(localStorage.getItem(key) || '{}')
      saved = Object.fromEntries(Object.entries(value).filter(([code,x])=>/^\d{6}$/.test(code) && x && typeof x.name==='string'))
    }catch{ saved = {} }
  }
  // 只更新本地自选，不通过网络提交
  function persist(){
    try{
      if(Object.keys(saved).length) localStorage.setItem(key,JSON.stringify(saved))
      else localStorage.removeItem(key)
    }catch{
      alert('浏览器禁止保存自选，当前改动只能在本页暂存。')
    }
    refresh()
  }
  // 多页面共享星标按钮，目标价和关注起点跟随股票代码
  function star(parent,code,name){
    const button = add(parent,'button','','star')
    button.dataset.code = code
    button.dataset.name = name
    button.onclick = ()=>{
      if(saved[code]) delete saved[code]
      else saved[code] = {name,target:null}
      persist()
      if(!byId('watch').hidden) open('watch')
    }
    button.setAttribute('aria-pressed',String(!!saved[code]))
    button.textContent = saved[code]?'★':'☆'
    button.ariaLabel = (saved[code]?'移出自选 ':'加入自选 ')+name
    return button
  }
  // 同一公司的财务深链接
  function links(parent,code,name){
    star(parent,code,name)
    add(parent,'a','财务趋势').href = '#trends-'+code
    add(parent,'a','同行对比').href = '#peers-'+code
  }
  // 归档出现才产生分池记录，未列示不能推断为出池
  function timeline(reports,code){
    const events = []
    for(const report of reports){
      const row = report.pools?.find(x=>x.code===code)
      if(row) events.push({date:report.date,...row})
    }
    return events.sort((a,b)=>a.date.localeCompare(b.date))
  }
  // 自选价向下触达时区分本期新触达、持续满足和重新升高
  function priceSignal(old,price,target){
    if(!(target>0) || !valid(price)) return ''
    if(price<=target) return old>target?'本期降至关注价以内':'已到关注价'
    if(valid(old) && old<=target) return '已升回关注价以上'
    return '还需下跌 '+pct((1-target/price)*100)
  }
  // 风险提示仅在同口径的前三季数据之间计算
  function warnings(stock){
    const [last,now] = stock.history.slice(-2)
    if(!last || !now) return ['同期报表缺失，需复核']
    const out = []
    const revenue = growth(now[0],last[0])
    for(const [i,title] of [[1,'归母利润'],[2,'扣非利润'],[6,'经营现金流']]){
      if(valid(last[i]) && valid(now[i]) && now[i]<last[i]) out.push(title+'同比下降')
    }
    for(const [i,title] of [[10,'应收'],[11,'存货']]){
      const change = growth(now[i],last[i])
      if(valid(change) && valid(revenue) && change>revenue+15) out.push(title+'增速超过总收入增速15个百分点')
    }
    return out
  }
  // 上下两期行情使用统一阈值重算，仅说明各项距离，不倒推历史分池
  function checks(stock){
    const rows = []
    // 数值、门槛及单项跨线方向
    function put(name,previous,latest,limit,unit,minimum=false){
      const pass = x=>minimum?x>=limit:x<=limit
      const status = x=>valid(x)?(pass(x)?'达标':'未达标'):'待核实'
      const diff = Math.abs(latest-limit)
      let text = status(latest)
      if(valid(latest) && !pass(latest)) text += ' · 差 '+(diff<.005?'不足0.01':fmt(diff))+(unit==='%'?' 个百分点':unit)
      if(valid(previous) && valid(latest) && pass(previous)!==pass(latest)) text = (pass(latest)?'新达标':'转为未达标')+' · '+text
      rows.push([name,(minimum?'≥':'≤')+limit+unit,fmt(previous,unit),fmt(latest,unit),text])
    }
    const [a,b] = [stock.previous,stock.latest]
    const ratio = x=>x[1]>0 && valid(x[2])?100*x[2]/x[1]:null
    put('滚动 PE（仅正值）',a[1]>0?a[1]:null,b[1]>0?b[1]:null,25,'倍')
    if(valid(b[1]) && b[1]<=0) rows[0].splice(3,2,fmt(b[1],'倍'),'未达标 · 必须为正')
    put('PB ÷ PE',ratio(a),ratio(b),15,'%',true)
    for(const [i,title,max] of [[3,'五年 PE 分位',30],[4,'一年价格位置',25]]){
      put(title+' · A/C',a[i],b[i],max,'%')
      put(title+' · B',a[i],b[i],50,'%')
    }
    put('回撤幅度 · A/B',valid(a[5])?-a[5]:null,valid(b[5])?-b[5]:null,30,'%')
    const years = stock.history.slice(0,5)
    const sum = (xs,i)=>xs.every(x=>valid(x?.[i]))?xs.reduce((n,x)=>n+x[i],0):null
    const income = sum(years.slice(-3),1), cash = sum(years.slice(-3),6)
    const roe = sum(years,5)
    put('五年平均 ROE',null,valid(roe)?roe/5:null,15,'%',true)
    put('三年经营现金覆盖',null,income>0 && valid(cash)?cash/income*100:null,90,'%',true)
    put('四季扣非增长',null,stock.growth,0,'%',true)
    put('扣非非负增长季数',null,stock.quarters,3,'季',true)
    const year = years.at(-1)
    put('年度分红现金覆盖',null,year?.[9]>0 && valid(year[7])?year[7]/year[9]:null,1,'倍',true)
    return rows
  }
  // 原始数据只转为文本单元格，手机允许表格横向滚动
  function table(parent,titles,rows){
    const grid = add(add(parent,'div','','scroll'),'table')
    const head = add(add(grid,'thead'),'tr')
    titles.forEach(t=>add(head,'th',t))
    const body = add(grid,'tbody')
    for(const fields of rows){
      const row = add(body,'tr')
      fields.forEach(v=>add(row,'td',v))
    }
    return body
  }
  // 生成带标签的筛选器
  function options(parent,title,items,initial){
    const select = add(add(parent,'label',title),'select')
    items.forEach((name,i)=>select.add(new Option(name,i)))
    select.selectedIndex = initial
    return select
  }
  // 共享公司搜索，限制每次展示条数，避免渲染五千个按钮
  function search(parent,stocks,watching){
    const box = add(parent,'div','','panel')
    const bar = add(box,'div','','tools')
    const input = add(bar,'input')
    input.type = 'search'
    input.placeholder = '输入公司、股票代码或行业'
    input.ariaLabel = input.placeholder
    const count = add(bar,'small')
    const list = add(box,'div','','searchList')
    input.oninput = ()=>{
      const term = input.value.trim().toUpperCase()
      const found = term?stocks.filter(x=>(x.name+x.code+x.industry).toUpperCase().includes(term)):[]
      count.textContent = term?'找到 '+found.length+' 家'+(found.length>25?'，展示前25家':''):'可搜索 '+stocks.length+' 家 A 股公司'
      list.replaceChildren()
      for(const x of found.slice(0,25)){
        const row = add(list,'div','','row')
        const name = x.name+' · '+x.code+' · '+x.industry
        if(watching){
          add(row,'span',name+' · '+fmt(x.latest[0],' 元'))
          links(add(row,'div','','tools'),x.code,x.name)
        }else add(row,'a',name).href = '#'+(location.hash.startsWith('#peers')?'peers':'trends')+'-'+x.code
      }
    }
    input.oninput()
    return input
  }
  // 展示入选、风险、可量化门槛和自定义价格
  function watch(root,data,archive,values){
    add(root,'h1','我的自选')
    add(root,'small','收盘 '+data.asOf+' · 日报 '+archive.reports.at(-1).date+' · 仅保存在本浏览器，提醒在查看页面时计算')
    const input = search(root,data.stocks,true)
    input.value = watchQuery
    input.oninput()
    input.addEventListener('input',()=>{watchQuery = input.value})
    const list = Object.keys(saved)
    // 基准只在首次打开自选时记录，后续更新可核对目标、风险和指标变化
    let baselineAdded = false
    if(!list.length){
      const box = add(root,'section','','panel')
      add(box,'h2','点击 ☆ 加入自选')
      add(box,'p','搜索公司，或在日报、历史涨跌和估值页面点击星标。这里会显示关注价、条件变化和财报提示。')
      for(const c of ['000333','000538']){
        const s = data.stocks.find(x=>x.code===c)
        if(s) links(add(box,'div',s.name,'tools'),s.code,s.name)
      }
    }
    for(const code of list){
      const s = data.stocks.find(x=>x.code===code)
      const box = add(root,'section','','panel')
      const bar = add(box,'div','','head')
      add(bar,'h2',saved[code].name+' · '+code)
      links(add(bar,'div','','tools'),code,saved[code].name)
      if(!s){add(box,'p','当前公司快照缺失。');continue}
      const history = timeline(archive.reports,code)
      const first = archive.records.find(x=>x.code===code)
      const last = history.at(-1)
      const price = s.latest[0]
      const record = saved[code]
      const next = history.filter((x,i)=>i && x.pool!==history[i-1].pool)
      const latest = archive.reports.at(-1)
      const pool = last?.date===latest.date?last.pool:latest.date===data.signal?'未入池':'本期未列示'
      add(box,'p',s.industry+'　'+(pool.length===1?pool+' 类':pool)+'　'+(last?.date===latest.date?last.reason:'快照复核 · '+s.reason))
      const form = add(box,'div','','tools')
      add(form,'strong','收盘 '+fmt(price,' 元')+'（'+pct(growth(price,s.previous[0]))+'）')
      const target = add(form,'input')
      target.type = 'number'
      target.placeholder = '关注价（元）'
      target.ariaLabel = s.name+'关注价'
      target.min = '0.01'
      target.step = 'any'
      target.value = record.target ?? ''
      const button = add(form,'button','保存关注价')
      const note = add(form,'strong',priceSignal(s.previous[0],price,record.target))
      note.setAttribute('role','status')
      button.onclick = ()=>{
        if(!target.reportValidity()) return
        record.target = target.value?target.valueAsNumber:null
        persist()
        note.textContent = priceSignal(s.previous[0],price,record.target) || '已清除关注价'
      }
      if(first) add(box,'p','首次记录 '+first.signal+' · '+first.group+' · 基准 '+first.baseDate+' '+first.base+' 元 · 至快照收盘 '+pct(growth(price,first.base))+'（未复权）')
      const valuation = values.stocks.find(x=>x.code===code)
      if(valuation && values.asOf===data.asOf){
        const ref = Math.min(valuation.price/valuation.pe,valuation.core)*Math.min(valuation.medianPE,25)
        const zone = price<=ref*.7?'七折压力价以内':price<=ref?'参考价以内':'高于参考价'
        const entered = s.previous[0]>ref && price<=ref
        add(box,'p','V2.0 参考 '+fmt(ref,' 元')+' · 七折 '+fmt(ref*.7,' 元')+' · '+(entered?'本期进入':'')+zone,entered?'signal':'')
      }
      const alerts = warnings(s)
      if(alerts.length) add(box,'p','前三季复核 · '+alerts.join('、'),'signal')
      if(next.length) add(box,'p','最近一次分池变动 '+next.at(-1).date+' · '+history[history.indexOf(next.at(-1))-1].pool+' → '+next.at(-1).pool,'signal')
      const rows = checks(s)
      // 比较首次跟踪时已经披露的财务门槛，不把待核实误报成退步
      const status = rows.slice(7).map(row=>row[4].split(' · ')[0])
      if(!record.baseline){
        record.baseline = {date:data.asOf,price,status}
        baselineAdded = true
      }else if(record.baseline.date<data.asOf){
        const base = record.baseline
        add(box,'p','自首次跟踪快照 '+base.date+' 以来 '+pct(growth(price,base.price))+'（未复权）')
        status.forEach((now,i)=>{
          const old = base.status[i]
          if(old && old!==now && ![old,now].includes('待核实')) add(box,'p',rows[7+i][0]+' · '+old+' → '+now,'signal')
        })
      }
      const changed = rows.filter(x=>/^(新达标|转为未达标)/.test(x[4]))
      if(changed.length) add(box,'p',changed.map(x=>x[0]+' '+x[4].split(' · ')[0]).join('，'),'signal')
      const detail = add(box,'details')
      add(detail,'summary','查看条件差距及分池记录 · '+changed.length+' 项跨线')
      table(detail,['条件','门槛',data.prior,data.asOf,'当前差距'],rows)
      add(detail,'small','财务指标仅列当前值。缺数不算通过，单项达标不等于入池，分红另有成长例外。')
      if(history.length) table(detail,['报告日期','当期分类','复核记录'],history.slice().reverse().map(x=>[x.date,x.pool,x.reason]))
      else add(detail,'p','还没有明确的分池记录。')
    }
    if(baselineAdded) persist()
    add(root,'footer','未列示不代表出池。价格与分位使用收盘快照，非实时行情。分池按相邻两次明确记录比较，首次记录不判定升级。移出自选会清除该股的关注价和首次跟踪基准。')
  }
  // 自选搜索词只保留在当前页面
  let watchQuery = ''
  // 绘制一次一个指标的多公司趋势，缺失期间断线
  function chart(parent,stocks,metric,periods,titles,unit){
    const colors = ['#106d62','#b45c14','#4555b7','#933973']
    const points = stocks.map(s=>periods.map(i=>s.history[i]?.[metric]))
    const all = points.flat().filter(valid)
    if(!all.length){add(parent,'p','本期没有可用数据。');return}
    const top = Math.max(...all), bottom = Math.min(...all)
    const pad = (top-bottom)*.08 || 1
    const width = Math.max(320,parent.clientWidth-36)
    const x = i=>80+(width-104)*i/(periods.length-1)
    const y = v=>18+180*(top+pad-v)/(top-bottom+2*pad)
    const legend = add(parent,'div','','tools')
    stocks.forEach((s,i)=>add(legend,'strong','━ '+s.name).style.color = colors[i])
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
    svg.setAttribute('viewBox','0 0 '+width+' 236')
    svg.setAttribute('role','img')
    svg.ariaLabel = '按报告期比较，具体数值见下表'
    parent.append(svg)
    // 只使用固定的元素和数值坐标，档案内容作为文本
    function draw(tag,attrs,value=''){
      const el = document.createElementNS(svg.namespaceURI,tag)
      for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v)
      el.textContent = value
      svg.append(el)
      return el
    }
    for(let i=0;i<=4;i++){
      const v = top+pad-(top-bottom+2*pad)*i/4
      draw('line',{x1:80,x2:width-24,y1:y(v),y2:y(v),stroke:'#e3ebeb'})
      draw('text',{x:0,y:y(v)+4,'font-size':12,fill:'#546c78'},fmt(v))
    }
    periods.forEach((p,i)=>draw('text',{x:x(i),y:224,'text-anchor':'middle','font-size':12},titles[p].slice(0,4)))
    points.forEach((series,j)=>series.forEach((v,i)=>{
      if(!valid(v)) return
      if(valid(series[i-1])) draw('line',{x1:x(i-1),y1:y(series[i-1]),x2:x(i),y2:y(v),stroke:colors[j],'stroke-width':2.5})
      const dot = draw('circle',{cx:x(i),cy:y(v),r:4,fill:colors[j]})
      dot.append(draw('title',{},stocks[j].name+' '+titles[periods[i]]+' '+fmt(v,unit)))
    }))
  }
  // 全年和前三季度分别比较，行业中位数剔除当前公司及缺失值
  function financial(root,data,selected,peers){
    search(root,data.stocks,false)
    const group = data.stocks.filter(x=>x.industry===selected.industry && x.code!==selected.code)
    const titles = data.periods.map(d=>d.slice(0,4)+(d.endsWith('1231')?' 年报':' 前三季'))
    const head = add(root,'section','','panel')
    const header = add(head,'div','','head')
    add(header,'h2',selected.name+' · '+selected.code+' · '+selected.industry)
    const tools = add(header,'div','','tools')
    star(tools,selected.code,selected.name)
    add(tools,'a',peers?'查看财务趋势':'对比同行 →').href = (peers?'#trends-':'#peers-')+selected.code
    add(head,'small','报表截至 '+titles.at(-1)+' · 同行业另有 '+group.length+' 家 · '+data.asOf+' 数据快照')
    const fields = add(head,'div','','tools')
    const period = options(fields,'统计区间',['最近五个完整财年','前三季度同比'],0)
    const metric = options(fields,'趋势指标',data.metrics,5)
    const focus = options(fields,'对比报告期',titles,4)
    // 按总收入优先提供两个可取消的同业样本
    const selectedPeers = new Set()
    if(peers){
      group.sort((a,b)=>(b.history[4]?.[0]??-Infinity)-(a.history[4]?.[0]??-Infinity))
      group.slice(0,2).forEach(x=>selectedPeers.add(x))
      const panel = add(head,'details')
      panel.open = true
      const count = add(panel,'summary')
      const filter = add(panel,'input')
      filter.type = 'search'
      filter.placeholder = '搜索同行名称或代码'
      filter.ariaLabel = filter.placeholder
      const clear = add(panel,'button','清除同行')
      const choices = add(panel,'div','','tools searchList')
      // 限制同图线条数量，完整同行排名不受影响
      function choose(){
        count.textContent = '选择同行 · 已选 '+selectedPeers.size+' / 3　默认按最近年报总收入选取'
        choices.replaceChildren()
        for(const s of group){
          if(!(s.name+s.code).includes(filter.value.trim()) && !selectedPeers.has(s)) continue
          const label = add(choices,'label','','check')
          const input = add(label,'input')
          input.type = 'checkbox'
          input.checked = selectedPeers.has(s)
          input.disabled = selectedPeers.size>=3 && !input.checked
          label.append(s.name+' '+s.code)
          input.onchange = ()=>{
            if(input.checked) selectedPeers.add(s)
            else selectedPeers.delete(s)
            choose()
            render()
          }
        }
      }
      filter.oninput = choose
      clear.onclick = ()=>{selectedPeers.clear();filter.value='';choose();render()}
      choose()
    }
    const result = add(root,'div')
    // 切换统计区间时更新指标可用性，避免把累计值与全年数混在一起
    function sync(){
      const quarter = period.selectedIndex===1
      for(const [i,opt] of Array.from(focus.options).entries()) opt.disabled = (i>=5)!==quarter
      for(const i of [9,12]) metric.options[i].disabled = quarter
      if(metric.selectedOptions[0].disabled) metric.selectedIndex = 5
      focus.selectedIndex = quarter?6:4
      render()
    }
    // 按当前报告期重算行业样本、名次和趋势变化
    function render(){
      result.replaceChildren()
      const m = metric.selectedIndex, k = focus.selectedIndex
      const periods = period.selectedIndex?[5,6]:[0,1,2,3,4]
      const companies = [selected,...selectedPeers]
      const get = (s,i=m,t=k)=>s.history[t]?.[i]
      const values = group.map(s=>get(s)).filter(valid)
      const unit = data.units[m], title = data.metrics[m]
      const currentValue = get(selected)
      const rank = valid(currentValue)?1+values.filter(v=>v>currentValue).length:null
      const area = add(result,'section','','panel')
      add(area,'h2',title+' · '+titles[k]+'（'+unit+'）')
      const cards = add(area,'div','','tiles')
      const diff = periods.includes(k-1) && valid(get(selected,m,k-1)) && valid(currentValue)?currentValue-get(selected,m,k-1):null
      for(const [caption,value] of [[selected.name,fmt(currentValue)],['同比增减'+(unit==='%'?'（百分点）':''),fmt(diff)],['同行中位数',fmt(median(values))],['数值排名（从高到低）',rank?rank+' / '+(values.length+1):'—']]){
        const box = add(cards,'div')
        add(box,'small',caption)
        add(box,'strong',value)
      }
      chart(area,companies,m,periods,titles,unit)
      table(area,['公司 · '+unit,...periods.map(i=>titles[i])],companies.map(s=>[s.name,...periods.map(t=>fmt(get(s,m,t)))]))
      const detail = add(result,'section','','panel')
      add(detail,'h2',peers?'同一报告期逐项比较 · '+titles[k]:'各项指标历年明细')
      const metrics = data.metrics.map((name,i)=>i).filter(i=>!period.selectedIndex || ![9,12].includes(i))
      const rows = metrics.map(i=>[data.metrics[i]+'（'+data.units[i]+'）',...(peers?
        [...companies.map(s=>fmt(get(s,i))),fmt(median(group.map(s=>get(s,i))))]:
        periods.map(t=>fmt(get(selected,i,t))))])
      const body = table(detail,peers?['指标',...companies.map(x=>x.name),'同行中位数']:['指标',...periods.map(i=>titles[i])],rows)
      body.rows[metrics.indexOf(m)].className = 'focus'
      if(peers){
        const peersBox = add(result,'section','','panel')
        add(peersBox,'h2',selected.industry+' · '+title+'（'+unit+'）')
        add(peersBox,'p','有效同行 '+values.length+' 家，缺失 '+(group.length-values.length)+' 家。数值高低不代表优劣。')
        const sorted = [selected,...group].filter(s=>valid(get(s))).sort((a,b)=>get(b)-get(a))
        // 中位数只计算一次，并列保持首次出现的排名
        const middle = median(values)
        let position = 0
        const ranking = table(peersBox,['数值排名','公司','代码',titles[k],'与同行中位数之差'],sorted.map((s,i)=>{
          if(!i || get(s)!==get(sorted[i-1])) position = i+1
          return [position,s.name,s.code,fmt(get(s)),valid(middle)?fmt(get(s)-middle):'—']
        }))
        sorted.forEach((s,i)=>{
          if(s===selected) ranking.rows[i].className = 'focus'
          const cell = ranking.rows[i].cells[1]
          cell.replaceChildren()
          add(cell,'a',s.name).href = '#peers-'+s.code
        })
      }
      const info = add(result,'details','','panel')
      add(info,'summary','数据来源与口径')
      add(info,'p','按当前东方财富行业分组。各指标中位数均排除本公司和空值。数值排名含本公司，并列取相同名次。缺失用 — 表示，部分公司含上市前可比数据。')
      add(info,'p','总收入含利息等收入，可能与财报主要指标中的营业收入不同。净利率为利润总额减所得税后除以营业总收入。简化自由现金流为经营净现金流减长期资产购建付现。存货周转率为营业成本除以期初期末存货均值。金融企业不宜直接套用工商企业口径。')
      add(info,'p','分红按财年汇总已实施方案，以股本乘每股派现粗估，可能遗漏特别分红或未剔除回购股份。美的集团与云南白药2025年采用已复核金额。未匹配到分红记录时留空。')
      add(info,'a','东方财富财务报表 ↗').href = 'https://data.eastmoney.com/bbsj/'
    }
    period.onchange = sync
    metric.onchange = focus.onchange = render
    sync()
  }
  // 切换栏目时共享下载请求，旧请求完成后不覆盖当前页面
  async function open(mode,code){
    const token = ++sequence
    const root = byId(mode==='watch'?'watch':'financialData')
    root.textContent = '正在加载公司数据…'
    try{
      cache ??= read('./companies.json').then(JSON.parse)
      const [data,archive,values] = await Promise.all([cache,...(mode==='watch'?[read('./archive.json').then(JSON.parse),read('./values.json').then(JSON.parse)]:[])])
      if(token!==sequence) return
      root.replaceChildren()
      if(mode==='watch') watch(root,data,archive,values)
      else{
        current = code || current
        const selected = data.stocks.find(x=>x.code===current)
        if(!selected){
          search(root,data.stocks,false)
          add(root,'p','没有该公司，请重新搜索。')
        } else financial(root,data,selected,mode==='peers')
      }
    }catch(error){
      cache = null
      console.error(error)
      if(token===sequence) root.textContent = '加载失败，请刷新重试。'
    }
  }
  // 多标签页同步，测试环境仅导出纯计算逻辑
  if(typeof window!=='undefined'){
    restore()
    window.addEventListener('storage',event=>{
      if(event.key!==key && event.key!==null) return
      restore()
      refresh()
      if(!byId('watch').hidden) open('watch')
    })
  }
  return {star,links,open,median,checks,priceSignal,warnings,timeline}
})()
if(typeof module!=='undefined') module.exports = tracking
