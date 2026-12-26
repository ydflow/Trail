## 改动说明

<!-- 简要说明改了什么、为什么改 -->

## 关联 Issue

<!-- 例如：Closes #123 / Related to #123 -->

## 测试报告（正式审核前必填）

### 环境

- Bun：
- OS：

### 实际执行命令与结果

```text
# 示例
bun test packages/shared/src/foo.test.ts
→ 12 passed / 0 failed

bun run typecheck
→ core/shared/ui/electron 全部 exit 0
```

### 已知失败 / Baseline（如有）

<!--
如果有失败，请说明：
1. 失败项；
2. 是否可在当前 main / origin/main 复现；
3. 为什么与本 PR 无关。
-->

- [ ] 已提供实际测试命令与 pass/fail 结果
- [ ] 已说明测试环境
- [ ] 如果存在已知 baseline / 环境失败，已提供 main 对照或说明
- [ ] 核心改动已有对应 focused test / smoke / integration 验证

## UI 截图（仅可见 UI 变化时必填）

<!-- 已有界面优先附前后对比。也可在评论中提供截图。 -->

- [ ] 本 PR 无可见 UI 变化（无需截图）
- [ ] 本 PR 有可见 UI 变化，已提供修改后的 UI 截图
- [ ] 已提供 Before / After 对比截图（适用时）

### Before（适用时）

<!-- 有可见 UI 变化时拖入截图 -->

### After（适用时）

<!-- 有可见 UI 变化时拖入截图 -->

## Scope / 后续

<!-- 如果只是完成大 Issue 的一个子能力，说明本 PR 边界和未完成项 -->
