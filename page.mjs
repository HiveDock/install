import {verify,render} from './install.mjs'
const el=id=>document.getElementById(id)
let release, request=0
async function load(get){
  const id=++request
  release=null
  el('result').hidden=true
  el('generate').disabled=true
  try{
    const data=await verify(await get())
    if(id!==request)return
    release=data
    el('status').textContent='正式版 '+data.platform+' · 签名已验证'
    el('generate').disabled=false
  }catch{
    if(id===request)el('status').textContent='暂未取得可验证的正式版。请查看发行页，或选择离线清单。'
  }
}
el('file').onchange=()=>load(async()=>JSON.parse(await el('file').files[0].text()))
el('install').oninput=()=>{el('result').hidden=true;el('yaml').value='';el('copy').textContent='复制配置'}
el('install').onsubmit=e=>{
  e.preventDefault()
  el('error').textContent=''
  try{
    const ip=el('ip').value, port=el('port').value
    el('yaml').value=render(release,ip,el('root').value,port,el('offline').checked)
    el('result').hidden=false
    el('endpoint').textContent='安装后打开 https://'+ip+':'+port+'/admin/'
  }catch(err){el('error').textContent=err.message}
}
el('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(el('yaml').value);el('copy').textContent='已复制'}
  catch{el('yaml').select();el('error').textContent='请手动复制选中的配置。'}
}
load(async()=> (await fetch('./release.json',{cache:'no-store'})).json())
