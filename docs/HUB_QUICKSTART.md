# SmithUE Hub 接入与验证

插件和 [CLI](../cli/) 在同一条 main 开发，分别构建和发版。Hub 随 CLI 分发。团队只需另建私有 Git 仓库存放经审核的资产。未绑定的项目不访问团队服务。网页无需登录，仅提供查询和统计。团队成员通过 CLI 读写，GitLab 负责合并审核。

## 从源码构建

建议用 Node.js 24、npm 和 Git。CLI 要求 Node.js 22.12 或更高版本，服务用到内置 `node:sqlite`，本次在 Node.js 24.12 验证。以下在仓库根运行。分发前检查压缩包内容，打包不会发布到 npm。

```powershell
npm --prefix cli ci --ignore-scripts
npm --prefix cli run typecheck
npm --prefix cli run build
npm --prefix cli test
npm --prefix cli run test:hub
npm --prefix scripts/workflows ci --ignore-scripts
npm --prefix scripts/workflows test
Push-Location cli
npm pack
Pop-Location
```

以下命令用构建后的 `node cli/dist/cli.js`。成员也可在独立目录中用 `npm install --ignore-scripts <本地tgz路径>`，通过该目录下的 `node_modules/.bin/smithue-cli` 运行。旧版全局 CLI 不包含 Hub。

## 服务端

1. 准备一个私有 GitLab 仓库，保护 main 分支。可以从 [examples](../examples/) 复制 `skills/<name>/SKILL.md` 和所需附件、`knowledge/*.knowledge.json`、`workflows/*.workflow.json` 到仓库根。只提交已脱敏的资产，跳过运行样本和配置。
2. 在内网主机克隆该仓库。为服务账号配置 Git 凭据。只读同步仅需读取权限，提交评审还需要 Git 提交身份、推送新分支和创建合并请求的权限。数据库目录应在所有 Git 工作区之外。
3. 默认关闭上报和发布。需要时在服务进程中分别设置 `SMITHUE_RUN_TOKEN` 与 `SMITHUE_PUBLISH_TOKEN`，使用不同的高熵凭据，每个至少 32 字符。按权限分别交付给成员，保存在仅本机用户可读的文件中。服务器 Git 凭据不交给成员。

```powershell
node cli/dist/cli.js hub serve --root "{PrivateCheckout}" --data "{PrivateData}" --source team-assets --workspace team --sync
```

默认地址为 `http://127.0.0.1:19862/`。启动时从 HEAD 读取，`--sync` 立即并每分钟拉取 origin/main 的快照，不切换工作树。同步失败沿用上次有效快照，接口返回 `stale: true`。检查 `GET /v1/capabilities` 和 `GET /v1/stats`。请保持工作区 ID、来源、仓库路径和数据库目录稳定，迁移时停服务并备份完整数据目录。

团队共享时用内网 HTTPS 反向代理转发到本机端口，保留授权头，限制网络访问范围。匿名读者可以查看资产和统计，切勿暴露到公网。有写凭据时仅允许回环监听。若仅做只读演示，可以用 `--host` 和 `--port` 指定监听地址。远程 HTTP 即使显式允许也禁用 CLI 写入。支持自定义服务，需实现相同的 [API 与身份协商](spec/HUB_SERVERS.md)。

## 按项目绑定

用项目文件的完整路径替换占位符。CLI 在 Windows 上把项目目录与别名的映射保存在用户目录 `%APPDATA%/SmithUE/hubs.json`。凭据引用、安装记录和回执队列按服务器地址、标识、工作区及来源隔离。多个项目绑定同一来源时共用该来源的凭据引用。变更服务器身份时请使用新别名。

```powershell
$project = "{ProjectRoot}/{Project}.uproject"
node cli/dist/cli.js --project $project hub connect https://hub.example.invalid/ --name team
node cli/dist/cli.js --project $project hub status
node cli/dist/cli.js --project $project skills list
node cli/dist/cli.js --project $project skills read prop-review
node cli/dist/cli.js --project $project knowledge list --query "审查"
node cli/dist/cli.js --project $project workflows list
```

要上报，在 connect 命令中加 `--report-runs --run-token-file "{RunKey}"`。发布者另加 `--publish-token-file "{PublishKey}"`。首次绑定时选好权限。仅本机联调可显式使用以下写法。

```powershell
node cli/dist/cli.js --project $project hub connect http://127.0.0.1:19862/ --name local-demo --allow-http --report-runs --run-token-file "{RunKey}"
```

三类资产共用 `list / read / install / update / remove`。Skill 用名称，另外两类用 ID。默认安装到项目的 `.agents/{skills,knowledge,workflows}`，`--global` 安装到用户目录的相应位置。项目 Git 需先忽略安装目标。安装会校验文件，更新和移除拒绝覆盖本地修改。技能附件可用 `skills read <name> --file <相对路径>` 单独获取。读取当前快照可附带 `--revision <commit>`，快照已变化会收到 409，需重新查询。

## 只读工作流验证

启动已加载 SmithUE 的 UE Editor。先用 `instances` 确认目标项目和 PID，多个编辑器分别使用独立会话。示例工作流见 [编辑器连接与项目核验](../examples/workflows/editor-check.workflow.json)。

```powershell
node cli/dist/cli.js instances --terse
$target = @('--project', $project, '--pid', '{EditorPid}', '--session', 'hub-check-{EditorPid}')
$id = 'c33db07b-af79-41de-9546-0886ac70a398'
node cli/dist/cli.js @target workflows run $id
node cli/dist/cli.js @target workflows run $id --confirm
node cli/dist/cli.js @target hub flush
```

第一次仅验证项目、引擎、输入、工具和参数，不计数。核对预览后可用 `--revision <预览中的提交>` 固定版本再确认。有输入时传 `--inputs <JSON文件>`。目前仅允许 `get_protocol_info`、`get_project_info`、`scan_assets` 和 `bp_describe_components`。执行结果保留在客户端。开启上报后只传运行元数据，包含项目目录摘要、引擎、来源提交、时间、状态和标识。未送达的回执可用 `hub flush` 重试。

点击 UE 状态栏 **SmithUE Hub**，或在编辑器控制台执行 `SmithUE.Hub.Open`。浏览器按 5.2 / 5.8 自动筛选。查看最近 7 或 30 个 UTC 日的调用次数和失败数。按工作区与 runId 去重，仅统计当前工作流版本的正式运行。最近一次有明确结果的运行决定验证状态。服务端 SQLite 保存回执和服务身份，Git 仓库只保存内容。解绑用 `node cli/dist/cli.js --project $project hub disable`。

## 提交与下架

先人工检查内容、附件与敏感信息。CLI 预览文件清单，暂不自动生成或脱敏经验。以下命令需启用发布权限。将 knowledge 换成 workflows 或 skills 同样适用，技能传目录。

```powershell
node cli/dist/cli.js --project $project knowledge publish "{File}.knowledge.json"
node cli/dist/cli.js --project $project knowledge publish "{File}.knowledge.json" --confirm
node cli/dist/cli.js --project $project knowledge publish "{File}.knowledge.json" --if-match "{Commit}" --confirm
node cli/dist/cli.js --project $project knowledge unpublish "{Id}" --if-match "{Commit}" --confirm
```

后三条分别演示新增、更新、下架。更新和下架使用最新 list 返回的 revision。修改 JSON 内容需提升版本。服务推送独立的 `hub/<uuid>` 分支并请求 GitLab 创建合并请求。返回 submitted 代表分支已推送，需在 GitLab 核对审核状态。合并并同步后其他成员可见。网页无上传入口。共享凭据仅区分操作权限，不能提供个人身份审计。
