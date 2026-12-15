# 共享目录、查找与更新接口 v1

> 当前可用命令、部署约束与验证范围见 [Hub 接入说明](../HUB_QUICKSTART.md)。以下为设计目标，含后续扩展。

## 1. 各处放什么

| 类型 | GitLab 仓库相对路径 | 项目级安装 | 用户级安装 |
| --- | --- | --- | --- |
| skills | `skills/<name>/SKILL.md` | `{ProjectRoot}/.agents/skills/<name>/` | `~/.agents/skills/<name>/` |
| knowledge | `knowledge/**/*.knowledge.json` | `{ProjectRoot}/.agents/knowledge/` | `~/.agents/knowledge/` |
| workflows | `workflows/**/*.workflow.json` | `{ProjectRoot}/.agents/workflows/` | `~/.agents/workflows/` |

`~` 表示当前用户的主目录。技能遵循 [Agent Skills 客户端发现惯例](https://agentskills.io/client-implementation/adding-skills-support)，标准本身未强制安装位置。另两类目录是本项目约定。借鉴 [Lark CLI 的 list/read](https://github.com/larksuite/cli/blob/main/cmd/skill/skill.go) 分离检索与正文，团队内容来自内网已发布快照。可跨项目使用的技能显式选择用户级安装，默认安装到当前项目。无需为每个 Agent 复制文件。

## 2. 其他成员怎样获取

1. 项目只指定逻辑别名，服务地址和绑定身份来自[本机服务器配置](HUB_SERVERS.md)。汇总主机对接 GitLab，普通读者不必克隆仓库、输入 GitLab 凭据或注册 Hub 账号。
2. 服务端按来源和发布提交索引。服务分区内的目录键为 `(source, type, key)`。技能的 key 是标准名称，JSON 的 key 是 UUID。关键词按名称、描述或 key 检索，展示名重复时要求指定 key。
3. `list` 与 `read` 默认直接读取团队源。按 key 读取时仅取目标内容，不下载其他资产。消费端按[格式规范](ASSETS.md)检查内容与请求的类型、键。普通读取只返回正文，不安装、写工程或运行脚本。
4. 显式安装时默认落到项目目录。`--global` 落到用户目录。Agent 自动查找本机已安装内容时，先项目、后用户。同键只使用优先级较高的完整条目，不跨目录拼接技能。显式指定团队源时不被本机同名条目覆盖。
5. 项目锁定版本时使用指定提交。无法取得锁定版本时报告缺失，不自动漂移到最新版。未锁定时获取当前已发布版本。离线时若有缓存须标明来源和提交，不可误报为实时数据。

## 3. CLI 约定

命令组拟为 `smithue-cli skills`、`smithue-cli knowledge`、`smithue-cli workflows`。用技能说明通用操作。

| 命令示意 | 作用 |
| --- | --- |
| `smithue-cli skills list --query prop` | 返回团队摘要、来源和 revision |
| `smithue-cli skills read prop-review` | 返回标准 SKILL.md，适合直接交给 Agent |
| `smithue-cli skills read prop-review --file references/rules.md` | 按需读取同一版本的资源 |
| `smithue-cli knowledge read <uuid>` | 返回知识 JSON |
| `smithue-cli workflows read <uuid> --revision <rev>` | 返回指定快照的工作流 JSON |
| `smithue-cli skills install prop-review` | 显式安装完整技能目录，已存在时报告冲突 |
| `smithue-cli skills update prop-review` | 仅更新本机由 CLI 管理的副本，有本地修改时保留并提示 |
| `smithue-cli skills remove prop-review` | 仅移除本机托管副本，保留团队来源及其他人的安装 |
| `smithue-cli skills publish ./prop-review` | 首次发布，先在本机校验与预览 |
| `smithue-cli skills publish ./prop-review --if-match <rev>` | 更新团队条目，禁止覆盖别人的新版本 |
| `smithue-cli skills unpublish prop-review --if-match <rev>` | 单独确认并提交团队下架申请，保留历史版本和统计 |

知识和工作流使用相同动词，参数改为 UUID 或 JSON 文件路径。只有技能支持包内文件参数。CLI 的安装清单独立记录来源、键、提交、作用域和文件摘要，不能改写公共技能元数据。仅对清单中已托管、内容未被本地修改且路径仍属于受控目录的条目执行替换或移除。卸载、下架和清缓存互相独立。

## 4. 服务接口草案

下列路径均相对指定团队源的服务根，起始斜杠只表示路由，不得丢失反向代理前缀。`type` 限定为 `skills`、`knowledge`、`workflows`。读端无登录页面，写端仅供 CLI 使用，沿用已有发布权限。网页没有写入口。GitLab 始终保存发布历史，写入操作通过同一条 GitLab 变更流程处理。

| 方法与路径 | 输入 | 返回 |
| --- | --- | --- |
| `GET /v1/assets/{type}` | 可选 `q`、`revision`、`cursor` | 200，含来源、快照版本、条目摘要和下一页游标 |
| `GET /v1/assets/{type}/{key}` | 可选 `revision`、`If-None-Match` | 200，原始 UTF-8 Markdown 或 JSON，附 ETag 和快照版本。未变化返回 304 |
| `GET /v1/assets/skills/{name}/files` | 固定读取时返回的 `revision` | 200，技能包内相对路径、大小和内容摘要清单 |
| `GET /v1/assets/skills/{name}/files/{path}` | 固定 `revision`，限定在清单内 | 200，原始资源字节 |
| `POST /v1/assets/{type}` | 新文件或完整技能包 | 202，创建提交申请 |
| `PUT /v1/assets/{type}/{key}` | 完整替换内容与 `If-Match` | 202，更新申请，ID 或技能名不得改变 |
| `DELETE /v1/assets/{type}/{key}` | `If-Match` | 202，下架申请，不改写历史 |

读响应中的 ETag 表示条目发布修订，技能包括全部资源。用它作条件写入，避免并发覆盖。服务端接受 JSON 原文或用 multipart 传输标准技能目录中的文件，拒绝绝对路径、目录穿越、链接逃逸及重复路径。客户端只安装同一快照的完整文件集，校验失败保留旧副本。

写响应包含申请 ID 和审核地址。审核合并并成功索引后，默认读取才切换到新快照。JSON 内容变更必须递增版本，技能更新以 Git 修订识别。发布权限不足返回 403，缺失或已下架返回 404，身份或版本冲突返回 409，条件过期返回 412，格式错误返回 422，缺少并发条件返回 428。已下架内容不进入默认搜索，获授权的历史查询可按提交复现。

## 5. 本步可验证的范围

[本地复核命令](ASSETS.md#6-本地复核)可演示目录列表、查找和读取正文。[自动测试](../../scripts/workflows/contract.test.mjs)使用临时内存目录模拟同一来源内的首次发布、读取、条件更新、过期写入拒绝和移除。内存示例按已发布结果直接生效，仅模拟主文件，修订号只在当前实例中有效。它不提供网络、评审、历史下载、包内资源传输或磁盘安装。
