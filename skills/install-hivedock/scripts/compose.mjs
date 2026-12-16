import { readFile } from 'node:fs/promises'
import { render,verify } from '../../../install.mjs'
const args = process.argv.slice(2)
const offline = args.at(-1)==='--offline'
if (offline) args.pop()
const [path, ip, root, port] = args
if (!path || !ip || !root || args.length>4)
  throw Error('node compose.mjs release.json NAS_IP DATA_ROOT [8643] [--offline]')
const doc=await verify(JSON.parse(await readFile(path,'utf8')))
process.stdout.write(render(doc,ip,root,port,offline))
