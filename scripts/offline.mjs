// Standalone local installer, with the same verifier and pinned key as Pages.
import {readFileSync, writeFileSync} from 'node:fs'
const read=name=>readFileSync(new URL('../'+name,import.meta.url),'utf8')
const html=read('index.html').replace('<link rel="stylesheet" href="style.css">',()=>'<style>'+read('style.css')+'</style>')
const script=read('install.mjs').replace(/^export /gm,'')+'\n'+read('page.mjs')
  .replace(/^import .*$/m,'').replace(/^load\(async.*$/m,`el('status').textContent='请选择下载的正式版本清单和镜像文件。'
el('install').querySelector('details').open=true
el('offline').required=true`)
if(script.includes('fetch(')||script.includes('</script>')) throw Error('离线页不能包含网络请求或嵌套脚本')
writeFileSync(process.argv[2],html.replace('<script type="module" src="page.mjs"></script>',()=>'<script type="module">'+script+'</script>'),{flag:'wx'})
