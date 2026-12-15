# SmithUE 可复用工作流文件规范 v1

工作流是可以独立发布、检索和调用的文本资产。每个文件描述一项任务，包含输入、步骤、验收条件和输出。Skill 可以引用其 ID，提供选择和使用建议。项目规则仍由 spec 管理。

> 当前可用命令、部署约束与验证范围见 [Hub 接入说明](../HUB_QUICKSTART.md)。以下为设计目标，含后续扩展。 跨资产引用见[团队共享资产格式](ASSETS.md)。

## 1. 资产发现与身份

| 用途 | 文件与位置 | 维护方 |
| --- | --- | --- |
| 共享工作流 | GitLab 知识库的 `workflows/**/*.workflow.json` | 作者提交，团队审核 |
| 项目工作流 | 宿主的 `.agents/workflows/**/*.workflow.json` | 项目维护者 |
| 本地运行日志 | 本机数据目录下每个执行器独立的 `*.runs.jsonl` | 执行器追加，离线补报 |
| 演示数据 | [道具盘点工作流](../../examples/workflows/prop-inventory.workflow.json) · [模拟运行日志](../../examples/workflows/demo-runs.jsonl) | 仅供校验与测试 |

文件采用 UTF-8 JSON。按完整后缀发现并检查 `kind` 和 `schemaVersion`。只读取已授权知识源的锁定快照。导入、预览和索引均不会执行步骤。工作流文件中禁止保存调用量、积分、密钥或本机路径。

- **身份**。首次创建生成小写 UUID，写入 `id`。改名、移动、升级或更换负责人保留 ID。另存为独立工作流时生成新 ID。示例复制到生产目录前也应换 ID。
- **版本**。`schemaVersion` 是文件格式版本。`version` 是工作流发布版本，按 `主.次.修订` 递增。破坏输入输出契约时升主版本。引用锁定 `id + version`，Git 来源另记完整提交哈希。引擎版本和插件版本独立。
- **目录**。一个工作区的当前目录中，同一 ID 只能有一个生效定义。冲突应报告来源与路径，禁止按扫描顺序覆盖。历史版本从锁定提交恢复。已发布的同一 ID 和版本不可换内容，修改后重新发布。下架保留历史统计。
- **权限**。`owner` 是维护责任方。团队身份、审核状态、发布者和贡献归属以受信任的目录记录为准。文件自述不能授权执行或领取奖励。

## 2. 定义与执行语义

结构约束见 [workflow.schema.json](../../schemas/workflow.schema.json)。以道具盘点为例，运行者提供 `{"folder":"/Game/Props"}`，按顺序执行 `scan_assets` 和 `bp_describe_components`。两步合计一次工作流调用。任一列表为空都未满足本例的盘点条件。即使盘点成功，也不能据此判定碰撞或继承组件全部合规。

| 字段 | 约定 |
| --- | --- |
| `kind`、`schemaVersion` | 固定为 `Workflow`、`1.0.0`。未知格式拒绝执行 |
| `name`、`description`、`owner`、`tags` | 展示名、适用说明、维护方与可选标签 |
| `engines` | 声明适用的引擎主次版本，如 `["5.2","5.8"]`。声明本身不证明通过实测 |
| `inputs` | 具名输入和 JSON 类型。v1 所有输入必填，不接受多余输入 |
| `steps` | 顺序执行。步骤 ID 文件内唯一，`tool` 引用实际注册的 SmithUE 工具名，`params` 为具名参数 |
| `checks` | 至少一项，全部满足才可成功。操作符见下文 |
| `outputs` | 具名输出映射到步骤结果。缺少所需输出时不能标记成功 |

步骤参数可以是字符串、数字、布尔值、`{"$input":"folder"}` 或 `{"$step":"scan","path":"/assets/0/path"}`。数组与对象可通过输入和结果传递。引用保留 JSON 类型，只允许引用先前步骤。路径采用 JSON Pointer，相对工具成功响应的 `data`，空字符串表示整个 `data`。路径仅遍历实际 JSON 字段或数组下标，不做代码求值、字符串插值或二次展开。

验收使用相同结果引用。`exists` 要求路径存在且值非 null，`nonEmpty` 要求非空数组、对象或字符串，`equals` 要求与 `value` 严格按 JSON 类型和值相等。值为 0 或 false 不表示缺失。检查明确不通过记为 `failed`，证据缺失或写入结果未知记为 `inconclusive`。

执行器应先绑定目标实例，检查引擎、输入、权限、全部步骤的工具和参数契约。5.2 缺少 5.8 专属工具时在第一步前返回不兼容。运行中任一步出错即停止，保留已完成步骤的证据，不承诺自动回滚。写操作超时先读回，禁止盲目重放。v1 没有内联脚本、循环或工作流递归语法。

## 3. 如何算一次实际调用

结构见 [workflow-run.schema.json](../../schemas/workflow-run.schema.json)。日志每行是一份完整的 `WorkflowRun` 快照。旧版回执仍可读取，归一化后按同一身份去重。计量单位是执行器确认进入执行的逻辑运行。插件的 `CallCount` 计量底层命令，无法据此倒推出工作流调用量。

1. **分配身份**。由唯一负责执行的运行器为每次新任务分配并持久化 `runId`。编辑器、Agent、Hub、CLI 之间转交同一请求时传递该 ID。网络重试、同次任务重试和断点续跑沿用该 ID。用户明确再次执行时创建新 ID。
2. **开始计量**。首个实际步骤被执行端接受后写 `running` 快照。浏览、收藏、下载、排队、权限拒绝、预检失败和开始前取消均为零次。无法确认是否进入执行时先核对回执，不凭点击或网络发送推算。执行器需持久化本地回执以便补报。
3. **结束计量**。追加 `succeeded`、`failed`、`cancelled` 或 `inconclusive` 和 `endedAt`。每次运行只能有一个终态。执行后失败或取消仍算一次调用。崩溃后仅有开始记录时保留为运行未结算，不能算成功。
4. **离线合并**。唯一键为 `(workspaceId, runId)`。除 `status`、`endedAt` 外各字段保持不变。重复投递只保留一次，终态先到也可入账，迟到的开始记录不能覆盖终态。身份冲突或终态矛盾时停止汇总并报告，不取最后写入值。
5. **归属**。`origin` 标识发起入口，`actorId`、`projectId`、`workspaceId` 使用稳定内部 ID。`sourceCommit` 在 Git 来源中记录锁定提交。`engine` 记录完整版本。时间为 UTC 毫秒，按首次 `startedAt` 归属统计周期。跨日补报先合并再按时间筛选。

| 指标 | 计算方法 |
| --- | --- |
| 实际调用 `calls` | 同一工作区、同一工作流的去重 `live` 运行数，包括全部状态。另按 `workflowVersion` 分组 |
| 直接调用 `direct` | `parentRunId` 为 null 的实际调用。面向用户的总任务量按此计算 |
| 嵌套调用 `nested` | 外层编排器另外调用该工作流时记录父运行 ID，子调用有独立 ID。普通步骤不生成子运行 |
| 验收成功 `succeeded` | 终态成功的实际调用。试跑 `test` 和预览 `dryRun` 完全排除 |
| 有效复用 | 后续结合版本、任务和验收证据评估。调用次数仅表示使用频率 |

例如一个父流程调用两个子流程，团队直接发起任务数为 1，三份工作流资产各得到 1 次调用。相同子流程在两个不同业务步骤中独立执行可各计一次。服务端按唯一键更新运行表，以运行表汇总，避免对每次收到的日志行执行累加。日志不上传原始参数、资产内容、提示词或凭据。

## 4. 本地检查

在插件仓库根目录执行。依赖仅安装到检查脚本所在目录。

```powershell
npm --prefix scripts/workflows ci --ignore-scripts
node scripts/workflows/check.mjs validate examples/workflows/prop-inventory.workflow.json
node scripts/workflows/check.mjs stats examples/workflows/demo-runs.jsonl
npm --prefix scripts/workflows test
```

`validate` 可传入多份目录资产，检查格式、重复 ID、步骤依赖和引用。它不连接 UE，不验证工具是否在线。`stats` 可同时传入多份日志，在同一批次内去重。示例共五行，包含同一次运行的开始、成功、重复成功，另有一次嵌套失败和一次预览。预期实际调用 2 次，直接和嵌套各 1 次，成功和失败各 1 次。
