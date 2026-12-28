# 从 DSH 0.3.0-rc.5 迁移到 0.4.0-rc.1

适用于排查跨版本加载失败、压缩触发点变化、模型重发、工具不可见和插件导航脚本失效。这里记录的是 0.4 的首个候选版。后续版本要重新查已发布的包、类型与实际行为。

先看 [rc.1 发布说明](https://github.com/deepseek-ai/deepseek-harness/releases/tag/dsh-v0.4.0-rc.1) 和 [同一标签中的升级指南](https://github.com/deepseek-ai/deepseek-harness/tree/dsh-v0.4.0-rc.1/docs/upgrade-guide)。有些指南放在早期候选版或 alpha 目录中。目录名不能证明某个已发布版本具备该能力。例如此次测试的五个 0.3 引擎仍使用旧请求错误事件。

## 先判定需要改到哪一层

1. 用旧插件归档和新宿主复现拒载。查归档内 `package/package.json`、实际 profile 的锁文件、插件管理器拒载原因。区分 Node、宿主、peer 三种约束。只在隔离副本试验，保留原配置、会话和权限。
2. 对照目标版本的调用点、类型和打包实现。先单独测试新宿主行为，再测候选插件。旧的自动压缩探针在 0.4 上失败 8 项，其中既有预算变化也有探针只观察工具修剪的问题。不能把失败数当作独立缺陷数。
3. 对每个插件选一个可见结果。若只有范围阻止加载且原有功能复测通过，就只更新声明和相关测试。若事件、参数、阈值或注册表语义变化，保留旧宿主分支并测试新分支。避免长期依赖版本豁免。
4. 从干净提交构建，检查归档、安装后文件、实际运行入口。按 [验收与发布流程](release.md) 区分本机 CLI、Web、Desktop 和真实模型。用户的日常 profile 不用来触发破坏性边界用例。

## 五个插件实际做了什么

下面列的是首次适配的版本，后续修复单列。所有插件都同步了宿主范围、文档和有关测试。有 npm 锁文件的项目也更新了根包声明。

| 合并记录 | 适配前 → 适配后 | 变更与最小验收 |
|---|---|---|
| [自动压缩 #22](https://github.com/Polaris-Leo/dsh-compaction-studio/pull/22) | 0.5.19 → 0.5.20 | 适配常规压力、检查点引用、失败预算、请求结束和配置回传。保存预设，比较预览和真实引擎的临界点，再核对失败恢复。 |
| [Lazy Tools #14](https://github.com/Polaris-Leo/dsh-lazy-tools/pull/14) | 0.5.2 → 0.5.3 | 放宽相关 peer，补齐五个时间线工具。分别观察原生工具列表和 PTC SDK，验证按需加载前后的变化。 |
| [Git 技能 #25](https://github.com/Polaris-Leo/dsh-git-skills/pull/25) | 0.1.24 → 0.1.25 | 改宿主范围、锁文件和测试断言。用可信本地 Git 仓库扫描、选择并安装技能，确认列表已启用。 |
| [本地技能 #3](https://github.com/Polaris-Leo/dsh-local-skills/pull/3) | 0.1.15 → 0.1.16 | 改宿主范围、锁文件和测试断言。添加临时目录，核对发现的技能名和启用状态。跨窗口检查见[技能管理器回归](skill-provider.md)。 |
| [子插件中心 #7](https://github.com/Polaris-Leo/dsh-plugin-hub/pull/7) | 0.7.0 → 0.7.1 | 更新中心及派生框架说明，用 `framework:new` 生成空框架，核对其清单和锁文件根项继承新范围。另在隔离市场安装样例模块，检查已安装列表。 |

后三项没有改业务运行代码。保留模块 ID、会话工具名、数据目录和配置键。派生框架需要单独检查，父项目升级不会改写已生成的独立仓库。

### 宿主和依赖边界

旧的上界 `<0.4.0-0` 会拒绝 0.4.0-rc.1。本批五个归档采用两个区间，保留已验证的旧版下限。只上调上界会漏掉新核心版本的预发布。不要用全局包含预发布的选项掩盖此问题。

```json
{ "engines": { "dsh": ">=0.3.0-rc.1 <0.4.0-0 || >=0.4.0-rc.1 <0.5.0-0" } }
```

- **实测宿主**为 0.3.0-rc.1 至 rc.5 及 0.4.0-rc.1。普通 SemVer 检查还接受 0.3.1、0.4.0、0.4.1，这三项只说明表达式行为。拒绝 0.3.0-rc.0、0.3.1-rc.1、0.4.0-alpha.3、0.4.0-rc.0、0.4.1-rc.1、0.5.0-rc.1 和 0.5.0。
- 自动压缩当时的 DSH peer 为 `dsh-tools`、`dsh-typert-protocol`，与宿主同步采用双区间。`@deepseek-ai/schemastery` 从 3.20.1 到 3.21.0，范围改为 `~3.20.0 || ~3.21.0`。Zod 保留 `~4.6.6`。后续新增的 peer 也应逐一核对。
- Lazy Tools 的 `@deepseek-ai/cordis` 从 4.2.1 到 4.3.0，声明 `~4.2.1 || ~4.3.0`。同命名空间下的 `dsh-agent`、`dsh-llm`、`dsh-scope`、`dsh-session`、`dsh-system-prompt`、`dsh-tools` 使用双区间。保留开发依赖的基线，另用实际宿主验证。其他三个插件没有为这次升级增加运行时 peer。

从每个目标宿主的实际解析路径读取版本，按归档中的每一条 peer 范围检查。只有历史锁文件时，明确标为锁文件复核。保存旧归档被拒、新归档可安装的对照。不要把安装命令成功或单个版本的单测通过当成跨版验证。

## 自动压缩的兼容分支

[基础引擎文档](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/packages/compaction/compaction-basic/README.zh.md) 和 [压力迁移说明](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/docs/upgrade-guide/v0.4.0-alpha.1/compaction-pressure-trigger/guide.zh.md) 给出了原生规则。区分常规压缩触发点、模型允许的输入和本次请求输出。

### 预算和摘要

- 设窗口为 W，本次预留输出为 O，压缩余量为 H，比例为 R。0.3 的压力线为 `floor(min(W × R, W − O − H))`。0.4 为 `floor(min(W × R, W − H))`，原生默认 R 为 0.9，H 为 32,768。宿主可在发送时收紧当次输出。已有用户预设保持原值。
- 插件独立计算固定输入上限 L。取窗口扣除模型最大输出与额外硬预留两者较大值后的余额，再与已声明的模型输入上限、请求保护上限取最小值。缺失的可选上限不参与取小。元数据不全时保留已知限制并报告未知项，不能拿当次输出替代模型最大输出。
- 0.4 桥接把可用容量 C 设为 `min(L − H, maxInputTokens)`，未设置后者时只取前项。向引擎传入至少 `max(H + O, W − C)` 的余量。这里的 `maxInputTokens` 是插件的提前压缩阈值。降低 O 不得扩大 L。模型切换后重新获取目标规格。
- 0.4 压力路径可以直接生成摘要。检查阈值前一位和阈值处是否进入摘要或修剪，避免只统计修剪调用。原路由生成摘要时还要验证 `minSummaryTokens` 是否能放下。插件传递的最低摘要量不超过摘要 `maxTokens`，另测独立摘要路由和空间不足时的提示。
- 新引擎默认 `retainTail=false`，用检查点替换已应答历史，近期对话的引用上限为 `min(quoteTokens, floor(W × quoteRatio))`。显式覆盖近期保留时才切换到原文保留，`retainTokens` 与 `retainRatio` 二选一。恢复继承后按原生策略显示。核对主机配置、RPC 联合校验和设置页预览，避免新字段在传输中丢失。
- 插件的 `compactionRetries` 表示额外尝试次数，0.4 的 `maxPressureFailures` 包含第一次失败，写入时加一，继承显示时减一。它累计同模型连续失败的步骤。独立保留溢出恢复的 `maxOverflowRetries`。压力步骤提前读取失败上限，因此仅包装 `compactPressure` 太晚。检查 `compactStepPressure` 的形态，按请求隔离配置并在卸载时恢复，测试并发路由互不影响。

### 请求事件与重发

[请求结束事件迁移](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/docs/upgrade-guide/v0.3.0-rc.4/agent-request-finish-event/guide.zh.md) 涉及所有请求尝试，包括成功的尝试。

| 本次验证的引擎 | 监听与取值 |
|---|---|
| 0.3 基础引擎 | `agent/request-error`，读 `event.failure`、`event.provider`。 |
| 0.4 基础引擎 | `agent/request-finish`，先读 `reason.kind`。仅在 `error`、`aborted` 下取 `reason.failure`，从 `event.config` 取实际供应商和模型。 |

本插件以基础引擎已解析的 `retainTail` 是否为布尔值辨别这两版，显式的 false 也属于新接口。其他引擎须单独识别。只注册一个恢复监听器。无关事件交给 `next()`，返回 retry 会丢弃本次结果并重发，成功请求也会受影响。

原生上下文溢出和带明确上限的 `max-tokens` 分支沿原生处理链走。插件自行恢复时只匹配自己的输入超限错误，核对信号、Agent、引擎、轮次、步骤和路由，先消费候选状态，成功压缩后最多重发一次。补测普通成功、用户取消、其他错误及切换模型，确保都不会误重发。

## Lazy Tools 与插件页面

- 官方常驻预设补入 `timeline_tree`、`timeline_tasks`、`timeline_pull`、`timeline_read`、`timeline_reply`。与当前 Agent 能访问的工具求交，保留显式延迟选择。反例用 `timeline_private_helper`，避免按前缀把第三方工具全部设为常驻。扫描源码时同时检查常量定义、工具目录和条件注册。
- 升级前检查自定义 preset 是否仍引用已移除的 `dsh-agent-tool-presentation`。按 [工具注册表指南](https://github.com/deepseek-ai/deepseek-harness/blob/dsh-v0.4.0-rc.1/docs/upgrade-guide/v0.3.0-rc.4/tool-registry-selector/guide.zh.md) 在原作用域直接声明 `@deepseek-ai/dsh-tool-registry-native` 或 `@deepseek-ai/dsh-tool-registry-ptc`。PTC 运行时未就绪时检查 preset 可用性，防止继承原生工具。Node PTC 使用 `scoped-repl`，去掉旧的 `executionMode`、`scriptPersistence`、`replScoped`。这属于自定义组合排查，Lazy Tools 本次没有重写注册表。
- 分两个独立 Agent 注册临时无副作用工具。原生模式检查初始工具隐藏而 `tool_search` 可用，搜索后下一步可见，执行恰好一次。PTC 模式分别捕获搜索前后的 ToolStep，比较 SDK 绑定。本次 0.4 实测覆盖 SDK 从隐藏到可见，未据此认定模型已经调用了 `run_code`。完整派发另按 [Lazy Tools 回归](rc3-lazy-tools.md) 检查。
- 插件管理页切换到双栏导航，搜索框与连接器入口调整。旧测试假定入口有 tab 角色，在 0.4 会失效。本次先打开插件页，再按准确名称点击自动压缩，并在插件容器内验证预览和保存结果。新脚本尽量限定导航区域，避免误点同名卡片。不要把定位器失效误判为插件没有加载。

## 其他 0.4 变更按调用点检查

以下来自上游发布和迁移说明。先搜索插件、预设、测试和生成器中的引用，命中后再修改。这里不声称五个项目都实施或验证了这些迁移。

| 调用点 | 迁移动作与反例 |
|---|---|
| Cordis 监听、服务键与卸载 | `ctx.on`、`ctx.once` 第三个参数使用选项对象，如 `{ prepend: true }`。新关联服务键用冒号，如 `remote:demo`，属性访问仍用点。旧点号键在此版仍兼容。新 Fiber 支持 `signal` 与 `task()`，兼容旧版时先探测。卸载时检查任务退出、监听器释放和重载无重复。 |
| Agent 创建与工厂 | 注入 `agents`，把 `ctx.agentLoop.create` 迁到 `ctx.agents.create({ sessionId, agentOptions, meta })`，从返回的 handle 取 agent，结束时释放 handle。自定义工厂实现 `AgentFactory.start`。注册表用 `createFromData` 接收导入或分支数据，用 `resume` 恢复已有会话。 |
| 子代理、作用域与工具 | 去掉 `agentCarrier`。使用默认 `agentEvents` 目标，直接分发时按指南用 `scopeTarget(agent, agent)`。用 `parent.model.current()`、`resolveChildDepth` 和 `resolveChildAgentOptions` 替换旧父代理选项导出。子代理改读最终回复，检查旧结构化输出依赖、workflow 与 Ralph 工具引用。用 fork 当前轮和崩溃后的分支各做一次回归。 |
| 会话搜索、持久化和工作区 | 全文检索看 `ctx.sessionSearch` 和新工具参数。核对 Session fork 新签名、持久化的 `capabilities` 和 `reserveDeletion`。`workspace/session-stop` 改读 `sessionIds` 数组。工作区可含多目录，任务和 webhook 使用 `workspaceId`。用同名或同目录的两个工作区验证隔离，批量删除只用临时会话。 |
| 模型路由、计数与类型 | 标题、时间线、翻译和自动审查检查 `auxiliary-model` 的实际路由及计费，不把辅助请求计入主请求。核对 pi-ai 1.11.0 目录、DeepSeek 图文默认值及推理参数。用图片单测与文本分开验证。自定义 `MessageSourceMap` 等映射在 `@deepseek-ai/dsh-llm/types` 上声明合并。 |
| 自定义 Web 组合与客户端 | 检查 `client-commands` 先于 `ui-commands`，输入触发服务与菜单分别挂载，标准组合已提供它们。侧栏工作区操作和标记可使用新插槽。长对话、队列恢复、背景任务列表、滚动定位和文件预览需按实际交互验证。 |
| Forge、IM 和桌面集成 | Forge 的变更请求操作拆到 status、actions、code、review、discussion、viewer，工作树逻辑独立。复查 IM 线程和流式续写，CUA 说明按需加载、等待暂停与键鼠行为。桌面更新时检查长连接释放和重启，凭据异常不要自动重置。涉及 Windows ARM64、Linux CLI 或平台专用能力时单列实机结果。 |

## 验收记录与后续回归

1. 当时的五个包在独立 Web 环境一起安装，核对每个包的实际版本、配置层和交互。六版真实基础压缩引擎各通过 14 项检查。Web 样例、引擎测试和外部模型回执分开记录。通用 CI 不一定覆盖这六版。
2. [自动压缩 #23](https://github.com/Polaris-Leo/dsh-compaction-studio/pull/23) 后续修复了检查点再次引用大量原文的问题。仅在保护压缩调用内限制引用量，保留常规压缩行为。确认摘要成功、检查点已写、压缩结束早于新输入，再看主请求回执。检查点写入和摘要事件的相对次序以实际引擎为准。重开会话继续输入，确认无重复历史或未知事件。
3. [#24](https://github.com/Polaris-Leo/dsh-compaction-studio/pull/24) 和 [#25](https://github.com/Polaris-Leo/dsh-compaction-studio/pull/25) 分别改进新增输入估算、动态余量及模型差异。对相同的两轮历史分叉，一份按正常策略取未压缩回执，一份只在测试配置收紧保护线。实际净增用本轮输入及缓存读写之和减去上轮可复用基数，按 DSH 已分桶的回执计算。用触发记录的预计总量减基数、减余量得到原始估算。勿累计历史，勿把压缩后输入拿来评估压缩前误差。
4. 设计一组让余量决定是否触发的反例。0.5.23 安装后实测 Kimi 中文短句，原始估算 624，实际净增 667，余量 152，剩余 650 时保护压缩生效。另一组长中文估算 774，余量 198，剩余 1,061 时正常放行。GLM 数字编号实际净增 3,020，估算 3,002，余量 529。模型别名可能指向同一实现，样本数值不作为固定阈值。
5. 单独记录失败。曾出现摘要预算过小导致截断，触发事件存在但原请求仍然发出。验证 `compaction/end` 无错误、检查点唯一、实际输入落在测试线内，再判成功。调整摘要预算后的复测与首次失败分列。粗估用于触发保护，只有精确计数确认超限才拦截。清理临时 profile，复查日常设置和既有历史。

更多反例见[经验表](lessons.md)的 `pressure-finish-040`、`quote-budget-reopen`、`preflight-estimate-pairs` 和 `route-estimate-boundaries`。
