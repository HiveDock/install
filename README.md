# 蜂巢 HiveDock · 家庭 NAS 安装

[打开安装页面](https://hivedock.github.io/install/) · [查看发行版](https://github.com/HiveDock/install/releases) · [AI 安装 Skill](skills/install-hivedock/SKILL.md)

**[打开公开预览版安装页](https://hivedock.github.io/install/?channel=preview)** · [下载预览版离线文件](https://github.com/HiveDock/install/releases/tag/v3.1.3-app.1.0.3)

预览版仅用于独立空目录、测试账号与测试视频。请勿覆盖已有家庭库或接入家庭网关。首次安装为蜂巢 3.1.3 和塔嗒 1.0.3，登录蜂巢应用中心可检查并安装 1.0.4。两版业务功能相同，用于验证在线更新和数据保留。安装及更新均无需 GitHub 账号。默认入口保留给正式版，首次正式发布前不会生成配置。

## 安装塔嗒家庭视频库

1. 使用支持 Docker 的绿联 UGOS Pro，目标架构为 ARM64 或 x86-64。安装 Docker 并为 NAS 保留固定的内网 IP。准备仅家庭管理员可访问的独立空目录，和项目目录分开。
2. 在安装页面填写地址、端口及目录。确认版本签名通过，复制配置。在绿联 Docker 的项目页面点击「创建」，粘贴配置并部署。[绿联图文教程](https://support.ugnas.com/knowledgecenter/detail/article/zh-CN/411)
3. 用已经登录的 NAS 文件管理器查看数据目录中的「网页证书指纹.txt」。通过浏览器证书详情核对 SHA-256 后，在家庭内网打开安装页面显示的地址。指纹不一致时不要输入账号密码。
4. 从「首次登录.txt」取得管理员初始密码。在蜂巢应用中心设置新密码、家庭名称、家长账号和密码。两套密码分别保存，完成后删除首次登录文件。
5. 登录塔嗒家长后台，生成绑定二维码。手机连上同一家庭 Wi-Fi，在「添加 NAS 视频库」中扫码。与蜂巢显示的家庭根证书指纹核对，再完成 Apple 登录。二维码属于临时凭据，不发给他人。
6. 将测试视频的**副本**放入数据目录下的 `apps/babyvideo/incoming`，待文件稳定后在家长后台手动扫描并导入。成功或重复的文件可能从待导入目录清理。请勿直接移动、改名或删除 media 中的文件。

部署完成后，项目应显示 **7/7 运行中**。其中 storage 会自动准备目录，随后检查存储状态。若未就绪，先看 storage 日志、目录权限及剩余空间，不要反复新建项目。旧版若留下已经正常退出的初始化容器，升级时请使用同版完整配置在原项目重建，保留数据目录和卷。

## 可选的外出访问

本地使用无需组网。需要时在「应用中心 → 网络设置」配置贝锐蒲公英。新建单独的网络，分配独立网关和手机成员，使用自己的账号。网关单独创建 Docker 项目。在 tunnel 容器的终端执行 `pgyvisitor login`，由本人交互输入独立成员凭据。不要向 AI 提供密码。按向导核对访问范围并更新绑定码。不可用时停止该独立项目，保留身份目录。

## 更新与备份

- 在应用中心检查版本并确认更新。已入队时等到完成或失败再操作。底座更新请先保存旧项目配置并核查备份，下载新配置后在**原项目**编辑并重新部署。不要删除项目、清理卷或同时启动两套服务。
- 离线安装请从同一通道的同一发行版下载 `install.html`、`release.json` 和 `hivedock-arm64.tar` 或 `hivedock-amd64.tar`。电脑断网后在新版 Chrome 或 Edge 打开 install.html，展开「使用已下载的版本清单」，依次选择清单和镜像包。确认校验通过且架构正确，在绿联 Docker 导入这个镜像包，然后勾选离线配置。检查不通过请勿导入。离线更新塔嗒时在发布中心选择同版同架构的 `babyvideo-架构.hive` 和 `order-架构.json`。预览版文件名包含版本号，例如 `babyvideo-1.0.4-arm64.hive` 和 `order-1.0.4-arm64.json`。
- 定期备份整个数据目录，包含平台、证书、数据库、原视频、封面及网关身份。数据库请使用一致性备份或在安全停机后复制。升级快照不含原片。恢复前先保留现有资料，验证空目录还原。不要把备份、配置或真实日志提交到 GitHub。

## 使用 AI 帮我安装

复制下面整段给可访问本地 NAS 的 AI 工具。

> 请按照 https://github.com/HiveDock/install 中的安装 Skill，帮我在绿联 NAS 上部署蜂巢和塔嗒家庭视频库，完成存储、数据库和连接检查。保留已有数据，需要登录第三方账号时由我本人操作。

仓库包含部署入口、配置工具和镜像发布工作流。安装器使用 Node.js 22 或更新版本运行 `node --test tests/*.mjs` 验证。

## 镜像发布

[GitHub Actions](https://github.com/HiveDock/install/actions/workflows/publish-images.yml) 在预发行版首次公开时校验签名和两种架构的离线归档，自动推送蜂巢的四个多架构镜像及同版本 PostgreSQL 16 Alpine 镜像。在线安装从 GitHub Pages 获取签名清单，从 GHCR 拉取镜像。应用升级还需要连接 GitHub Releases。离线归档保留 PostgreSQL 官方标签。正式家庭库请等安装页验签通过的正式版。普通用户无需运行工作流或提供 GitHub 凭据。
