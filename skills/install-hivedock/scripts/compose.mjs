import { readFile } from 'node:fs/promises'
import { render,verify } from '../../../install.mjs'
const flags = new Set(process.argv.slice(2).filter(a=>a.startsWith('--')))
if ([...flags].some(a=>!['--offline','--preview'].includes(a))) throw Error('未知安装选项')
const args = process.argv.slice(2).filter(a=>!flags.has(a))
const offline = flags.has('--offline')
const [path, ip, root, port] = args
if (!path || !ip || !root || args.length>4)
  throw Error('node compose.mjs release.json NAS_IP DATA_ROOT [8643] [--offline] [--preview]')
const doc=await verify(JSON.parse(await readFile(path,'utf8')),undefined,flags.has('--preview')?'preview':'stable')
process.stdout.write(render(doc,ip,root,port,offline))
