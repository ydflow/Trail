# 贡献指南

感谢参与 Trail · 研迹。当前项目处于快速迭代阶段，贡献目标是：**优先提交小而清晰、可验证、方便合并的改动。**

## 1. 开始开发前

- 使用提问、需求场景与尚待确定的技术方案，先到 [Discussions](https://github.com/ydflow/Trail/discussions) 交流；[社区导航](https://github.com/ydflow/Trail/discussions/38) 汇总了问答、产品构想、研究与成果展示入口。
- 可复现缺陷、数据错误及已有明确验收标准的开发工作，使用 [Issue 表单](https://github.com/ydflow/Trail/issues/new/choose)。讨论形成实施范围后，链接已有 Issue 或创建小任务，保留决策上下文。
- 优先从已有 Issue 开始。可以从[可认领的入门任务](https://github.com/ydflow/Trail/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22+no%3Aassignee+-linked%3Apr)中挑一个空闲任务；动手前先查看 Issue 的 Assignees、`claimed` 标签以及侧栏中是否已有对应的分支或 PR，确认还没人认领。
- 准备处理某个 Issue 时，在 Issue 下评论，第一行单独写 `/claim`，下一行写清你打算负责的范围：

  ```text
  /claim
  我负责补充中文贡献指南里的认领与进度说明。
  ```

  如果还没有人被分配，机器人会把 Issue 分配给你并加上 `claimed` 标签；如果已经有人认领，机器人会回复并说明当前认领者。
- 如果 Issue 已被其他贡献者认领，请先沟通，避免重复实现。
- 认领后需要暂时放下时，在当前 Issue 评论的第一行写 `/release` 或 `/unclaim` 即可让出任务，Issue 仍保持开放。
- 认领后请持续更新进度。如果没有关联的开放 PR 且连续 7 天没有新的进度评论，定时检查会发提醒；提醒后再过 3 天仍无回复，认领才可能被释放。收到提醒后回复一条简短的进度说明即可重新计时，例如：

  ```text
  已复现问题，正在补回归测试，预计周五提交 PR。
  ```
- 大 Issue 可以拆成多个可独立合入的小 PR，不要求一次完成全部 roadmap。

## 2. Commit 规范

Commit message **尽量使用中文描述**，方便维护者和中文贡献者快速理解历史。

推荐保留 Conventional Commit 类型前缀，正文使用中文：

```text
feat: 增加流式事件重连能力
fix: 修复投资组合回撤峰值计算
refactor: 重构 Provider Router 接线
ci: 收敛 PR 检查并降低无关报错
chore: 更新依赖与开发配置
```

原则：

- 一个 commit 尽量只表达一个明确目的；
- 避免 `update`、`fix bug`、`changes` 这类无法理解具体内容的描述；
- 英文技术名词、类名、协议名可以保留，不要求强行翻译。

## 3. PR 要求

PR 描述至少包含：

- 改了什么；
- 为什么要改；
- 对应 Issue（如有）；
- 做了哪些验证；
- 已知未完成项或后续工作（如有）。

如果 PR 只完成大 Issue 的一个独立子能力，请明确说明 scope，不需要为了“关闭整个 Issue”扩大改动范围。

## 4. UI 改动与截图

在 [PR 模板](.github/pull_request_template.md)中注明是否改变用户可见的界面。样式、布局、文案或可见状态有变化时，在正文或评论中展示改后效果。已有界面优先提供前后对比，多个状态选最关键的几个。纯逻辑、测试和内部重构无须截图。

## 5. 测试与 CI

合并到 `main` 必须走 PR。正式审核前按模板填写可复现的测试报告，说明哪项验证覆盖核心改动。已有失败请给出同环境下的 `main` 对照或平台差异说明。

[PR checks](.github/workflows/pr.yml) 按改动范围选择检查。全仓测试在 PR 中作提示，仍需修复新增回归。

涉及以下内容时，请提供更强的验证证据：

- 金融计算与数据正确性；
- Secret / 隐私 / 权限边界；
- 数据迁移或持久化；
- Provider / 外部 API 的真实接线；
- Agent / Eval / Tool Calling 的关键执行路径；
- 会导致数据丢失或不可逆行为的修改。

这类 PR 不一定要求大型完整 E2E，但应至少提供能验证真实边界或关键集成路径的 smoke / integration 结果。

## 6. 保持改动可合并

- 优先小 PR，避免顺手重构大量无关代码；
- 不要为了性能或架构“完美”扩大 scope，除非确实存在明显问题；
- 新增协议或公共类型时保持向后兼容，必要时采用并行迁移；
- stacked PR 请明确依赖关系，前置 PR 合并后及时 rebase，避免重复提交历史。

## 7. 安全

不要提交真实 API Key、Token、Cookie、私钥、数据库连接串或包含敏感信息的截图/日志。

如需测试 Secret Redaction，请使用明显的 fake fixture，并放在测试文件中。
