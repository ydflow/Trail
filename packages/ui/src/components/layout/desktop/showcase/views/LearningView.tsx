import React from 'react';
import { ArrowDown, ArrowRight, ArrowUp, ArrowUpRight, AtSign, BookOpenCheck, CalendarClock, ChevronRight, CircleOff, Coins, Copy, CopyCheck, GitPullRequest, Globe2, History, ListChecks, ListFilter, LockKeyhole, Mic, PanelRight, PencilLine, Plus, RotateCw, Scale, ScanSearch, Search, ShieldCheck, SquarePen, TextQuote, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Gem } from './Gem';

export const original = [
  '合同负债下降时，先核对打款方式',
  '消费品公司合同负债下降，研究问题涉及终端需求。',
  '对照同期销售收现，再查找经销商付款政策和回款时点的变化。',
  '只查数值或已有充分的终端销量证据时，跳过补查。',
  '把需求变化列为待核实，并说明还需要哪些材料。',
];

export function LearningView() {
  return <>
    <div className="col main library">
      <div className="row top widehead">
        <b>经验库</b>
        <span className="sep" />
        <span className="mut">当前版本 v2.3</span>
        <span className="space" />
        <div className="row sym"><History className="ico" size={15} strokeWidth={1.7} />历史版本</div>
        <span className="but"><Plus className="ico" size={17} strokeWidth={1.7} />新建经验</span>
      </div>
      <div className="libin">
        <div className="row tabs">
          <span className="tab tabon">研究方法</span>
          <span className="tab">路由规则</span>
          <span className="tab">检索策略</span>
          <span className="space" />
          <div className="row sym mt"><LockKeyhole className="ico" size={15} strokeWidth={1.7} />个人笔记</div>
        </div>
        <div className="methodCard">
          <div className="row methodtitle">
            <Gem size={23} />
            <b>{original[0]}</b>
            <span className="pill honey">待评测</span>
            <span className="space" />
            <PencilLine className="ico mt" size={16} strokeWidth={1.7} />
          </div>
          <div className="row metasm">
            来自
            <span className="act">{"茅台的渠道回款 "}<ArrowUpRight className="ico" size={15} strokeWidth={1.7} /></span>
            <span className="sep" />
            <span>来自补查对比</span>
            <span className="sep" />
            今天 10:26
          </div>
          <div className="rulelines">
            <div className="row rule">
              <ScanSearch className="ico violet" size={17} strokeWidth={1.7} />
              <b>何时使用</b>
              <div className="ruletxt">{original[1]}</div>
            </div>
            <div className="row rule">
              <ListChecks className="ico violet" size={17} strokeWidth={1.7} />
              <b>需要补查</b>
              <div className="ruletxt">{original[2]}</div>
            </div>
            <div className="row rule">
              <CircleOff className="ico violet" size={17} strokeWidth={1.7} />
              <b>何时跳过</b>
              <div className="ruletxt">{original[3]}</div>
            </div>
            <div className="row rule">
              <ShieldCheck className="ico violet" size={17} strokeWidth={1.7} />
              <b>证据不足时</b>
              <div className="ruletxt">{original[4]}</div>
            </div>
          </div>
          <div className="row qlaunch">
            <div className="row sym mt"><Globe2 className="ico" size={15} strokeWidth={1.7} />适用于同类公司</div>
            <span className="space" />
            <span className="but">暂存草稿</span>
            <span className="but primary">{"进入自进化实验室 "}<ArrowRight className="ico" size={15} strokeWidth={1.7} /></span>
          </div>
        </div>
        <div className="ruleslist">
          <div className="row rtitle">
            <b>已发布</b>
            <span className="mut">8 条</span>
            <span className="space" />
            <div className="row sym mt"><ListFilter className="ico" size={15} strokeWidth={1.7} />筛选</div>
            <Search className="ico mt" size={16} strokeWidth={1.7} />
          </div>
          <div className="row cardlisted">
            <span className="docic"><CopyCheck className="ico" size={18} strokeWidth={1.7} /></span>
            <b>合并同源转载</b>
            <span className="space" />
            <span className="applies">来源判断</span>
            <span className="tag">v2.3</span>
            <span className="hitlog">命中 18 次</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row cardlisted">
            <span className="docic blue"><CalendarClock className="ico" size={18} strokeWidth={1.7} /></span>
            <b>按实际披露日核对可用资料</b>
            <span className="space" />
            <span className="applies">时间核验</span>
            <span className="tag">v2.2</span>
            <span className="hitlog">命中 32 次</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row cardlisted">
            <span className="docic amber"><Scale className="ico" size={18} strokeWidth={1.7} /></span>
            <b>剔除非经常性损益后再比较利润</b>
            <span className="space" />
            <span className="applies">财报分析</span>
            <span className="tag">v2.1</span>
            <span className="hitlog">命中 9 次</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row cardlisted">
            <span className="docic sage"><Coins className="ico" size={18} strokeWidth={1.7} /></span>
            <b>换算币种后再对比营收</b>
            <span className="space" />
            <span className="applies">跨市场</span>
            <span className="tag">v2.0</span>
            <span className="hitlog">命中 13 次</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
        </div>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop">
        <Gem size={23} />
        <b>研迹助手</b>
        <span className="space" />
        <SquarePen className="ico mt" size={17} strokeWidth={1.7} />
        <PanelRight className="ico mt" size={17} strokeWidth={1.7} />
      </div>
      <div className="col onchat learnchat">
        <div className="row who"><GitPullRequest className="ico" size={15} strokeWidth={1.7} />从本次纠错提炼</div>
        <div className="bubble">以后研究别的公司，也会用这条经验吗？</div>
        <div className="row bot"><Gem size={23} /><b>研迹</b></div>
        <div className="response">
          <div className="para">先在实验室比较不同的补查方式。选定一版后，用没见过的公司和报告验证，再交给你审核。</div>
          <div className="para">获批后只复用核查方法，原公司的数据、判断和私人笔记都不会带过去。</div>
        </div>
        <div className="legalexample">
          <div className="row legaltitle"><TextQuote className="ico mt" size={15} strokeWidth={1.7} /><b>原始判断</b></div>
          <div className="egword">茅台合同负债下降 32%，说明终端需求走弱。</div>
          <div className="row egarr"><ArrowDown className="ico violet" size={16} strokeWidth={1.7} /></div>
          <div className="row legaltitle violet"><BookOpenCheck className="ico violet" size={15} strokeWidth={1.7} /><b>提炼后的方法</b></div>
          <div className="egword">推断需求前，先排除打款时点变化。</div>
        </div>
        <div className="row miniActions">
          <Copy className="ico" size={15} strokeWidth={1.7} />
          <ThumbsUp className="ico" size={15} strokeWidth={1.7} />
          <ThumbsDown className="ico" size={15} strokeWidth={1.7} />
          <RotateCw className="ico" size={15} strokeWidth={1.7} />
        </div>
        <span className="space" />
        <div className="row pick">哪些情况不该使用这条经验？<span className="space" /><ArrowUpRight className="ico mt" size={15} strokeWidth={1.7} /></div>
      </div>
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            候选经验 · 回款核查
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">调整经验的适用范围…</div>
          <div className="row asktools">
            <Plus className="ico" size={17} strokeWidth={1.7} />
            <span className="sep" />
            <span className="modes"><span className="on">自动</span>快查　深研</span>
            <span className="space" />
            <Mic className="ico mt" size={17} strokeWidth={1.7} />
            <span className="send graysend"><ArrowUp className="ico" size={20} strokeWidth={2} /></span>
          </div>
        </div>
        <div className="hint">内容由 AI 生成，请核对来源 · 示例数据</div>
      </div>
    </div>
  </>;
}
