// 按栏目生成 JSON 文件目录，保留日报和标准的倒序选择。
const fs = require('node:fs')
const assert = require('node:assert/strict')
// 只索引内容文件；日报递归查找，其他栏目只取当前目录。
function files(dir,recursive=false){
  return fs.readdirSync(dir,{recursive}).filter(file=>file.endsWith('.json')).sort().reverse()
}
// 结果属于部署产物，不写回源文件目录。
function write(dir,items){
  assert(items.length && new Set(items).size===items.length,dir+' 目录为空或发生重复')
  fs.mkdirSync('site/'+dir,{recursive:true})
  fs.writeFileSync('site/'+dir+'/index.json',JSON.stringify(items))
}
// 日期索引只收录日报，避免把同目录的模板当作最新一期。
write('选股',files('选股',true).filter(file=>file!=='日报模板.json').map(file=>file.slice(-13,-5)))
write('财务分析',files('财务分析'))
write('选股标准',files('选股标准').map(file=>{
  const rule = JSON.parse(fs.readFileSync('选股标准/'+file,'utf8'))
  assert(/^\d{8}\.json$/.test(file) && rule.title && rule.version && rule.sections.length,file+' 标准格式不符')
  return file.slice(0,-5)
}))
