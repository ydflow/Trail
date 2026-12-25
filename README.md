<h1 align="center">
  <img src="packages/ui/src/assets/trail-logo.png" width="106" height="106" alt="研迹标志" />
  <br />
  Trail · 研迹
</h1>

<p align="center"><strong>本地优先的 AI 投研工作台</strong></p>

<p align="center">
  <strong><a href="#离线体验">离线体验</a> · <a href="#接入自己的模型">接入模型</a> · <a href="#受控-rsi">受控 RSI</a> · <a href="#产品导览">产品导览</a> · <a href="#仓库导航">项目文档</a> · <a href="docs/ROADMAP.zh-CN.md">路线图</a></strong>
</p>

<p align="center">
  <a href="https://github.com/ydflow/Trail/releases/tag/v2.0.2-windows"><img src="https://img.shields.io/badge/release-v2.0.2-0d8468?style=flat-square&amp;logo=github&amp;logoColor=white" alt="研迹 v2.0.2 正式版" /></a>
  <a href="https://github.com/ydflow/Trail/actions/workflows/pr.yml"><img src="https://img.shields.io/github/actions/workflow/status/ydflow/Trail/pr.yml?branch=main&amp;label=CI&amp;style=flat-square&amp;logo=githubactions&amp;logoColor=white" alt="main 分支 CI 状态" /></a>
  <a href="#系统架构"><img src="https://img.shields.io/badge/Electron-45.8.2-267b99?style=flat-square&amp;logo=electron&amp;logoColor=9fe6f6" alt="Electron 45.8.2" /></a>
  <a href="#验证改动"><img src="https://img.shields.io/badge/TypeScript-5.9.3-3178c6?style=flat-square&amp;logo=typescript&amp;logoColor=white" alt="TypeScript 5.9.3" /></a>
  <a href="#从源码运行"><img src="https://img.shields.io/badge/Bun-1.4.2-996529?style=flat-square&amp;logo=bun&amp;logoColor=white" alt="Bun 1.4.2" /></a>
  <a href="https://github.com/ydflow/Trail/discussions"><img src="https://img.shields.io/badge/GitHub-Discussions-6755b4?style=flat-square&amp;logo=github&amp;logoColor=white" alt="研迹社区讨论" /></a>
</p>

<p align="center">
  <a href="https://github.com/ydflow/Trail/releases/download/v2.0.2-windows/Trail-2.0.2-windows-x64-setup.exe"><img src="docs/assets/readme-v2/download-setup.svg" width="140" alt="下载 Windows x64 安装版" /></a>&nbsp;
  <a href="https://github.com/ydflow/Trail/releases/download/v2.0.2-windows/Trail-2.0.2-windows-x64-portable.exe"><img src="docs/assets/readme-v2/download-portable.svg" width="140" alt="下载 Windows x64 便携版" /></a>
</p>

<p align="center">
  <sub><a href="#安装与校验">安装与校验</a> &nbsp;·&nbsp; <a href="#从源码运行">从源码运行</a> &nbsp;│&nbsp; <strong>简体中文</strong> · <a href="README.en.md">English</a> · <a href="README.tr.md">Türkçe</a></sub>
</p>

**Trail · 研迹** 把 A 股财报、AI 分析和判断记录放在一起。导入 PDF 后，可以按披露时间查原文、复算同比，也可以[接入自己的模型](#接入自己的模型)检查结论遗漏了哪些证据。研究档案[保存在本机](#数据与权限)。

**合同负债下降 32%，就能说明需求走弱吗？** [离线案例](#离线体验)里，现金流量表显示销售收现反而增长了 6%。无需账号或 API Key，就能核对两张报表、查看判断如何修订，再到[受控 RSI 实验](#受控-rsi)中验证这套核查方法能否用于其他公司。

<p align="center">
  <a href="https://ydflow.github.io/Trail/trail-2.0.mp4?v=page16"><img src="docs/assets/readme-v2/trail-2.0-motion.webp" width="960" alt="点击观看研迹 2.0 宣传片《第 16 页》" /></a>
  <br />
  <a href="https://ydflow.github.io/Trail/trail-2.0.mp4?v=page16"><strong>▶ 播放研迹 2.0 宣传片《第 16 页》</strong></a> · 1 分 20 秒 · 4K · 60 fps
</p>

## 受控 RSI

**上次漏查了经销商的付款条款。研究下一家公司时，Agent 怎么知道何时该查、何时该跳过？**

在研迹里，**递归自我改进（Recursive Self-Improvement，RSI）** 发生在研究流程上。每一轮，Agent 都根据上一轮的评测结果修改补查规则，再用相同的资料和预算验证改动。模型权重、评分规则和工具权限保持不变。

### 从一次漏查到一条可验证的方法

1. **补齐本次研究的证据。** 看到合同负债下降时，分别核对销售收现和经销商付款期限。研迹借鉴 Harness² 的思路，让[两路补查](docs/evidence/local-filing-decisions.md)独立检索，共享时间和调用预算。
2. **把方法留给下一次。** 在「反证与裁决」点「提炼为经验」，将触发条件、补查目标、跳过条件和反例存为[方法草稿](packages/shared/src/research/methods.ts)。跨公司复用的是核查步骤。原公司的数字、原文和个人笔记留在原档案里。
3. **让上一轮结果决定下一轮改什么。** [候选生成器](packages/shared/src/evolution/search.ts)只读取开发集的汇总反馈。漏查时调整触发条件，表现停滞时探索其他组合。每个提案保留父版本和改动记录，最多迭代三代。

[![研迹 RSI 三代搜索。8 个提案中有 2 个重复，6 个完成评测。只有 C01 入围，必要补查由命中 1 题增至 3 题。](docs/assets/readme-v2/rsi.svg)](docs/assets/readme-v2/rsi.svg)

*开发集实测，随机种子 `20261217`。8 道合成 A 股研究题中，3 道需要补查。连线表示新方法从哪个版本演变而来。[查看实验记录 #390](https://github.com/ydflow/Trail/pull/390)*

**C01 和 C03 只差一个选择。** 同样遇到渠道归因问题，C01 补查经销商结算条款，在三道题中全部命中（**3/3**）。C03 改查营业收入，命中 **0/3**。这三道题要核实的是付款约定，营收数字无法替代它。

### 判对 7 道题，为何保留原方法？

[![8 道独立回归题的逐题结果。关闭经验、当前版和候选版分别答对 4、5、7 题。](docs/assets/readme-v2/trail.svg)](docs/assets/readme-v2/trail.svg)

上图来自[另一组独立回归实验 #389](https://github.com/ydflow/Trail/pull/389)。候选版使用研究者保存的方法草稿，另外两组分别使用当前方法和关闭经验的设置。在模型、资料快照和预算相同的条件下，三组各回答 8 道合成题，每题回放两次。

| 检查项 | 关闭经验 | 当前版 | 候选版 |
| --- | ---: | ---: | ---: |
| 判定正确 | 4/8 | 5/8 | **7/8** |
| 引用正确 | 1/5 | 2/5 | **4/5** |
| 命中必要补查 | 0/3 | 1/3 | **3/3** |
| 直接证据题 | 1/2 | 1/2 | **1/2** |

**第 6 题只要求读出利润表里的本期营收。** 在 #389 的实验中，三组都没能给出可核验的原文。候选方法比当前版多答对两道归因题，但[预先设定的评分规则](packages/shared/src/evaluation/drill-score.ts)要求两道直接可答题全部判对。因此候选保留为草稿，日常研究沿用原方法。

当前源码的本地重排器 `fts5-dice-v2` 会把直接询问的“营收”与原表的“营业收入”一起用于重排。复跑同一组公开合成题，三组都能引用第 6 题的原文，分别答对 5、6、8 题。这次复跑使用了已知题目，无法据此判断新财报上的准确率。

> **2.0 的实验范围**　正式留出集保持封存。人工审批、限次应用与回退只在独立演练样本上开放，实验结果不会自动改写用户的研究流程。

**复现三代搜索。** 进入「经验库」→「新建经验」→「保存草稿」→「进入自进化实验室」。选择「使用内置方法」，点「新建实验」，输入 `20261217` 后开始。打开「候选详情」即可检查逐题原文、补查路径和去留理由。

[复跑 RSI](#复跑-rsi-实验) · [组合与参数实验](#方法组合与参数实验) · [财报案例](#离线体验)

## 离线体验

[导入自己的财报](#用自己的财报做研究)或从下面的内置案例开始。

### 合同负债下降 32%，需求走弱了吗？

打开 **Trail 2**，无需账号或模型密钥。在研究台右侧点 **「当时漏看了什么证据？」**。上次研究只看了资产负债表，助手会指出漏看的现金流量表。点回答里的编号，就能查看两张报表和一次判断修订。

[![研迹 2.0 研究台。左侧是研究入口，中间显示合同负债与销售收现的六期走势，右侧是待复核判断和可追问的问题。](docs/assets/readme-v2/desk.png)](docs/assets/readme-v2/desk.png)

*Windows 正式版实机截图。案例使用真实证券名称，行情、财务数字和研究记录均为虚构。问答来自[本地预设](packages/ui/src/components/layout/desktop/sampleEvidence.ts)。*

| 点开依据 | 2025 年与 2026 年同期对比 |
| --- | --- |
| ① 资产负债表 · 合同负债 | 9 月末余额从 230.00 亿元降至 156.40 亿元，同比 **−32%** |
| ② 现金流量表 · 销售收现 | 1 至 9 月累计收现从 520.00 亿元增至 551.20 亿元，同比 **+6%** |

**一个是期末余额，一个是期间累计流入。** 两者可以同时成立。展开「查看样例底表」能逐期复算。第二项的同比增幅为 `(551.20 − 520.00) ÷ 520.00 × 100% = 6%`。

[![实机截图，点击依据 2 后打开现金流量表。窗口列出两期金额、同比公式、样例底表和其他引用。](docs/assets/readme-v2/evidence.png)](docs/assets/readme-v2/evidence.png)

点 **「③ 研究复核记录」** 或 **「对比新旧判断」**，就能看到这次复核改了什么。

- **v2** 根据预收款减少，推测经销商回款放缓、终端需求走弱。
- **v3** 补入销售收现后，暂缓这两项判断。公司整体收到的现金无法回答某个经销商是否按期打款。
- **下次复核** 把约定账期与实际打款日期逐笔对照，再核查渠道库存、批价和终端销量。

## 接入自己的模型

在 [Windows 2.0.2 正式版](#安装与校验)或[源码工作台](#从源码运行)中打开 **设置 → 模型服务**。支持 **OpenAI Chat Completions、OpenAI Responses、Anthropic Messages、Gemini** 四种协议。

1. **填写连接信息。** 选用 8 个预设之一，只需填入 API Key。自定义接口请点「添加供应商」，填写 Base URL 和 API Key。
2. **获取模型。** 在密钥框按 Enter 或点「获取模型」，按名称或 ID 搜索并勾选。没有模型目录时可「手动添加」。
3. **保存选择。** 指定默认模型，点「保存并使用」。新增供应商时也可以选「保留当前默认模型」，再点「仅保存」。

**财报决策模型**可以单独选择。在同一页点「一键下载并启用」安装本机 MiniLM，免装 Python。也可以配置 LingDT、Zev-1、Jev、OpenAI Decisions 或云端重排序服务。新研究附上原件时会采用已选模型，可在计划里临时更改。[查看配置与权限](docs/evidence/local-filing-decisions.md)

[![添加供应商窗口。已从 68 个候选模型中选中两个，并在底部指定默认模型。](docs/screenshots/model-services-2026-12-20/narrow-editor.png)](docs/screenshots/model-services-2026-12-20/narrow-editor.png)

*本机模拟网关返回了 68 个可选的对话模型。图中选了两个，底部指定了默认模型。点击截图可查看原图。*

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/model-services-2026-12-20/model-services.png"><img src="docs/screenshots/model-services-2026-12-20/model-services.png" alt="模型服务主页上的两个已保存模型和八个供应商预设" /></a>
      <br /><strong>在卡片上切换</strong><br />点击模型名即可设为默认，无需再填密钥。
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/model-services-2026-12-20/picker.png"><img src="docs/screenshots/model-services-2026-12-20/picker.png" alt="按供应商分组的模型菜单，当前模型旁有勾选标记" /></a>
      <br /><strong>用键盘搜索</strong><br />在助手或设置里输入供应商名和模型名，用方向键选择，按 Enter 确认。
    </td>
  </tr>
</table>

<details>
<summary><strong>查看高级设置与深色模式</strong></summary>

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/screenshots/model-services-2026-12-20/advanced.png"><img src="docs/screenshots/model-services-2026-12-20/advanced.png" alt="单个模型的协议、上下文窗口、输出上限和推理能力" /></a>
      <br /><strong>为模型指定协议</strong><br />同一网关下，每个模型都可以使用不同的协议和上下文窗口。
    </td>
    <td width="50%" valign="top">
      <a href="docs/screenshots/model-services-2026-12-20/dark-list.png"><img src="docs/screenshots/model-services-2026-12-20/dark-list.png" alt="深色模式下，目录有两千多个对话模型" /></a>
      <br /><strong>筛选大型目录</strong><br />用空格分隔关键词。「全选结果」只影响匹配项，刷新时保留已选模型。
    </td>
  </tr>
</table>

</details>

**哪些操作可能计费？** 「获取模型」只查询目录。「检测协议」和「测试已选」会在确认后发送简短请求，供应商可能计费。用外部模型复核研究时，还需单独[确认发送的资料](#哪些操作会访问外部服务)。

[模型接入与故障排查](docs/model-services.zh-CN.md) · [协议对照](docs/model-services.zh-CN.md#协议和测试) · [实机截图记录](docs/screenshots/README.md#model-services)

## 用自己的财报做研究

在离线示例里点 **「用我的股票试一次」**。新草稿只带入可编辑的问题，需要自己选择证券、资料和截止时间。已有草稿时，点 **「继续我的草稿」** 回到原来的内容。

在研究台右上角点数据来源，打开「数据与连接」。即使已有行情、档案或模型配置，也可以选择「进入离线演示」。演示助手只使用内置案例，可以直接问「最大的风险是什么？」并点击回答中的编号核对依据。选「退出离线演示」可返回自己的工作台。

### 离线演示导览

Windows 上使用当前主线的 2.0 构建时，双击 `start-trail.cmd`，选择 **宣传演示**（按 1）或 **我的工作台**（按 2）。按 Esc 退出。也可用 `start-trail.cmd --trail-showcase` 或 `start-trail.cmd --workspace` 直接进入相应模式。

启动器将演示和工作台分别放在 `%LOCALAPPDATA%\研迹2.0-宣传演示` 和 `%LOCALAPPDATA%\研迹2.0`。两个入口使用同一套构建。演示不继承工作台的模型密钥、服务配置或命令行工具路径。原有的 `--milvus` 命令保留服务启动流程及原数据目录。

演示提供 25 个可交互的示例画面，使用虚构的行情、财报、模型和实验结果。不会下单、发布真实方法或更改账户权限。演示中的选择在当前窗口内保留，重新加载后重置。绕过启动器直接给 Electron 主进程传 `--trail-showcase` 只会切换界面，不会隔离数据目录。

- **完成一次研究**　按 Ctrl + N，预览计划，查看「模型与资料权限」，返回后开始研究。可暂停、继续或点「多跳取证」查看补查路径。在「反证与裁决」打开报告，按引用编号核对两期原文。把「最多检索」改为 6 次，可演练预算不足、追加重试和保留部分报告。
- **复核判断**　在报告中打开「版本对比」，逐条采纳或保留判断，保存后查看跟踪计划。在判断图谱中点证据卡可回到原文。
- **比较公司**　在「机会发现」选择两到三家公司，进入对比，点证券名打开证券工作台。在日 K 图拖选区间，或用日期选项切换。进入「投资组合」可调节冲击幅度，查看模拟调仓的影响。
- **验证研究方法**　从「补查对比」提炼经验，进入自进化实验室，切换组合搜索、协方差适应与对照评测。独立评测采用固定案例，能模拟审核、灰度应用和回滚。

按 Alt + ← 返回上一步，点「研究台」回到首页。要打开个人数据，请重新运行启动器并选择「我的工作台」。演示窗口中的「用我的股票试一次」仍使用演示目录。

### 使用自己的资料

需要在线行情时，在「我的工作台 → 设置 → 连接」中保存或替换 Tushare Pro 的 Token。保存后连接会停用。点击「测试并启用」会用已保存的 Token 查询 600519.SH 的最近收盘价，成功后启用，失败时保持停用。自选股优先使用本机沪深目录中的中文名，目录缺失时可使用内置的常用股票名称。切换数据源不会删除本机目录。

在「新研究」中点 `@` 更新沪深目录，按证券简称、公司全称片段或六位代码选股。研究计划中可只保留 Tushare 支持的项目。沪深报价是日线收盘数据，公告、分钟行情等权限独立，核对引用时使用报告留存的快照。

1. **定问题。** 点「新研究」，选择沪深证券。可以从这个问题开始。
   > 只用截至指定日期已披露的材料，核对本期与上年同期的合同负债和销售收现。请给出页码、单位和同比算式，并列出判断经销商是否延迟付款还缺哪些资料。
2. **选原件。** 进入「本地财报」→「选择 PDF」，核对证券代码、报告期末和实际披露日期。点「查看原文」，选中相关位置后点「加入本次研究」。每批最多 12 份，每份不超过 32 MiB，每次研究最多选 12 处引用。
3. **确认范围。** 预览研究计划，允许使用「公司与财务」资料，设置来源和工具调用上限。回看历史判断时，把截止时刻设为当时做出判断的时间。
4. **检查报告。** 从引用回到 PDF 原页，对照币种、单位、期间和报表口径。对有分歧的结论，查看反证和缺失资料，再决定采纳修订、保留原判断、编辑或稍后处理。

> **报告期末和披露日有什么区别？** 假设三季报截至 9 月 30 日，10 月 28 日才披露。重看 10 月 15 日的判断时，这份报告不能作为依据。如果只知道披露日期，研迹按上海时间当天结束时计入，避免在当天上午提前使用这份资料。

## 产品导览

| 研究者的问题 | 在研迹里怎么做 |
| --- | --- |
| 能用自己的模型复核报告吗？ | 在[模型服务](#接入自己的模型)选择供应商和默认模型，在研究计划中为需要的角色选择模型，预览本次发送内容后授权。 |
| 下次怎么避免漏查？ | 从「补查对比」提炼方法，在[经验库](packages/ui/src/components/learning/MethodLibrary.tsx)预览适用条件，进入[自进化实验室](packages/ui/src/components/evolution/Lab.tsx)比较不同版本。 |
| 哪些自选股也有这种背离？ | 在「机会发现」输入「合同负债下降、销售收现增长」，核对[命中条件和缺失原因](packages/ui/src/components/markets/StatementStudy.tsx)。还可使用 [17 项策略筛选规则](packages/shared/src/screening/strategies.ts)。 |
| 哪几家公司可以直接比较？ | 在同一截止时刻对齐[合同负债、销售收现、营收、净利润和经营现金流](packages/core/src/statement-study.ts)，检查币种、期间和报表口径。 |
| 这段行情比指数强多少？ | 框选一段日 K 线，与[同期沪深 300](packages/ui/src/components/markets/IntervalSummary.tsx)对照。按披露时间拆分行情，把区间收藏到研究档案。 |
| 只查一个数字，还是核对多种解释？ | 选择快查、标准研究或争议深研，再按[研究策略](packages/shared/src/strategies/presets.ts)检查资料来源和预算。有分歧时可启用[多跳检索与一次补查](docs/evidence/local-filing-decisions.md)。 |
| 下次发生什么变化才需要重看？ | 为合同负债、预付比例或付款期限设置[跟踪条件](packages/shared/src/research/tracking.ts)。新资料触发复核时，对照[判断版本](packages/core/src/judgments.ts)和修改理由。 |
| 一只股票会给组合带来多大影响？ | 读取已授权账户，或导入 [CSV / TSV 持仓](packages/shared/src/portfolio-import/holdings-book.ts)。可隐藏金额，分别模拟[单股和多股价格变化](packages/ui/src/components/markets/HoldingStress.tsx)。 |
| 怎样不用鼠标找到股票、页面或操作？ | 按 Ctrl + K（Mac 按 ⌘K）打开搜索，用前缀缩小范围。见[搜索快捷键](docs/command-palette.md#中文)。 |
| 怎样把结果交给同事复核？ | 从报告[导出 Markdown 或 SVG 分享卡片](packages/ui/src/components/research/ExportMenu.tsx)。分享前核对引用、数据授权和敏感信息。 |

例如，某只股票占组合 **26%**，假设它下跌 **10%** 且其他持仓不变，它对组合收益的贡献就是 **−2.6 个百分点**。可以在组合里改变假设，观察风险集中在哪几只证券。情景计算不会提交交易。

### 界面概念图

以下是 2.0 的设计稿，数据均为模拟值。点击任一图片查看大图，正式版实机界面见[离线体验](#离线体验)。

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/readme-v2/concept-judgments.png"><img src="docs/assets/readme-v2/concept-judgments.png" alt="判断图谱概念图，合同负债和销售收现沿不同路径关联到同一判断" /></a>
      <br /><strong>判断图谱</strong><br />哪一条证据改变了原来的判断？
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/readme-v2/concept-retrieval.png"><img src="docs/assets/readme-v2/concept-retrieval.png" alt="多跳取证概念图，分轮展示检索问题、命中段落和停止原因" /></a>
      <br /><strong>多跳取证</strong><br />从哪一页出发，为什么还要再查一次？
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <a href="docs/assets/readme-v2/concept-security.png"><img src="docs/assets/readme-v2/concept-security.png" alt="证券工作台概念图，展示 K 线、成交量和区间追问" /></a>
      <br /><strong>证券工作台</strong><br />这段行情发生时，公司披露了什么？
    </td>
    <td width="50%" valign="top">
      <a href="docs/assets/readme-v2/concept-portfolio.png"><img src="docs/assets/readme-v2/concept-portfolio.png" alt="投资组合概念图，展示持仓权重、风险分布和压力情景" /></a>
      <br /><strong>投资组合</strong><br />一只股票的波动会怎样影响整个组合？
    </td>
  </tr>
</table>

[查看 25 个界面与设计规范全景图](docs/assets/readme-v2/concept-overview.png)

## 系统架构

研迹把桌面交互、Agent 会话和研究任务分开管理。窗口负责展示与确认，Electron 主进程负责执行。刷新窗口后，界面会重新读取同一任务的进度。

[![研迹桌面架构。React 经白名单 IPC 连接主进程，主进程管理会话、研究执行、财报取证和本机存储，按权限连接外部服务。](docs/assets/readme-v2/architecture.svg)](docs/assets/readme-v2/architecture.svg)

### 一次研究如何执行

1. **把问题转成计划。** [规划器](packages/shared/src/research/planner.ts)把策略映射到技能和取数能力。快查最多选三项，标准研究按策略展开，争议深研适合分别核对几种解释。开始前可以调整资料范围、时间、检索次数和分析预算。
2. **按时点取数。** [数据路由](packages/shared/src/providers/router.ts)按能力选择可用来源。[时点过滤](packages/shared/src/research/as-of.ts)检查资料当时是否已经公开。指定历史时点后，无法核实时间的材料会被排除。
3. **查原文并找反证。** 默认用 SQLite FTS5 和 BM25 检索本地财报。选用决策模型后可做单轮或[多跳检索](packages/shared/src/retrieval/path.ts)。每轮最多取 6 个候选，多跳最多打分 3 次。
4. **复算可验证的数字。** [复算器](packages/shared/src/research/recalculation.ts)使用 BigInt 定点计算，统一元、千元、万元和亿元。计算变动率前先核对标的、币种、指标、期间和口径。分母为零或资料不全时，明确标为证据不足。
5. **保存结果与分歧。** [研究服务](packages/shared/src/research/service.ts)记录工具执行结果、来源和报告。进入[判断复核](packages/shared/src/research/review.ts)后，研究者可以保留原判断或形成新版本，回看每一次修改的理由。

<details>
<summary><strong>展开看一次补查如何工作</strong></summary>

在单轮或多跳模式下勾选「允许补查一次」。仍以上面的回款问题为例，首轮缺少证据时，[补查逻辑](packages/shared/src/research/probe.ts)会在同一份文件版本和披露截止时点内，分别核对两组问题。

- **路径 A 核对销售收现。** 回到现金流量表，比对本期与上年同期的数字、单位和期间。公司整体收现只能说明总量变化，具体经销商的付款情况仍待核实。
- **路径 B 核对付款条件。** 查找经销商预付比例或付款期限的前后变化。原文没有明确说明变化时，保留这一缺口。如果问题不涉及条款缺口，这一路改查营收。

两路独立读取原件，共享同一份时间和调用预算。预算不足以完成两路时保留首轮结果。可在「补查对比」返回原页，在「反证与裁决」查看分歧、撤回解释或放弃补查结果。变更另存报告版本。

[决策模型配置与复现步骤](docs/evidence/local-filing-decisions.md) · [原件解析](packages/shared/src/filings/pdf.ts) · [数字核验](packages/shared/src/research/verification.ts)

</details>

<details>
<summary><strong>展开看 Agent、研究策略与工具如何协作</strong></summary>

[AgentKernelHost](apps/electron/src/main/kernelHost.ts)连接桌面、会话内核和研究服务。Windows 正式版内置 Pi，通过 [RPC 适配器](packages/shared/src/agent/pi-runtime-adapter.ts)传递会话事件与工具调用。进入 Pi 报告综合阶段时，[扩展](packages/pi-extension/)关闭工具，使用已经保存的事实生成报告。

[8 种研究策略](packages/core/src/strategy.ts)包括全面、价值投资、成长、技术面、财报、事件驱动、风险复核和稳健收益。策略决定查什么，[13 项长桥技能](skills/index.json)描述分析方法，[能力接口](packages/core/src/capability.ts)规定工具可以返回什么。实际可取的资料取决于数据源和账户权限。

</details>

<details>
<summary><strong>展开看研究中断后的恢复机制</strong></summary>

[检查点](packages/shared/src/research/checkpoint.ts)保存任务 ID、计划、配置指纹、执行结果和已用预算。内容通过 SHA-256 校验，先写临时文件，再[原子替换](packages/shared/src/storage/atomic-replace.ts)。

重新启动后可继续、重新开始或放弃。继续时沿用原任务 ID 和已经保存的结果，并复核提供商、模型与配置。中断前已经发出但没来得及保存结果的读取可能重试，原尝试仍计入预算。主动取消的任务不会自动恢复。

[恢复协议](docs/research-recovery.md) · [进程级验证记录](docs/research-recovery-test-report.md) · [恢复测试](packages/shared/src/research/recovery.test.ts)

</details>

## 数据与权限

**研究档案保存在本机。** 行情查询、模型调用和追踪各有独立设置。使用第三方服务需要自己的凭据，可能产生费用。

### 在本机处理的资料

- **离线示例与财报。** 示例问答、PDF 解析、原文索引和可选重排均可在本机完成。删除导入副本后，历史报告将无法再打开对应原文。
- **持仓与凭据。** [持仓快照](apps/electron/src/main/holdings.ts)与[模型凭据](apps/electron/src/main/credentialStore.ts)使用系统支持的 `safeStorage` 加密。原始 CSV、PDF 和研究报告需单独管理文件权限和备份。
- **个人笔记。** 研究计划需另行授权才能在本机核对笔记。指定历史截止时刻后，研究任务不读取个人笔记。

### 哪些操作会访问外部服务

- **获取行情与公告。** [长桥](docs/longbridge-auth.zh-CN.md)或 [Tushare](packages/shared/src/providers/tushare/adapter.ts) 接收证券代码与查询参数。核对源时间，区分日线快照、上次行情和新报价。通过 Tushare 查找公告时，下载 PDF 前还需确认原件来源 `static.cninfo.com.cn`。
- **获取和测试模型。** 「获取模型」会向所填服务地址发送带凭据的目录请求。请先核对地址。「检测协议」和「测试已选」发送固定的简短提示，不附带研究资料。
- **财报决策模型。** 下载 MiniLM 会连接 Hugging Face，失败时尝试 HF Mirror。安装后可离线使用。选择云端决策模型时，每次检索开始前需要确认发送问题、检索词和所选文件中的原文片段。
- **调用外部模型。** 研究计划可以为财务分析、行情核对、公告与事件、报告分析分别选择本地规则或兼容模型。点「预览发送内容」，确认本次发送的问题全文、标的、时点和公开资料片段。**插入问题的附件文字也会发送。** 日常助手对话使用外部模型时，请同样在提问前移除敏感信息。
- **启用追踪与记忆服务。** [Langfuse](docs/langfuse-tracing.zh-CN.md) 默认关闭。[研究记忆服务](docs/mem0-research-memory.md)需单独配置。启用前检查服务地址、隐私级别和保存策略。

[研究角色](packages/shared/src/research/roles.ts)之间不共享草稿，也不会自动附上持仓或个人笔记。没有可核对的公开事实时会跳过模型调用，返回的证据编号须与本次资料对应。

桌面端开启上下文隔离与沙盒，关闭渲染进程的 Node.js 集成。页面通过[预加载桥](apps/electron/src/preload/index.ts)调用获准接口。可进一步检查[主进程配置](apps/electron/src/main/index.ts)、[研究权限](apps/electron/src/main/researchAccess.ts)和[外部内容的提示注入防护](docs/security-prompt-injection.md)。

## 评测与验证

### 方法组合与参数实验

**哪一步真正找回了证据？** [组合搜索](packages/shared/src/evolution/combinations.ts)先比较四种补查方式，再分别更换触发条件、检索工具和重排模型。在同一批开发题上，单独启用反证、同时启用收现扩展与反证，两种方案都判对了 8 道题。前者平均每题执行 **6.5 次操作**，后者为 **8 次**。这里统计工具、检索、重排、综合与最终核验的操作次数。[查看 144 次运行的对照结果](https://github.com/ydflow/Trail/pull/390)

**选好流程后，怎样分配检索预算？** 研迹用 [CMA-ES](packages/shared/src/evolution/cma.ts) 联合调整证据阈值、扩展词权重、首轮和反证预算。在[已归档的等预算实验 #391](https://github.com/ydflow/Trail/pull/391) 中，三个随机种子的最佳结果均与固定参数持平，最终保留原参数。

<details>
<summary><strong>查看四组调参结果与候选准入标准</strong></summary>

[参数实验](packages/shared/src/evolution/objective.ts)固定检索流程，使用种子 `17`、`61`、`103`。每组运行 3 个种子 × 3 代 × 4 个采样点 × 8 道题 × 2 次回放，共 576 次研究。下表统计所有采样点的平均补查召回率，标准差按三个种子的均值计算。

| 参数方案 | 平均召回率 | 标准差（百分点） |
| --- | ---: | ---: |
| 固定参数 | 100.00% | 0.00 |
| 随机搜索 | 67.59% | 13.70 |
| 对角协方差 | 98.15% | 3.21 |
| 完整协方差 | 93.52% | 6.99 |

[经验对照实验](packages/shared/src/evaluation/method-replay.ts)使用单独的[评分规则](packages/shared/src/evaluation/drill-score.ts)。开发集与独立回归集按公司、披露时间、事件、问题模板和近重复文本隔离。候选生成器只能读取开发集汇总反馈。

| 检查项 | 候选方法需达到的标准 |
| --- | --- |
| 找回必要证据 | 补查召回率较当前版提高至少 5 个百分点 |
| 保留正确结论 | 有直接证据的题全部判对，引用和判定正确率均不下降 |
| 控制误判 | 每项归因都有依据，误拦和漏查次数均不增加 |
| 运行稳定性 | 三组运行完整，每题的两次结果一致 |
| 成本与延迟 | 外部调用费用不增加，P95 耗时不超过当前版的 1.2 倍 |

[隔离发布演练](packages/shared/src/evolution/release.ts)将方法、模型、样本与评分器绑定到冻结版本。人工批准后只向有限数量的演练任务分配该版本。暂停或回退改变后续分配，已归档报告保留当时使用的版本。

</details>

### 复跑 RSI 实验

按[源码运行说明](#从源码运行)安装依赖后，在仓库根目录运行。以下命令使用合成披露材料和本地检索，无需行情账号或外部模型密钥。

```powershell
# 三代候选搜索，再做组件对照
bun scripts/bench/run-evolution.ts 20261217
bun scripts/bench/run-evolution.ts 20261217 --combinations

# 用独立样本验证审批、暂停、恢复和回退
bun scripts/bench/verify-rollout.ts
```

[候选搜索脚本](scripts/bench/run-evolution.ts)会打印本轮输出目录。不指定目录时，每次实验都使用新的临时目录。第一条命令应产生 112 次研究运行，第二条产生 144 次。各次实验独立编号，比较时请同时核对实验类型和方法配置。

<details>
<summary><strong>复现 8 道独立回归题的逐题结果</strong></summary>

在 PowerShell 中执行下面的命令，调用[三组回放逻辑](packages/shared/src/evaluation/method-replay.ts)。候选方法针对渠道问题补查结算条款，跳过纯数字和直营场景，并检查打款时点这一反例。

```powershell
@'
import { runMethodReplay } from "./packages/shared/src/evaluation/method-replay.ts"
const result = await runMethodReplay("regression", {
  trigger: "channel", target: "settlement", skip: "direct", counter: "timing"
}, 2)
console.table(result.metrics)
console.log(result.checks)
'@ | bun run -
```

依次检查 `correct` 是否为 4、5、7，`recalled` 是否为 0、1、3，以及 `keep` 是否为 `false`。延迟以本机实测为准。

[逐题校验测试](packages/shared/src/evaluation/method-replay.test.ts) · [调参脚本](scripts/bench/run-tuning.ts) · [审批与回退脚本](scripts/bench/verify-rollout.ts)

</details>

### 并发取数节省了多少等待时间

同一个研究执行器运行 3 个固定任务，每个任务做 10 对串行与并发对照。取数耗时中位数从 **4.540 秒** 降到 **1.344 秒**，减少 **70.4%**。60 次正式运行共完成 220 次能力调用，30 对结果的规范化数据哈希全部一致。

[![串行与最多四路并发的 30 对取数耗时。每条竖线连接同一任务同一轮的两个结果。](docs/assets/readme-v2/benchmark.svg)](docs/benchmarks/evidence/2026-10-19/pairs.csv)

*每条竖线连接同一轮的两次实测。数据来自 2026 年 10 月 19 日归档的长桥接口实验，计时仅含取数，未计入模型综合和界面渲染。两组使用相同版本的执行器，结果仅反映取数并发度的影响。*

[实验协议与离线复算](docs/benchmarks/evidence/2026-10-19/README.md) · [30 对原始耗时](docs/benchmarks/evidence/2026-10-19/pairs.csv) · [逐次执行记录](docs/benchmarks/evidence/2026-10-19/trials.jsonl)

### 2.0.0 正式版验证记录

| 验证项目 | 可查证的内容 |
| --- | --- |
| 源码与版本 | [正式版标签](https://github.com/ydflow/Trail/tree/v2.0.0-windows)与[合入主线的提交](https://github.com/ydflow/Trail/commit/26ce69ebe2b1bd90a6a6d18e99bd2be4089235e6)对应同一份代码树 |
| 自动化检查 | [主线 CI 复跑记录](https://github.com/ydflow/Trail/actions/runs/50357254765/attempts/2)中，Ubuntu 单元测试 2,486 项通过、7 项跳过、0 项失败 |
| Windows 桌面端 | [合并记录与实机截图](https://github.com/ydflow/Trail/pull/394)及[打包冒烟脚本](apps/electron/e2e/windows-package-smoke.mjs)可用于核对版本、启动、档案隔离和模型选项。外部模型服务需要用自己的凭据另行验证 |

<details>
<summary><strong>小范围试用时可以怎样验收？</strong></summary>

先用虚构样本和有权使用的公开文件，按内部数据政策逐项开放外部服务。以下是建议的试用步骤。

| 场景 | 操作与预期结果 |
| --- | --- |
| 首次使用 | 在没有模型密钥的空白档案中打开离线案例。核对两期金额、同比公式和 v2 与 v3 的差异。 |
| 历史研究 | 对同一份原件分别选择披露前、披露后的截止时刻。前一次不能引用该文件，后一次可核对原页。 |
| 资料外发 | 先用本地规则，再给一个角色选择外部模型。预览将要发送的内容，拒绝授权后确认可以返回修改计划。 |
| 任务连续性 | 在取数过程中刷新研究窗口。核对任务 ID、已完成项目和已用预算，确认没有创建第二个任务。 |
| 交付复核 | 导出一份报告，请另一位研究者按原始披露材料重算其中一个数字，记录不同口径和待核实项。 |

</details>

## 安装与校验

| Windows x64 | 适用场景与启动方式 |
| --- | --- |
| [下载 2.0.2 安装版](https://github.com/ydflow/Trail/releases/download/v2.0.2-windows/Trail-2.0.2-windows-x64-setup.exe) | 适合日常使用。安装后从开始菜单打开 **Trail 2** |
| [下载 2.0.2 便携版](https://github.com/ydflow/Trail/releases/download/v2.0.2-windows/Trail-2.0.2-windows-x64-portable.exe) | 免安装试用。双击下载的便携版程序 |

两个文件均未签名。请从[正式发布页](https://github.com/ydflow/Trail/releases/tag/v2.0.2-windows)下载，在下载目录打开 PowerShell，计算文件哈希，与 [SHA256SUMS.txt](https://github.com/ydflow/Trail/releases/download/v2.0.2-windows/SHA256SUMS.txt) 的同名条目比对。使用便携版时将文件名中的 `setup` 改为 `portable`。

```powershell
Get-FileHash -Algorithm SHA256 .\Trail-2.0.2-windows-x64-setup.exe
```

- **进入全屏助手**　新档案首次打开时，点右上角「离线演示」→「退出离线演示」。在研迹助手中点「放大」，输入 `/` 选择研究指令。
- **档案与升级**　安装版与便携版沿用 2.0.0 的 `%APPDATA%\Trail 2\profile-v2`。切换前先退出程序。2.0 正式版可与 Beta 和旧版并存，旧档案不会自动迁入。升级前先备份自己的档案。
- **模型与行情**　Windows 2.0.2 发布包内置 Pi，可在设置中接入自己的模型和 Tushare。长桥需要另行安装 CLI 并完成[授权](docs/longbridge-auth.zh-CN.md)。只体验离线案例可以跳过这些设置。
- **核对版本**　在「关于」中查看版本、通道和源码提交，与 [BUILDINFO.json](https://github.com/ydflow/Trail/releases/download/v2.0.2-windows/BUILDINFO.json) 对照。左下角「返回旧版」可切换到经典界面。

## 从源码运行

在 Windows x64 上准备 Git、Node.js 24 和 Bun 1.4.2。在 PowerShell 中运行以下命令。如果已有源码，请在仓库根目录从 `bun install` 开始。复现正式版时可在克隆命令中加上 `--branch v2.0.2-windows`。

```powershell
git clone https://github.com/ydflow/Trail.git
Set-Location Trail
bun install --frozen-lockfile
node apps/electron/node_modules/electron/install.js
$env:TRAIL_DESK_V2 = '1'
bun run build
.\start-trail.cmd
```

选择 **「宣传演示」** 可离线体验，选择 **「我的工作台」** 才能使用自己的资料与[模型服务](#接入自己的模型)。若工作台显示「本地模式」，先退出应用，再在同一个 PowerShell 窗口执行以下命令。

```powershell
$env:FINAGENT_AGENT_PROVIDER = 'pi-runtime'
.\start-trail.cmd --workspace
```

要保留此设置，可在 `%LOCALAPPDATA%\研迹2.0\trail.env` 中设置 `FINAGENT_AGENT_PROVIDER=pi-runtime`。当前终端的同名环境变量优先。API Key 在界面中填写，切勿写入仓库。[启动选项和排查步骤](docs/model-services.zh-CN.md#配置和故障排查)

### 验证改动

```powershell
# 离线核对示例、财报复算与性能证据
bun test --isolate sampleEvidence.test.ts
bun test --isolate recalculation.test.ts
bun test --isolate audit-research-fetch.test.ts

# 工作区类型、语言资源与全量单元测试
bun run typecheck
bun run i18n:check
bun run test:unit
```

<details>
<summary><strong>在本机打包 Windows 正式版</strong></summary>

使用干净的 `v2.0.2-windows` 工作区，在安装依赖后执行以下命令。输出目录为 `dist/windows-v2.0.2`。冒烟测试启动解包后的应用并使用独立测试档案。

```powershell
$env:TRAIL_DESK_V2 = '1'
bun run build
bun run --cwd apps/electron build:extension
node scripts/package-windows.cjs
node apps/electron/e2e/windows-package-smoke.mjs "dist/windows-v2.0.2/win-unpacked/Trail 2.exe"
```

[Windows 构建说明](docs/releases/v2.0.2-windows.md) · [打包脚本](scripts/package-windows.cjs) · [启动与档案配置](scripts/windows-entry.cjs)

</details>

### 仓库导航

| 想了解或修改的部分 | 代码入口 | 相关文档 |
| --- | --- | --- |
| 研究台、报告与图表 | [桌面界面](packages/ui/src/components/layout/desktop/) · [语言资源](packages/i18n/) | [界面规范](docs/UI-SYSTEM.zh-CN.md) · [国际化](docs/I18N.md) |
| 模型接入与切换 | [供应商设置](packages/ui/src/components/settings/ModelsTab.tsx) · [协议与目录](apps/electron/src/main/modelApi.ts) · [凭据存储](apps/electron/src/main/credentialStore.ts) | [接入指南](docs/model-services.zh-CN.md) · [四种协议的桌面测试](apps/electron/e2e/model-services.mjs) |
| 进程通信与会话 | [Electron](apps/electron/src/) · [内核](packages/shared/src/kernel/) | [中文架构说明](docs/architecture.zh-CN.md) · [API](docs/api-reference.md) |
| 数据接入与工具扩展 | [数据源](packages/shared/src/providers/) · [Pi 扩展](packages/pi-extension/) · [技能管理](packages/skill-hub/) | [长桥技能接入](docs/longbridge-skill-setup.zh-CN.md) · [能力覆盖矩阵](docs/provider-coverage-matrix.md) |
| 财报取证与研究执行 | [财报](packages/shared/src/filings/) · [检索](packages/shared/src/retrieval/) · [研究](packages/shared/src/research/) | [本机取证](docs/evidence/local-filing-decisions.md) · [任务恢复](docs/research-recovery.md) |
| RSI 与研究质量 | [方法评测](packages/shared/src/evaluation/) · [实验室](packages/shared/src/evolution/) | [RSI 研究讨论](https://github.com/ydflow/Trail/discussions/42) · [Agent 评测](docs/EVALUATION.md) · [基准集](docs/EVALUATION-BENCHMARK.md) |

## 参与项目

- **反馈与讨论**　[使用问答](https://github.com/ydflow/Trail/discussions/categories/q-a) · [产品建议](https://github.com/ydflow/Trail/discussions/44) · [问题追踪](https://github.com/ydflow/Trail/issues) · [路线图](https://github.com/ydflow/Trail/issues/8)
- **第一次贡献**　阅读[贡献指南](CONTRIBUTING.md)和[首个 PR 指南](docs/first-pr-guide.md)，从[可认领的入门任务](https://github.com/ydflow/Trail/issues?q=is%3Aissue+is%3Aopen+label%3A%22good+first+issue%22+no%3Aassignee+-linked%3Apr)中选择一项，确认无人跟进后评论 `/claim`。
- **提交复现材料**　请附应用版本、操作系统、数据来源类型、最小复现步骤和预期结果。使用虚构数据，移除账户、持仓、密钥和未授权的财报原件。

## 贡献者

**感谢每一位和我们一起打磨 Trail · 研迹的朋友。** 从提交代码、补充文档，到验证修复、复现问题和分享使用反馈，你们的参与让这个研究工作台更可靠，也更好用。

<p>
  <a href="https://github.com/ydflow/Trail/graphs/contributors">
    <picture>
      <source media="(max-width: 600px)" srcset="https://contrib.rocks/image?repo=ydflow/Trail&amp;columns=6" />
      <img src="https://contrib.rocks/image?repo=ydflow/Trail" alt="Trail · 研迹的 GitHub 贡献者头像墙" />
    </picture>
  </a>
</p>

---

研迹用于整理和核验研究资料。示例、模型输出与情景测算均不构成投资建议。使用前请回到原始披露文件与数据源核实。

<p align="center"><a href="#受控-rsi">回到 RSI 实验</a> · <a href="#离线体验">离线示例</a> · <a href="https://github.com/ydflow/Trail/releases/tag/v2.0.2-windows">下载 Trail 2</a></p>
