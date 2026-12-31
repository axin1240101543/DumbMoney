// 汇总课程 JSON，避免浏览器逐一请求几十个文件。
const fs = require('node:fs')
const files = fs.readdirSync('学习中心').filter(name=>name.endsWith('.json')).sort()
if(!files.length) throw Error('学习中心缺少指标文件')
const lessons = files.map(file=>{
  // 文件编号与标准页锚点保持一致，内容不全时停止发布。
  const item = JSON.parse(fs.readFileSync('学习中心/'+file,'utf8'))
  const {id,title,category,intro,meaning,example,note,question,answer} = item
  if(!/^\d{2}$/.test(id) || !file.startsWith(id+'-') || !category?.includes(' · ') ||
     ![title,intro,meaning,example,note,question,answer].every(Boolean)) throw Error('请检查格式：'+file)
  return item
})
if(new Set(lessons.map(item=>item.id)).size!==lessons.length) throw Error('学习中心编号重复')
// 索引放到对应栏目下，与课程源文件分开。
fs.mkdirSync('site/学习中心',{recursive:true})
fs.writeFileSync('site/学习中心/index.json',JSON.stringify(lessons))
