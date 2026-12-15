# SmithUE 团队共享资产格式 v1

[Hub 接入说明](../HUB_QUICKSTART.md) · 团队复用标准 Agent Skills，知识和工作流沿用两种独立 JSON 文件。三类内容都可独立读取。位置、发现、发布和移除规则见[共享目录接口](ASSET_CATALOG.md)。

| 类型 | 保存内容 | 道具审查案例 | 结构依据 |
| --- | --- | --- | --- |
| `Knowledge` | 项目经验、依据和例外 | [为什么组件列表不代表合规](../../examples/knowledge/prop-coverage.knowledge.json) | [JSON Schema](../../schemas/knowledge.schema.json) |
| Agent Skill | Agent 按当前环境调整的方法、失败处理和验收标准 | [如何审查盘点结果](../../examples/skills/prop-review/SKILL.md) | [Agent Skills 公共规范](https://agentskills.io/specification) |
| `Workflow` | 按固定顺序执行的工具、参数、检查和输出 | [如何取得道具资产与组件清单](../../examples/workflows/prop-inventory.workflow.json) | [JSON Schema](../../schemas/workflow.schema.json) |

## 1. 存放与身份

```text
团队 GitLab 知识仓库/
  skills/prop-review/SKILL.md
  knowledge/prop-coverage.knowledge.json
  workflows/prop-inventory.workflow.json
```

技能以目录名为键，入口为大小写完全一致的 `SKILL.md`。知识与工作流支持按领域增加子目录，按完整小写后缀发现 UTF-8 JSON 文件。运行回执、原始会话、凭据和本机绝对路径留在本机。

**下面的字段只适用于知识和工作流。** 两者的展示名和路径不参与身份匹配。

| 公共字段 | 约定 |
| --- | --- |
| `kind` | 固定为 `Knowledge` 或 `Workflow` |
| `schemaVersion` | 当前格式为 `1.0.0`，未知版本拒绝解析 |
| `id` | 首次创建生成小写 UUID。改名、迁移、升级、转交维护均保留，独立派生需新建 ID |
| `version` | 发布版本采用三段数字，如 `1.2.0`。不可用 `latest`、范围或分支名 |
| `name`、`description` | 非空标题与检索摘要，说明何时值得使用 |
| `owner` | 维护团队或岗位标识。无需 Hub 账号，无授权含义 |
| `engines` | 非空且不重复的引擎主次版本数组，如 `["5.2","5.8"]`。仅声明适用意图，实测证据另存 |
| `tags` | 可选，互不重复的非空字符串数组 |

除标记为可选的字段外均必填。对象不接受未定义字段。下文“列表”均为非空、无重复的非空字符串数组。知识还支持可选的 `projects` 列表，填写稳定项目标识。省略表示在知识源允许的范围内不额外限定项目。工作流 v1 沿用原字段，项目适用范围由知识源绑定和调用环境限制。

## 2. 知识 · `*.knowledge.json`

| 字段 | 内容 |
| --- | --- |
| `when` | 适用场景列表，任一场景匹配后可作为候选 |
| `guidance` | 需要遵循或考虑的要点列表 |
| `rationale` | 非空文本，解释原因、假设或历史背景 |
| `verification` | 复核方法列表，描述可观察的预期结果 |
| `exceptions` | 可选，例外和不适用场景列表 |
| `evidence` | 可选，脱敏的证据摘要或反例列表。模拟案例需明确标注 |

知识供检索、解释和引用。涉及正式项目规则时，以项目锁定的规则文件为准。发生冲突时提示复核。示例中即使目录与蓝图列表都非空，继承组件缺失的碰撞响应仍应标为“无法验证”。

## 3. 技能 · `<name>/SKILL.md`

采用 [Agent Skills](https://agentskills.io/specification) 的目录和 YAML 前置元数据。使用者可直接分享已有标准技能。最小示例如下。

```markdown
---
name: prop-review
description: 审查 UE 道具蓝图组件盘点结果，识别范围漏检和缺失的碰撞属性。
---

核对目录、资产和组件清单，分别列出已确认和无法验证的项目。
```

- `name` 与父目录名一致，最多 64 个字符。使用小写字母、数字和单连字符。非空 `description` 最多 1024 个字符，说明用途和适用场景。
- 可选 `license`、`compatibility`、`metadata` 和 `allowed-tools` 使用公共规范。版本可来自 Git 提交，允许作者自愿提供字符串 `metadata.version`。没有强制的 UUID、版本、引擎列表或依赖字段。
- 入口之外可保留 `references/`、`assets/` 和 `scripts/`。默认先获取摘要，按需读取正文及资源。扫描与校验不执行脚本。
- Markdown 中可提示 Agent 检索知识或工作流。找不到资料时要说明缺失依据。客户端不解析自然语言依赖，也不要求同时下载整套目录。

## 4. 工作流 · `*.workflow.json`

沿用 [工作流 v1 规范](WORKFLOW.md)，保留已有 `inputs`、`steps`、`checks` 和 `outputs` 及其校验方式。无需转换旧文件，也无需反向写入关联技能。样例工作流接受 `folder`，依次调用 `scan_assets` 和 `bp_describe_components`，输出 `assets` 与 `components`。两个列表非空只表明样例盘点完成。项目合规结论由技能结合知识和实际证据另行判断。

## 5. 升级、兼容和统计

- 同一知识源内，每个 JSON 资产 UUID 只有一份当前定义。修改内容时递增发布版本，破坏输入输出约定时递增主版本。同名技能按来源、名称和提交追溯。历史发布从 Git 提交恢复。
- 新发布只写短格式。离线校验器兼容旧 `*.smithue-knowledge.json`、`*.smithue-workflow.json` 以及原先带命名空间的 v1 类型值，在内存中规范化，保留 ID 和版本。旧文件需更名并改写类型后才进入新目录的自动发现。旧实验性技能 JSON 已撤销，按标准技能目录重新整理。
- 调用计数独立于资产文件。下载、阅读、索引和更新均不计为执行。正式运行按 [WorkflowRun](WORKFLOW.md) 的工作区和运行 ID 去重，兼容旧回执。知识采纳和技能使用按任务另计，不能从下载次数推算。
- 格式检查不验证语义、权限、实际引擎能力或运行结果。正式发布由服务端处理目录唯一性、版本冲突、评审和快照，消费端只校验取得的文件。

## 6. 本地复核

在插件仓库根目录执行。首次使用先安装校验器依赖。以下脚本仅用于本地格式和接口验收。

```powershell
npm --prefix scripts/workflows ci --ignore-scripts
node scripts/workflows/check.mjs list examples
node scripts/workflows/check.mjs list examples workflows 盘点
node scripts/workflows/check.mjs read examples skills prop-review
node scripts/workflows/check.mjs read examples knowledge 72a09116-767e-4585-94af-aec2374f0d51
node scripts/workflows/check.mjs read examples workflows 0d02026e-555f-456e-bf41-066970f9cf92
node scripts/workflows/check.mjs validate-file examples/skills/prop-review/SKILL.md
node scripts/workflows/check.mjs validate examples/knowledge/prop-coverage.knowledge.json examples/workflows/prop-inventory.workflow.json
npm --prefix scripts/workflows test
```

预期列出三个条目。技能返回原始 Markdown，知识与工作流分别返回对应 JSON。单独校验任一文件都可成功。`validate` 额外检查同一批文件的重名技能及重复 UUID。离线脚本仅遍历显式给出的样例根目录，未连接实际共享服务。
