import React from 'react';
import { ArrowRight, ArrowUp, ArrowUpRight, AtSign, Bell, ChevronDown, ChevronRight, Ellipsis, FileText, GitCompare, Maximize, Mic, Minus, MousePointer2, Plus, Scan, Search, Share, SlidersHorizontal, Store, TextQuote, Waypoints, X } from 'lucide-react';
import { Gem } from './Gem';

export function GraphView() {
  return <>
    <div className="col main graphmode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">判断图谱</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>茅台的渠道回款</b>
        </div>
        <span className="but version">{"v3 "}<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
        <span className="space" />
        <div className="row sym"><FileText className="ico" size={15} strokeWidth={1.7} />查看报告</div>
        <span className="sep" />
        <div className="row sym trjump"><Waypoints className="ico" size={15} strokeWidth={1.7} />取证路径</div>
        <span className="sep" />
        <div className="row sym pbjump"><GitCompare className="ico" size={15} strokeWidth={1.7} />补查对比</div>
        <span className="sep" />
        <div className="row sym"><SlidersHorizontal className="ico" size={15} strokeWidth={1.7} />筛选</div>
        <span className="sep" />
        <Share className="ico mt" size={17} strokeWidth={1.7} />
        <Ellipsis className="ico" size={18} strokeWidth={1.7} />
      </div>
      <div className="graphDesk">
        <div className="row gtop">
          <Gem size={31} />
          <div className="h2">三季报改变了哪些判断？</div>
          <span className="space" />
          <div className="row gmod"><span className="gmOn">影响路径</span><span>全部关系</span></div>
        </div>
        <div className="row gmeta">
          贵州茅台  600519.SH
          <span className="sep" />
          <span className="cutoff">2026.11.02</span>
          <span className="sep" />
          新增 1 份财报
          <span className="sep" />
          <b>2 条判断待复核</b>
          <span className="space" />
          <div className="row sym mt"><Scan className="ico" size={15} strokeWidth={1.7} />适应画布</div>
        </div>
        <div className="row gcaption">
          <div className="row gcol gcol0"><span className="gnum">01</span>财报中的新证据</div>
          <div className="row gcol gcol1"><span className="gnum">02</span>受影响的判断</div>
          <div className="row gcol gcol2"><span className="gnum">03</span>下一步研究</div>
        </div>
        <div className="gbody">
          <div className="gpaths"><svg style={{ flexShrink: "0" }} width="1210" height="460" viewBox="0 0 1210 460" xmlns="http://www.w3.org/2000/svg">
              <path d="M316 128 C393 128 401 126 475 126" stroke="#ad87df" strokeWidth="7" opacity="0.055" fill="none" />
              <path d="M316 128 C393 128 401 126 475 126" stroke="#ad87df" strokeWidth="1.65" opacity="0.73" fill="none" />
              <circle cx="316" cy="128" r="4.4" fill="white" stroke="#ad87df" strokeWidth="1.65" />
              <circle cx="475" cy="126" r="4.4" fill="white" stroke="#ad87df" strokeWidth="1.65" />
              <path d="M316 349 C393 349 401 142 475 142" stroke="#8055d5" strokeWidth="12" opacity="0.08" fill="none" />
              <path d="M316 349 C393 349 401 142 475 142" stroke="#8055d5" strokeWidth="2.3" opacity="1" fill="none" />
              <circle cx="316" cy="349" r="4.4" fill="white" stroke="#8055d5" strokeWidth="1.65" />
              <circle cx="475" cy="142" r="4.4" fill="white" stroke="#8055d5" strokeWidth="1.65" />
              <path d="M316 145 C393 145 401 331 475 331" stroke="#c2afd8" strokeWidth="7" opacity="0.055" fill="none" />
              <path d="M316 145 C393 145 401 331 475 331" stroke="#c2afd8" strokeWidth="1.65" opacity="0.73" fill="none" />
              <circle cx="316" cy="145" r="4.4" fill="white" stroke="#c2afd8" strokeWidth="1.65" />
              <circle cx="475" cy="331" r="4.4" fill="white" stroke="#c2afd8" strokeWidth="1.65" />
              <path d="M316 366 C393 366 401 347 475 347" stroke="#8960d3" strokeWidth="12" opacity="0.08" fill="none" />
              <path d="M316 366 C393 366 401 347 475 347" stroke="#8960d3" strokeWidth="2.3" opacity="1" fill="none" />
              <circle cx="316" cy="366" r="4.4" fill="white" stroke="#8960d3" strokeWidth="1.65" />
              <circle cx="475" cy="347" r="4.4" fill="white" stroke="#8960d3" strokeWidth="1.65" />
              <path d="M787 134 C864 134 868 134 942 134" stroke="#a27bda" strokeWidth="7" opacity="0.055" fill="none" />
              <path d="M787 134 C864 134 868 134 942 134" stroke="#a27bda" strokeWidth="1.65" opacity="0.73" fill="none" />
              <circle cx="787" cy="134" r="4.4" fill="white" stroke="#a27bda" strokeWidth="1.65" />
              <circle cx="942" cy="134" r="4.4" fill="white" stroke="#a27bda" strokeWidth="1.65" />
              <path d="M787 339 C864 339 868 339 942 339" stroke="#dda465" strokeWidth="7" opacity="0.055" fill="none" />
              <path d="M787 339 C864 339 868 339 942 339" stroke="#dda465" strokeWidth="1.65" opacity="0.73" fill="none" strokeDasharray="5 4" />
              <circle cx="787" cy="339" r="4.4" fill="white" stroke="#dda465" strokeWidth="1.65" />
              <circle cx="942" cy="339" r="4.4" fill="white" stroke="#dda465" strokeWidth="1.65" />
            </svg></div>
          <div className="gcard ge1">
            <div className="row gesrc">
              <span className="cite">1</span>
              <span>资产负债表 · p.12</span>
              <span className="space" />
              <span className="gico"><ArrowUpRight className="ico mt" size={16} strokeWidth={1.7} /></span>
            </div>
            <div className="row gefact"><b>期末合同负债</b><span className="space" /><span className="small mt">同比</span></div>
            <div className="row geprice">
              <span className="geval" style={{ color: "#8a56ce" }}>−32%</span>
              <span className="space" />
              <svg style={{ flexShrink: "0" }} width="94" height="36" viewBox="0 0 94 36" xmlns="http://www.w3.org/2000/svg">
                <defs><linearGradient id="a2" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#8a56ce" stopOpacity=".19" /><stop offset="1" stopColor="#8a56ce" stopOpacity="0" /></linearGradient></defs>
                <path fill="url(#a2)" d="M2.0,2.0 L20.0,7.3 L38.0,4.1 L56.0,17.0 L74.0,21.2 L92.0,33.0L92 36L2 36Z" />
                <path d="M2.0,2.0 L20.0,7.3 L38.0,4.1 L56.0,17.0 L74.0,21.2 L92.0,33.0" fill="none" stroke="#8a56ce" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.15" />
              </svg>
            </div>
            <div className="row gefoot"><span>230 亿元 → 156.40 亿元</span><span className="space" /><span className="small mt">A 级 · 已核验</span></div>
          </div>
          <div className="gcard ge2 gselect">
            <div className="row gesrc">
              <span className="cite sel">2</span>
              <span>现金流量表 · p.16</span>
              <span className="space" />
              <span className="gico"><ArrowUpRight className="ico mt" size={16} strokeWidth={1.7} /></span>
            </div>
            <div className="row gefact"><b>前三季度销售收现</b><span className="space" /><span className="small mt">同比</span></div>
            <div className="row geprice">
              <span className="geval" style={{ color: "#d88944" }}>+6%</span>
              <span className="space" />
              <svg style={{ flexShrink: "0" }} width="94" height="36" viewBox="0 0 94 36" xmlns="http://www.w3.org/2000/svg">
                <defs><linearGradient id="a3" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#d88944" stopOpacity=".19" /><stop offset="1" stopColor="#d88944" stopOpacity="0" /></linearGradient></defs>
                <path fill="url(#a3)" d="M2.0,20.6 L20.0,14.4 L38.0,33.0 L56.0,8.2 L74.0,14.4 L92.0,2.0L92 36L2 36Z" />
                <path d="M2.0,20.6 L20.0,14.4 L38.0,33.0 L56.0,8.2 L74.0,14.4 L92.0,2.0" fill="none" stroke="#d88944" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.15" />
              </svg>
            </div>
            <div className="row gefoot"><span>1 至 9 月累计</span><span className="space" /><span className="small mt">A 级 · 已核验</span></div>
          </div>
          <div className="gcard gdecision gfirst">
            <div className="row gdech">
              <TextQuote className="ico violet" size={18} strokeWidth={1.7} />
              <b>终端需求</b>
              <span className="space" />
              <span className="pill lav">建议修订</span>
            </div>
            <div className="gdtext"><span className="gfullstrike">终端需求持续走弱。</span><br />两项指标背离，暂缓判断。</div>
            <div className="row gdnext">对比新旧判断<span className="space" /><ChevronRight className="ico" size={15} strokeWidth={1.7} /></div>
          </div>
          <div className="gcard gdecision gsecond">
            <div className="row gdech">
              <Store className="ico violet" size={18} strokeWidth={1.7} />
              <b>经销商结算政策</b>
              <span className="space" />
              <span className="pill honey">待补证</span>
            </div>
            <div className="gdtext">打款时点变化也能解释这一现象，尚未查到条款变更。</div>
            <div className="row gdnext">查看补查对比<span className="space" /><ChevronRight className="ico" size={15} strokeWidth={1.7} /></div>
          </div>
          <div className="gcard gact gfirst">
            <div className="row gnexth"><span className="docic blue"><Search className="ico" size={18} strokeWidth={1.7} /></span><b>补查终端销量</b></div>
            <div className="gdtext">查找分地区的销量和库存，核对经销商的实际出货。</div>
            <div className="row gverb">
              <span className="but lav">补充研究<ArrowRight className="ico" size={14} strokeWidth={1.7} /></span>
              <span className="space" />
            </div>
          </div>
          <div className="gcard gact gsecond">
            <div className="row gnexth"><span className="docic amber"><Bell className="ico" size={18} strokeWidth={1.7} /></span><b>跟踪付款政策</b></div>
            <div className="gdtext">等公司披露经销商条款时，只重查相关判断。</div>
            <div className="row gverb">
              <span className="but">设置跟踪<ArrowRight className="ico" size={14} strokeWidth={1.7} /></span>
              <span className="space" />
            </div>
          </div>
          <span className="gedgeLabel gemissing">缺销量数据</span>
          <span className="gedgeLabel genotice">待公司披露</span>
          <div className="row gother"><Plus className="ico" size={15} strokeWidth={1.7} />展开其余 6 条未受影响的判断</div>
        </div>
        <div className="gdock"><div className="row gdockinside">
            <Gem size={24} />
            <span className="gctx">
              <AtSign className="ico" size={14} strokeWidth={1.7} />
              {"销售收现 "}
              <X className="ico" size={16} strokeWidth={1.7} />
            </span>
            <span className="gtell">为什么这条证据改变了对需求的判断？</span>
            <span className="space" />
            <Mic className="ico mt" size={18} strokeWidth={1.7} />
            <span className="send"><ArrowUp className="ico" size={20} strokeWidth={2} /></span>
          </div></div>
        <div className="row gdeskbottom">
          <div className="row sym mt"><MousePointer2 className="ico" size={15} strokeWidth={1.7} />选择节点追问</div>
          <span className="space" />
          <span>示例数据 · 仅作研究演示</span>
          <span className="space" />
          <Minus className="ico" size={16} strokeWidth={1.7} />
          100%
          <Plus className="ico" size={16} strokeWidth={1.7} />
          <span className="sep" />
          <Maximize className="ico" size={15} strokeWidth={1.7} />
        </div>
      </div>
    </div>
  </>;
}
