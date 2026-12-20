import React from 'react';
import { Bell, BookOpenText, ChartNoAxesCombined, ChartPie, FileText, FlaskConical, FolderClosed, History, ListChecks, LoaderCircle, PanelLeft, PanelsTopLeft, Plus, ScanSearch, Settings2, Waypoints } from 'lucide-react';
const mark = new URL('../../../../../assets/trail-logo.png', import.meta.url).href;

export function Rail() {
  return <>
    <div className="col rail">
      <div className="row brand">
        <img alt="研迹" src={mark} width={33} height={33} className="trailLogo" />
        <b>Trail</b>
        <span className="brandcn">研迹</span>
        <span className="prodversion">2.0</span>
        <span className="space" />
        <PanelLeft className="ico mt" size={17} strokeWidth={1.7} />
      </div>
      <div className="nav">
        <div className="row navitem active first">
          <Plus className="ico" size={20} strokeWidth={1.7} />
          新研究
          <span className="space" />
          <span className="shortcut">Ctrl N</span>
        </div>
        <div className="row navitem"><PanelsTopLeft className="ico" size={18} strokeWidth={1.7} />研究台<span className="space" /></div>
        <div className="row navitem"><ScanSearch className="ico" size={18} strokeWidth={1.7} />机会发现<span className="space" /></div>
        <div className="row navitem"><FolderClosed className="ico" size={18} strokeWidth={1.7} />研究档案<span className="space" /></div>
        <div className="row navitem">
          <ListChecks className="ico" size={18} strokeWidth={1.7} />
          研究任务
          <span className="space" />
          <span className="runicon"><LoaderCircle className="ico" size={14} strokeWidth={2.1} /></span>
        </div>
        <div className="row navitem"><Waypoints className="ico" size={18} strokeWidth={1.7} />判断图谱<span className="space" /></div>
        <div className="row navitem">
          <Bell className="ico" size={18} strokeWidth={1.7} />
          跟踪复核
          <span className="space" />
          <span className="count">3</span>
        </div>
        <div className="row navitem"><ChartPie className="ico" size={18} strokeWidth={1.7} />投资组合<span className="space" /></div>
        <div className="row navitem"><BookOpenText className="ico" size={18} strokeWidth={1.7} />经验库<span className="space" /></div>
        <div className="row navitem">
          <ChartNoAxesCombined className="ico" size={18} strokeWidth={1.7} />
          评测中心
          <span className="space" />
          <span className="labgo"><FlaskConical className="ico" size={15} strokeWidth={1.7} /></span>
        </div>
      </div>
      <div className="raillead"><div className="row">自选关注<span className="space" /><Plus className="ico" size={15} strokeWidth={1.7} /></div></div>
      <div className="quotes">
        <div className="row srow">
          <span className="sname">贵州茅台</span>
          <span className="space" />
          <svg style={{ flexShrink: "0" }} width="46" height="17" viewBox="0 0 46 17" xmlns="http://www.w3.org/2000/svg">
            <defs><linearGradient id="rail2" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#d65346" stopOpacity=".19" /><stop offset="1" stopColor="#d65346" stopOpacity="0" /></linearGradient></defs>
            <path d="M2.0,14.0 L3.6,13.3 L5.2,11.3 L6.8,12.0 L8.5,12.7 L10.1,14.0 L11.7,12.7 L13.3,11.3 L14.9,9.3 L16.5,10.7 L18.2,11.3 L19.8,10.7 L21.4,11.3 L23.0,10.7 L24.6,9.3 L26.2,10.7 L27.8,8.0 L29.5,6.0 L31.1,4.7 L32.7,3.3 L34.3,4.7 L35.9,4.0 L37.5,2.7 L39.2,4.0 L40.8,5.3 L42.4,3.3 L44.0,2.0" fill="none" stroke="#d65346" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.3" />
          </svg>
          <span className="pct" style={{ color: "#d65346" }}>+1.26%</span>
        </div>
        <div className="row srow">
          <span className="sname">宁德时代</span>
          <span className="space" />
          <svg style={{ flexShrink: "0" }} width="46" height="17" viewBox="0 0 46 17" xmlns="http://www.w3.org/2000/svg">
            <defs><linearGradient id="rail3" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#159277" stopOpacity=".19" /><stop offset="1" stopColor="#159277" stopOpacity="0" /></linearGradient></defs>
            <path d="M2.0,2.6 L3.6,3.2 L5.2,2.0 L6.8,4.4 L8.5,5.0 L10.1,3.2 L11.7,4.4 L13.3,5.0 L14.9,6.2 L16.5,5.6 L18.2,8.0 L19.8,6.8 L21.4,6.2 L23.0,6.2 L24.6,5.0 L26.2,5.6 L27.8,6.2 L29.5,8.0 L31.1,10.4 L32.7,11.0 L34.3,10.4 L35.9,12.2 L37.5,14.0 L39.2,12.8 L40.8,11.0 L42.4,11.6 L44.0,12.8" fill="none" stroke="#159277" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.3" />
          </svg>
          <span className="pct" style={{ color: "#159277" }}>−0.83%</span>
        </div>
        <div className="row srow">
          <span className="sname">恒瑞医药</span>
          <span className="space" />
          <svg style={{ flexShrink: "0" }} width="46" height="17" viewBox="0 0 46 17" xmlns="http://www.w3.org/2000/svg">
            <defs><linearGradient id="rail4" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#d65346" stopOpacity=".19" /><stop offset="1" stopColor="#d65346" stopOpacity="0" /></linearGradient></defs>
            <path d="M2.0,14.0 L3.6,12.2 L5.2,14.0 L6.8,14.0 L8.5,12.2 L10.1,11.2 L11.7,8.5 L13.3,9.4 L14.9,5.7 L16.5,7.5 L18.2,8.5 L19.8,12.2 L21.4,11.2 L23.0,10.3 L24.6,11.2 L26.2,9.4 L27.8,7.5 L29.5,5.7 L31.1,8.5 L32.7,9.4 L34.3,7.5 L35.9,8.5 L37.5,6.6 L39.2,4.8 L40.8,3.8 L42.4,5.7 L44.0,2.0" fill="none" stroke="#d65346" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.3" />
          </svg>
          <span className="pct" style={{ color: "#d65346" }}>+2.15%</span>
        </div>
        <div className="row srow">
          <span className="sname">中芯国际</span>
          <span className="space" />
          <svg style={{ flexShrink: "0" }} width="46" height="17" viewBox="0 0 46 17" xmlns="http://www.w3.org/2000/svg">
            <defs><linearGradient id="rail5" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#159277" stopOpacity=".19" /><stop offset="1" stopColor="#159277" stopOpacity="0" /></linearGradient></defs>
            <path d="M2.0,4.8 L3.6,3.8 L5.2,5.7 L6.8,7.5 L8.5,5.7 L10.1,6.6 L11.7,4.8 L13.3,3.8 L14.9,3.8 L16.5,2.0 L18.2,4.8 L19.8,6.6 L21.4,7.5 L23.0,8.5 L24.6,6.6 L26.2,9.4 L27.8,11.2 L29.5,12.2 L31.1,10.3 L32.7,11.2 L34.3,10.3 L35.9,12.2 L37.5,13.1 L39.2,14.0 L40.8,14.0 L42.4,12.2 L44.0,11.2" fill="none" stroke="#159277" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.3" />
          </svg>
          <span className="pct" style={{ color: "#159277" }}>−1.32%</span>
        </div>
        <div className="row srow">
          <span className="sname">腾讯控股</span>
          <span className="space" />
          <svg style={{ flexShrink: "0" }} width="46" height="17" viewBox="0 0 46 17" xmlns="http://www.w3.org/2000/svg">
            <defs><linearGradient id="rail6" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#d65346" stopOpacity=".19" /><stop offset="1" stopColor="#d65346" stopOpacity="0" /></linearGradient></defs>
            <path d="M2.0,14.0 L3.6,13.2 L5.2,10.8 L6.8,11.6 L8.5,10.0 L10.1,8.4 L11.7,9.2 L13.3,10.0 L14.9,11.6 L16.5,11.6 L18.2,10.8 L19.8,9.2 L21.4,8.4 L23.0,10.0 L24.6,9.2 L26.2,6.8 L27.8,6.0 L29.5,3.6 L31.1,5.2 L32.7,4.4 L34.3,2.8 L35.9,5.2 L37.5,6.0 L39.2,5.2 L40.8,2.8 L42.4,2.0 L44.0,2.8" fill="none" stroke="#d65346" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.3" />
          </svg>
          <span className="pct" style={{ color: "#d65346" }}>+0.62%</span>
        </div>
      </div>
      <div className="raillead recent-heading"><div className="row">最近研究<span className="space" /><History className="ico" size={14} strokeWidth={1.7} /></div></div>
      <div className="recentrail">
        <div className="row rec"><FileText className="ico mt" size={15} strokeWidth={1.7} />茅台的渠道回款</div>
        <div className="row rec"><FileText className="ico mt" size={15} strokeWidth={1.7} />海外电池毛利率变化</div>
        <div className="row rec"><FileText className="ico mt" size={15} strokeWidth={1.7} />芯片产能利用率追踪</div>
      </div>
      <span className="space" />
      <div className="row me">
        <span className="avatar">研</span>
        <b>离线演示</b>
        <span className="space" />
        <Settings2 className="ico mt" size={18} strokeWidth={1.7} />
      </div>
    </div>
  </>;
}
