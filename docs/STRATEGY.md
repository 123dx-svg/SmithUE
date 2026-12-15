# SmithUE 战略定位文档

> 2026-12-15 更新。统一开发主干为 `main`，以 UE 5.8 为主，兼容现有 UE 5.2 项目。团队知识库与 UE6 迁移仍是设计提案。现行发布步骤见[发版规范](spec/RELEASE.md)。

## 一、团队协作与多版本策略

核心目标是让团队成员能在独立的 Agent 会话中复用经过审核的项目经验，并用实际资产验证结果。

- [团队协作与工程经验复用](TEAM_KNOWLEDGE.md)提出独立 GitLab 知识源、项目锁定、贡献审核与道具审查试点。通用编排放在 CLI，业务规范由团队维护。
- [多版本支持与 UE6 迁移](ENGINE_COMPATIBILITY.md)记录 UE5.8 和 UE5.2 的兼容层及分版本验证方式。原分支保留作为回退点。

## 二、UE6 / Verse 定位

依照 [Epic 2026-11-20 的路线更新](https://www.unrealengine.com/news/an-update-on-blueprints-and-the-path-to-ue6)，UE6 计划从抢先体验版起移除蓝图和 Actor Gameplay Framework，转向 Verse 与 Scene Graph。原先假设组件装配能直接沿用，低估了对象模型变化对插件的影响。

继续服务 UE5 存量工程，优先积累资产盘点、依赖关系和行为验收样例。UE6 的组件、层级和属性接口需要单独验证。可复用的部分包括团队知识、验收意图、报告格式和工作流编排。

## 三、Phase 2 演进路线

> 以下为**后续规划**，均不在当前 v1 执行。

### spec 级联模型（.editorconfig 式就近优先）

- v1：集中 specsDir（宿主工程单一目录）
- Phase 2：文件夹级局部覆盖——全局默认 spec + 子文件夹可存 local spec，就近优先、向上级联到根
- 意义：大型项目不同模块有不同规范，无需维护单一巨型 spec

### Linter auto-fix（带 dry-run + 回滚）

- v1：report-only（只读，零风险）
- Phase 2：对可安全自动修复的规则（如 Mobility、CollisionProfile）加 `--fix` 模式
- 安全约束：强制 dry-run 预览 + git-level 回滚备份，企业生产管线才敢用

### Skeletal Mesh / Material / Niagara 工厂

- v1：仅 StaticMesh 输入
- Phase 2：扩展支持 SkeletalMesh、Material 实例标准化、Niagara 系统装配
