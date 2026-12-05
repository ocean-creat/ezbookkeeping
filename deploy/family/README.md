# 家庭账本私有部署

应用通过原版 Dockerfile 构建。Compose 只把端口绑定到主机回环地址，用主机的 HTTPS 反向代理提供 iPhone 访问。使用已有的电脑、NAS 或服务器可免租新服务器。主机须保持在线。

首次启动前创建 `ezbookkeeping-family-data` 和 `ezbookkeeping-family-storage` 两个外部 Docker 卷。有旧账本时先核对其卷名并使用旧卷。设置 `FAMILY_LEDGER_URL` 为以斜线结尾的 HTTPS 地址。用 `openssl rand -hex 32` 在主机生成 `FAMILY_LEDGER_SECRET`，通过主机私有环境或权限为 600 的环境文件提供，迁移时沿用。公开注册默认关闭。用原版 `ezbookkeeping userdata user-add` 在主机侧初始化所有者，币种设为 CNY。

备份时停止唯一使用这两个卷的账本实例，将两个卷完整打包到另一块磁盘或加密备份介质，随后重启实例。数据库卷包含 SQLite 数据及日志，附件卷包含头像和交易图片。升级前重复此步骤，保留升级前镜像和备份。恢复时先导入两个新卷，在隔离的测试实例上核对交易笔数、账户余额、月度总额和附件，再切换卷名。保留原卷供回退。密钥单独保存在私有位置。

MCP 默认停用。启用 `FAMILY_LEDGER_MCP=true` 后，服务端只注册查询工具。为外部客户端单独创建短期查询令牌。部署必须通过 HTTPS，避免把令牌加到查询字符串或提交到仓库。
