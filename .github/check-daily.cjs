// 用模板检查新版日报的章节顺序、表头、分组及重复代码，旧日报不追溯修改
const fs = require('node:fs')
// 忽略空行和操作系统换行差异
function lines(path) {
  return fs.readFileSync(path,'utf8').split(/\r?\n/).map(line=>line.trim()).filter(Boolean)
}
// 模板中的固定标题及表头是发布格式的唯一来源
const template = lines('日报模板.txt')
const headings = template.filter(line=>line.startsWith('【'))
const header = template.find(line=>line.startsWith('代码 |'))
const sections = template.filter(line=>line.startsWith('【') || ['重点复核','持有跟踪与新买入条件分开判断','全球与ETF'].includes(line))
for(const file of fs.readdirSync('选股',{recursive:true})){
  const date = file.match(/(\d{8})\.txt$/)?.[1]
  if(!date || date<'20261231') continue
  const data = lines('选股/'+file)
  if(!data[0].startsWith(date) || !data.at(-1).startsWith('口径与资料。') ||
     data.filter(line=>sections.includes(line)).join()!==sections.join()) throw Error(file+' 日期、章节或来源不符合日报模板')
  const codes = new Set()
  // 空池也保留表头，避免遗漏某个分池被误认为零只
  let group = ''
  for(const [i,line] of data.entries()){
    if(headings.includes(line)){
      group = line.slice(1,3)
      if(data[i+1]!==header) throw Error(file+' 缺少标准表头 '+line)
    } else if(group && line!==header && i!==data.length-1){
      const fields = line.split('|').map(value=>value.trim())
      if(fields.length!==header.split('|').length || !fields.at(-1).startsWith(group) ||
         !/^\d{6}\.(SH|SZ|BJ)$/.test(fields[0]) || codes.has(fields[0])) throw Error(file+' 检查分池或列数 '+line)
      codes.add(fields[0])
    }
  }
}
