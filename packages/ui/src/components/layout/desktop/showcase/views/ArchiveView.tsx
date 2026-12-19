import React from 'react';
import { ArrowRight, ArrowUp, ArrowUpRight, AtSign, Bell, ChevronDown, ChevronRight, Copy, FileDiff, FileText, FolderClosed, LayoutGrid, List, Mic, PanelRight, Plus, RotateCw, Search, SlidersHorizontal, SquarePen, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Gem } from './Gem';

export function ArchiveView() {
  return <>
    <div className="col main archiveview">
      <div className="row top widehead">
        <b>研究档案</b>
        <span className="mut">12 家公司</span>
        <span className="space" />
        <div className="row sym"><Search className="ico" size={15} strokeWidth={1.7} />搜索档案</div>
        <span className="sep" />
        <div className="row sym"><SlidersHorizontal className="ico" size={15} strokeWidth={1.7} />筛选</div>
        <span className="but"><Plus className="ico" size={16} strokeWidth={1.7} />新建分组</span>
      </div>
      <div className="arcsc">
        <div className="row archfilters">
          <span className="rounded active">全部</span>
          <span className="rounded">待复核  2 家</span>
          <span className="rounded">已跟踪</span>
          <span className="space" />
          <span className="mut">按更新时间</span>
          <ChevronDown className="ico" size={14} strokeWidth={1.7} />
        </div>
        <div className="memorychart">
          <div className="row archname">
            <span className="tinygem"><Gem size={22} /></span>
            <b>贵州茅台</b>
            <span className="small mt">600519.SH</span>
            <span className="pill honey">2 条待复核</span>
            <span className="space" />
            <span className="act">{"打开档案 "}<ArrowUpRight className="ico" size={15} strokeWidth={1.7} /></span>
          </div>
          <div className="archtopic">关于渠道回款，判断是怎么变化的？</div>
          <div className="chronicle">
            <div className="col versionBlock v0">
              <div className="row temporal"><span className="tag">v1</span><span>04.29 · 一季报</span></div>
              <div className="row stops"><span className="pathnode" /><span className="pathline" /></div>
              <b>期末合同负债下降</b>
              <span style={{ color: "var(--muted)", fontSize: "13.5px" }}>需对比渠道库存</span>
            </div>
            <div className="col versionBlock v1">
              <div className="row temporal"><span className="tag">v2</span><span>08.28 · 半年报</span></div>
              <div className="row stops"><span className="pathnode" /><span className="pathline" /></div>
              <b>判断终端需求走弱</b>
              <span style={{ color: "var(--muted)", fontSize: "13.5px" }}>只看了合同负债</span>
            </div>
            <div className="col versionBlock v2">
              <div className="row temporal"><span className="tag lav">v3</span><span>11.02 · 三季报后</span></div>
              <div className="row stops"><span className="pathnode" /><span className="pathline" /></div>
              <b>暂缓需求走弱的判断</b>
              <span style={{ color: "var(--muted)", fontSize: "13.5px" }}>销售收现同比增长 6%</span>
            </div>
          </div>
          <div className="row archops">
            <span className="but primary">{"对比 v2 与 v3 "}<ArrowRight className="ico" size={15} strokeWidth={1.7} /></span>
            <span className="but"><Bell className="ico" size={14} strokeWidth={1.7} />管理跟踪</span>
            <span className="space" />
            <div className="row sym mt"><FileText className="ico" size={15} strokeWidth={1.7} />12 份资料</div>
          </div>
        </div>
        <div className="archtable">
          <div className="row rtitle">
            <b>最近更新</b>
            <span className="space" />
            <List className="ico violet" size={18} strokeWidth={1.7} />
            <LayoutGrid className="ico mt" size={17} strokeWidth={1.7} />
          </div>
          <div className="row arow arhead">
            <span className="acomp">公司</span>
            <span className="atopic">最新研究</span>
            <span className="aver">版本</span>
            <span className="astat">状态</span>
            <span className="adate">更新日期</span>
            <span style={{ width: "15px" }} />
          </div>
          <div className="row arow">
            <span className="acomp"><FolderClosed className="ico mt" size={16} strokeWidth={1.7} />贵州茅台</span>
            <span className="atopic">合同负债与销售收现背离</span>
            <span className="aver"><span className="tag">v3</span></span>
            <span className="astat"><span className="pill honey">待复核</span></span>
            <span className="adate">11.02</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row arow">
            <span className="acomp"><FolderClosed className="ico mt" size={16} strokeWidth={1.7} />宁德时代</span>
            <span className="atopic">海外电池毛利率变化</span>
            <span className="aver"><span className="tag">v2</span></span>
            <span className="astat"><span className="pill mint">已更新</span></span>
            <span className="adate">11.01</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row arow">
            <span className="acomp"><FolderClosed className="ico mt" size={16} strokeWidth={1.7} />中芯国际</span>
            <span className="atopic">新增产能的消化进度</span>
            <span className="aver"><span className="tag">v1</span></span>
            <span className="astat"><span className="pill honey">待复核</span></span>
            <span className="adate">10.30</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row arow">
            <span className="acomp"><FolderClosed className="ico mt" size={16} strokeWidth={1.7} />腾讯控股</span>
            <span className="atopic">广告业务的增长来源</span>
            <span className="aver"><span className="tag">v4</span></span>
            <span className="astat"><span className="pill lav">研究中</span></span>
            <span className="adate">10.28</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row arow">
            <span className="acomp"><FolderClosed className="ico mt" size={16} strokeWidth={1.7} />恒瑞医药</span>
            <span className="atopic">许可收入与主营业务</span>
            <span className="aver"><span className="tag">v2</span></span>
            <span className="astat"><span className="pill mint">已更新</span></span>
            <span className="adate">10.24</span>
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
      <div className="col onchat">
        <div className="bubble">从一季报到三季报，哪件事改变了之前的判断？</div>
        <div className="row bot"><Gem size={23} /><b>研迹</b></div>
        <div className="response">
          <div className="para">上次只看了合同负债。半年报里，销售收现已增长 4%，两项指标的同比变化方向相反。<span className="cite">1</span><span className="cite">2</span></div>
          <div className="para">三季报里，两项增速的差距从 25 扩大到 38 个百分点。需要回查经销商的打款时间。</div>
        </div>
        <div className="highlink"><div className="row hlrow">
            <span className="docic"><FileDiff className="ico" size={18} strokeWidth={1.7} /></span>
            <div className="col"><b>渠道回款 · 版本对比</b><span className="small mt">v2 → v3　·　2 项判断有变化</span></div>
            <span className="space" />
            <ArrowUpRight className="ico" size={15} strokeWidth={1.7} />
          </div></div>
        <div className="row miniActions">
          <Copy className="ico" size={15} strokeWidth={1.7} />
          <ThumbsUp className="ico" size={15} strokeWidth={1.7} />
          <ThumbsDown className="ico" size={15} strokeWidth={1.7} />
          <RotateCw className="ico" size={15} strokeWidth={1.7} />
        </div>
        <span className="space" />
        <div className="row pick">只查看未解决的问题<span className="space" /><ArrowUpRight className="ico mt" size={15} strokeWidth={1.7} /></div>
        <div className="row pick">把三次研究整理成一份摘要<span className="space" /><ArrowUpRight className="ico mt" size={15} strokeWidth={1.7} /></div>
      </div>
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            贵州茅台 · 3 个版本
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">跨版本追问…</div>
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
