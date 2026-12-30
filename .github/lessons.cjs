// 把每篇 UTF-8 原文整理成网页索引，避免浏览器逐一请求几十个文件
const fs = require('node:fs')
const files = fs.readdirSync('学习中心').filter(name=>name.endsWith('.txt')).sort()
if(!files.length) throw Error('学习中心缺少指标文件')
const lessons = files.map(file=>{
  // 按统一小标题拆分，发现内容不完整时停止发布并指出文件
  const text = fs.readFileSync('学习中心/'+file,'utf8').trim().replaceAll('\r','')
  const [header,intro,meaning,example,note,question,answer] = text.split(/\n\n(?:先弄懂基础|通俗理解|举个例子|读数提醒|想一想|参考答案)\n/)
  const [title,category] = header.split('\n')
  if(!category?.includes(' · ') || ![title,intro,meaning,example,note,question,answer].every(Boolean)) throw Error('请检查格式：'+file)
  return {file,title,category,intro,meaning,example,note,question,answer}
})
// 仅将生成结果写入部署目录，仓库以原文作为唯一内容来源
fs.mkdirSync('site',{recursive:true})
fs.writeFileSync('site/lessons.json',JSON.stringify(lessons))
