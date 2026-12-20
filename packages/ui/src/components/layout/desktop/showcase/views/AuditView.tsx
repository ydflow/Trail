import React from 'react';
import { ArchiveRestore, ArrowUp, AtSign, ChevronRight, CircleCheck, Download, FileSearch, FileText, GitCompare, ListFilter, Mic, Plus, ShieldCheck, Waypoints, X } from 'lucide-react';


export function AuditView() {
  return <>
    <div className="col main readmode auditmode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">研究任务</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>执行记录</b>
        </div>
        <span className="space" />
        <div className="row sym trjump"><Waypoints className="ico" size={15} strokeWidth={1.7} />取证路径</div>
        <span className="sep" />
        <div className="row sym pbjump"><GitCompare className="ico" size={15} strokeWidth={1.7} />补查对比</div>
        <span className="sep" />
        <div className="row sym"><Download className="ico" size={15} strokeWidth={1.7} />导出记录</div>
        <span className="sep" />
        <span className="but"><FileText className="ico" size={15} strokeWidth={1.7} />返回报告</span>
      </div>
      <div className="stage">
        <div className="row caption">
          <div className="h2">茅台的渠道回款</div>
          <span className="pill mint">已完成</span>
          <span className="space" />
          <span className="small mt">2026.11.02　10:20:18 – 10:24:00</span>
        </div>
        <div className="row meta">
          争议深研
          <span className="sep" />
          <div className="row sym"><ShieldCheck className="ico" size={15} strokeWidth={1.7} />只读权限</div>
          <span className="sep" />
          经验库 v2.3
          <span className="sep" />
          检查点 6 个
        </div>
        <div className="row meters">
          <div className="col mcell">
            <div className="row measure"><span>用时</span><span className="space" /><b>3:42</b><span className="small mt">/ 5:00</span></div>
            <div className="measuretrack"><div className="measurefill" style={{ width: "74%" }} /></div>
          </div>
          <div className="col mcell">
            <div className="row measure"><span>资料检索</span><span className="space" /><b>9</b><span className="small mt">/ 12 次</span></div>
            <div className="measuretrack"><div className="measurefill" style={{ width: "75%" }} /></div>
          </div>
          <div className="col mcell">
            <div className="row measure"><span>Token</span><span className="space" /><b>18,420</b><span className="small mt">/ 32,000</span></div>
            <div className="measuretrack"><div className="measurefill" style={{ width: "57.5625%" }} /></div>
          </div>
        </div>
        <div className="row tracehead"><b>执行时间线</b><span className="space" /><span className="small mt">3 个取证任务并行执行</span></div>
        <div className="gantt"><svg style={{ flexShrink: "0" }} width="837" height="254" viewBox="0 0 837 254" xmlns="http://www.w3.org/2000/svg">
            <text x="177" y="16" fill="#918b98" fontSize="12.2" textAnchor="middle" fontWeight="460">00:00</text>
            <line x1="177" x2="177" y1="29" y2="248" stroke="#e5e1ed" strokeDasharray="3 4" />
            <text x="324.6" y="16" fill="#918b98" fontSize="12.2" textAnchor="middle" fontWeight="460">01:00</text>
            <line x1="324.6" x2="324.6" y1="29" y2="248" stroke="#e5e1ed" strokeDasharray="3 4" />
            <text x="472.2" y="16" fill="#918b98" fontSize="12.2" textAnchor="middle" fontWeight="460">02:00</text>
            <line x1="472.2" x2="472.2" y1="29" y2="248" stroke="#e5e1ed" strokeDasharray="3 4" />
            <text x="619.8" y="16" fill="#918b98" fontSize="12.2" textAnchor="middle" fontWeight="460">03:00</text>
            <line x1="619.8" x2="619.8" y1="29" y2="248" stroke="#e5e1ed" strokeDasharray="3 4" />
            <text x="767.4" y="16" fill="#918b98" fontSize="12.2" textAnchor="middle" fontWeight="460">04:00</text>
            <line x1="767.4" x2="767.4" y1="29" y2="248" stroke="#e5e1ed" strokeDasharray="3 4" />
            <circle cx="7" cy="45" r="3.7" fill="#a587d8" />
            <text x="21" y="50" fill="#504a57" fontSize="13.5" textAnchor="start" fontWeight="490">问题分解</text>
            <text x="834" y="50" fill="#827d89" fontSize="13" textAnchor="end" fontWeight="460">12s</text>
            <rect x="177" y="38" rx="4" width="29.52" height="14" fill="#a587d8" opacity=".87" />
            <circle cx="7" cy="81" r="3.7" fill="#6d9be6" />
            <text x="21" y="86" fill="#504a57" fontSize="13.5" textAnchor="start" fontWeight="490">财务分析</text>
            <text x="834" y="86" fill="#827d89" fontSize="13" textAnchor="end" fontWeight="460">95s</text>
            <rect x="206.52" y="74" rx="4" width="233.7" height="14" fill="#6d9be6" opacity=".87" />
            <circle cx="7" cy="117" r="3.7" fill="#d8a064" />
            <text x="21" y="122" fill="#504a57" fontSize="13.5" textAnchor="start" fontWeight="490">公告检索</text>
            <text x="834" y="122" fill="#827d89" fontSize="13" textAnchor="end" fontWeight="460">114s</text>
            <rect x="206.52" y="110" rx="4" width="280.44" height="14" fill="#d8a064" opacity=".87" />
            <line x1="368.88" x2="368.88" y1="101" y2="132" stroke="#cd4c44" strokeWidth="1.1" />
            <rect x="363.88" y="112" width="10" height="10" fill="#d85a51" stroke="white" strokeWidth="1.4" transform="rotate(45 368.88 117)" />
            <text x="499.96000000000004" y="122" fill="#bc5040" fontSize="12.7" textAnchor="start" fontWeight="460">拦截 1 次，已重试</text>
            <circle cx="7" cy="153" r="3.7" fill="#55ac96" />
            <text x="21" y="158" fill="#504a57" fontSize="13.5" textAnchor="start" fontWeight="490">渠道研究</text>
            <text x="834" y="158" fill="#827d89" fontSize="13" textAnchor="end" fontWeight="460">123s</text>
            <rect x="206.52" y="146" rx="4" width="302.58" height="14" fill="#55ac96" opacity=".87" />
            <circle cx="7" cy="189" r="3.7" fill="#9364d6" />
            <text x="21" y="194" fill="#504a57" fontSize="13.5" textAnchor="start" fontWeight="490">反证与裁决</text>
            <text x="834" y="194" fill="#827d89" fontSize="13" textAnchor="end" fontWeight="460">58s</text>
            <rect x="509.1" y="182" rx="4" width="142.68" height="14" fill="#9364d6" opacity=".87" />
            <circle cx="7" cy="225" r="3.7" fill="#9977cf" />
            <text x="21" y="230" fill="#504a57" fontSize="13.5" textAnchor="start" fontWeight="490">核验与归档</text>
            <text x="834" y="230" fill="#827d89" fontSize="13" textAnchor="end" fontWeight="460">29s</text>
            <rect x="651.78" y="218" rx="4" width="71.34" height="14" fill="#9977cf" opacity=".87" />
          </svg></div>
        <div className="eventlog">
          <div className="row tracehead">
            <b>关键事件</b>
            <span className="space" />
            <div className="row sym mt"><ListFilter className="ico" size={15} strokeWidth={1.7} />筛选</div>
            <span className="sep" />
            <span className="act">{"完整日志 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></span>
          </div>
          <div className="row logitem">
            <span className="execTime">10:20:30</span>
            <span className="execTool">角色分工</span>
            <span>分配独立取证任务</span>
            <span className="space" />
            <span className="tag lav">已开始</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row logitem logsel">
            <span className="execTime">10:21:36</span>
            <span className="execTool">公告检索</span>
            <span>请求日期超出研究截止日</span>
            <span className="space" />
            <span className="tag blush">已拦截</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row logitem">
            <span className="execTime">10:21:37</span>
            <span className="execTool">公告检索</span>
            <span>按截止日重新检索</span>
            <span className="space" />
            <span className="tag mint">成功</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row logitem">
            <span className="execTime">10:22:33</span>
            <span className="execTool">来源核查</span>
            <span>合并 4 篇同源转载</span>
            <span className="space" />
            <span className="tag mint">完成</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row logitem">
            <span className="execTime">10:24:00</span>
            <span className="execTool">报告归档</span>
            <span>保存 v3 与引用记录</span>
            <span className="space" />
            <span className="tag mint">完成</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
        </div>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop">
        <ShieldCheck className="ico mt" size={18} strokeWidth={1.7} />
        <b>检查详情</b>
        <span className="space" />
        <X className="ico mt" size={17} strokeWidth={1.7} />
      </div>
      <div className="auditpane">
        <div className="row auditBadge"><span className="pill blush">已拦截</span><span className="small mt">10:21:36</span></div>
        <div className="whystop">请求超出研究截止日</div>
        <div className="stoptxt">检索范围包含研究日之后的公告。系统在调用前拦截了请求。</div>
        <div className="payload">
          <div className="row pn"><FileSearch className="ico mt" size={16} strokeWidth={1.7} /><b>检索公司公告</b></div>
          <div className="row tinfo"><span className="mt">标的</span><span className="space" /><span>600519.SH</span></div>
          <div className="row tinfo"><span className="mt">截止日</span><span className="space" /><span>2026.11.02</span></div>
          <div className="row tinfo">
            <span className="mt">请求至</span>
            <span className="space" />
            <span><span style={{ color: "#c75449" }}>2026.11.05</span></span>
          </div>
          <div className="row tinfo"><span className="mt">调用来源</span><span className="space" /><span>公告检索</span></div>
          <div className="row tinfo"><span className="mt">返回资料</span><span className="space" /><span>0 份</span></div>
        </div>
        <div className="retry">
          <div className="row pn"><CircleCheck className="ico ok" size={17} strokeWidth={1.7} /><b>已按限定日期重试</b></div>
          <div className="stoptxt">将截止日改为 11 月 2 日后，返回 3 份公告。被拦截的请求未写入研究依据。</div>
          <div className="row act">{"查看重试结果 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></div>
        </div>
        <div className="line" />
        <div className="row resumeLink">
          <ArchiveRestore className="ico mt" size={16} strokeWidth={1.7} />
          检查点与恢复记录
          <span className="space" />
          <ChevronRight className="ico" size={15} strokeWidth={1.7} />
        </div>
      </div>
      <span className="space" />
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            事件 02 · 日期检查
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">询问这次执行…</div>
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
