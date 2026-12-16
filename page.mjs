import {verify,render,offlineArchive} from './install.mjs'
const el=id=>document.getElementById(id)
const preview=new URLSearchParams(location.search).get('channel')==='preview'
if (preview) {
  el('status').textContent='正在验证公开预览版…'
  el('notice').hidden=false
  el('root').value='/volume1/docker/HiveDockPreview'
}
let release, request=0, audit=0
function resetArchive(){
  audit++
  el('offline').checked=false
  el('offline').disabled=true
  el('audit').textContent=''
  el('result').hidden=true
  el('yaml').value=''
}
el('archive').onchange=async()=>{
  resetArchive()
  const ticket=audit
  const file=el('archive').files[0]
  if(!file || !release)return
  el('audit').textContent='正在本机计算 SHA-256…'
  try{
    if(!Object.values(release.offline || {}).some(a=>a.size===file.size))
      throw Error('文件大小与签名清单不匹配，请勿导入')
    const hash=await crypto.subtle.digest('SHA-256', await file.arrayBuffer())
    if(ticket!==audit)return
    const digest=Array.from(new Uint8Array(hash), x=>x.toString(16).padStart(2,'0')).join('')
    const arch=offlineArchive(release,file.size,digest)
    el('audit').textContent='镜像校验通过 · '+(arch==='arm64'?'ARM64':'x86-64')+'。请核对 NAS 架构后导入。'
    el('offline').disabled=false
  }catch(error){
    if(ticket===audit)el('audit').textContent=error.message
  }
}
async function load(get){
  const id=++request
  release=null
  resetArchive()
  el('archive').value=''
  el('archive').disabled=true
  el('result').hidden=true
  el('generate').disabled=true
  try{
    const data=await verify(await get(),undefined,preview?'preview':'stable')
    if(id!==request)return
    release=data
    el('archive').disabled=false
    el('status').textContent=(preview?'公开预览版 ':'正式版 ')+data.platform+' · 签名已验证'
    el('generate').disabled=false
  }catch{
    if(id===request)el('status').textContent=preview?'暂未取得可验证的预览版，请稍后重试。':'暂未取得可验证的正式版。请查看发行页，或选择离线清单。'
  }
}
el('file').onchange=()=>load(async()=>JSON.parse(await el('file').files[0].text()))
el('install').oninput=()=>{el('result').hidden=true;el('yaml').value='';el('copy').textContent='复制配置'}
el('install').onsubmit=e=>{
  e.preventDefault()
  el('error').textContent=''
  try{
    if (el('offline').required && !el('offline').checked) throw Error('请先核对归档并确认已导入镜像')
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
load(async()=> (await fetch(preview?'./preview.json':'./release.json',{cache:'no-store'})).json())
