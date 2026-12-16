export const key = '7aa4a6b9f2eb945e6e88322885f6bfd7ea85f6edc4ce4d6c88ae163ce0dab073'
const hex = value => Uint8Array.from(value.match(/../g), byte => parseInt(byte, 16))
export function canonical(obj) {
  if (Array.isArray(obj)) return '[' + obj.map(canonical).join(',') + ']'
  if (!obj || typeof obj !== 'object') return JSON.stringify(obj)
  return '{' + Object.keys(obj).sort().map(k => JSON.stringify(k) + ':' + canonical(obj[k])).join(',') + '}'
}
export async function verify(message, pub=key, channel="stable") {
  const {release,signature} = message
  if (!/^[a-f0-9]{128}$/.test(signature) || release.format!==1 || !['stable','preview'].includes(channel) ||
      release.channel!==channel || release.kind==='app-update')
    throw Error('未找到对应通道的安装清单')
  const verifier = await crypto.subtle.importKey('raw', hex(pub), 'Ed25519', false, ['verify'])
  if (!await crypto.subtle.verify('Ed25519',verifier,hex(signature),new TextEncoder().encode(canonical(release))))
    throw Error('版本签名校验失败')
  if (channel==='preview' && !release.compose.includes('HIVE_RELEASE_CHANNEL: "preview"'))
    throw Error('预览通道与部署配置不匹配')
  return release
}
export function render(doc, ip, root, port='8643', offline=false) {
  const octets=ip.split('.').map(Number)
  if (octets.length!==4 || octets.some(x=>x>255||x<0||!Number.isInteger(x)) ||
      octets.join('.')!==ip || !/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip))
    throw Error('填写家庭局域网 IPv4 地址')
  if (!/^\/volume[1-9]\d*\/[\p{L}\p{N}_. /-]+$/u.test(root) ||
      root.split('/').slice(2).some(x=>!x || x.trim()!==x || ['.','..'].includes(x)))
    throw Error('选择专用子目录，如 /volume1/docker/HiveDockData')
  if (!/^[1-9]\d{3,4}$/.test(port)||+port<1024||+port>65535) throw Error('端口应为 1024 至 65535')
  let text=doc.compose
  for (const name of ['CORE','MEDIA','WEB','POSTGRES','GATEWAY']) {
    let image=doc.images[name]
    if (image.includes(':latest@') || !/^(ghcr\.io\/hivedock\/[a-z-]+|postgres):[a-zA-Z0-9._-]+@sha256:[a-f0-9]{64}$/.test(image))
      throw Error('镜像未固定摘要')
    if (offline) image=name==='POSTGRES' && image.startsWith('ghcr.io/hivedock/postgres:') ? 'postgres:16-alpine' : image.split('@')[0]
    text=text.replaceAll('@'+name+'@',image)
  }
  if (offline) text=text.replace('x-common: &base','x-common: &base\n  pull_policy: never')
  return text.replaceAll('@ROOT@',root).replaceAll('@IP@',ip).replaceAll('@PORT@',port)
}

export function offlineArchive(release, size, digest) {
  for (const arch of ['arm64', 'amd64']) {
    const expected=release.offline?.[arch]
    if (expected?.name==='hivedock-'+arch+'.tar' && size>0 && expected.size===size &&
        /^[a-f0-9]{64}$/.test(digest) && expected.sha256===digest) return arch
  }
  throw Error('镜像文件与签名清单不匹配，请勿导入')
}
