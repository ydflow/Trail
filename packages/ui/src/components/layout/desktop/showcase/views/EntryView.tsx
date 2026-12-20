import React from 'react';
import { ArrowUp, AtSign, BookOpenText, CalendarDays, ChartNoAxesColumn, ChartNoAxesCombined, ChevronDown, ChevronRight, CirclePlus, Files, GitFork, Globe2, History, ListRestart, Maximize, Mic, Telescope } from 'lucide-react';
import { Gem } from './Gem';

const mark = new URL('../../../../../assets/trail-logo.png', import.meta.url).href;

export function EntryView() {
  return <>
    <div className="col main entry">
      <div className="row top">
        <b>新研究</b>
        <span className="space" />
        <div className="row sym"><History className="ico" size={15} strokeWidth={1.7} />历史记录</div>
        <span className="sep" />
        <Maximize className="ico mt" size={16} strokeWidth={1.7} />
      </div>
      <div className="waver"><svg style={{ flexShrink: "0" }} width="1314" height="407" viewBox="0 0 1314 407" xmlns="http://www.w3.org/2000/svg">
          <defs><linearGradient id="silk">
              <stop stopColor="#fff" />
              <stop offset=".2" stopColor="#fff" />
              <stop offset=".4" stopColor="#fff" stopOpacity=".1" />
              <stop offset=".6" stopColor="white" stopOpacity=".07" />
              <stop offset=".84" stopColor="white" />
              <stop offset="1" stopColor="white" />
            </linearGradient></defs>
          <path stroke="url(#silk)" fill="none" strokeWidth="1.15" opacity="0.34" d="M-60 105 C185 -25 250 320 555 210 S885 242 1040 173 S1240 212 1390 104" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.36083333333333334" d="M-60 108.83333333333333 C185 -17.291666666666668 250 316.625 555 210.41666666666666 S885 235.16666666666666 1040 175.16666666666666 S1240 205.08333333333334 1390 108.83333333333333" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.3816666666666667" d="M-60 112.66666666666667 C185 -9.583333333333334 250 313.25 555 210.83333333333334 S885 228.33333333333334 1040 177.33333333333334 S1240 198.16666666666666 1390 113.66666666666667" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.4025" d="M-60 116.5 C185 -1.875 250 309.875 555 211.25 S885 221.5 1040 179.5 S1240 191.25 1390 118.5" />
          <path stroke="url(#silk)" fill="none" strokeWidth="1.15" opacity="0.42333333333333334" d="M-60 120.33333333333333 C185 5.833333333333332 250 306.5 555 211.66666666666666 S885 214.66666666666666 1040 181.66666666666666 S1240 184.33333333333334 1390 123.33333333333333" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.4441666666666667" d="M-60 124.16666666666667 C185 13.541666666666671 250 303.125 555 212.08333333333334 S885 207.83333333333331 1040 183.83333333333334 S1240 177.41666666666666 1390 128.16666666666666" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.465" d="M-60 128 C185 21.25 250 299.75 555 212.5 S885 201 1040 186 S1240 170.5 1390 133" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.48583333333333334" d="M-60 131.83333333333334 C185 28.958333333333336 250 296.375 555 212.91666666666666 S885 194.16666666666666 1040 188.16666666666666 S1240 163.58333333333331 1390 137.83333333333334" />
          <path stroke="url(#silk)" fill="none" strokeWidth="1.15" opacity="0.5066666666666667" d="M-60 135.66666666666666 C185 36.666666666666664 250 293 555 213.33333333333334 S885 187.33333333333334 1040 190.33333333333334 S1240 156.66666666666669 1390 142.66666666666666" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.5275000000000001" d="M-60 139.5 C185 44.375 250 289.625 555 213.75 S885 180.5 1040 192.5 S1240 149.75 1390 147.5" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.5483333333333333" d="M-60 143.33333333333334 C185 52.08333333333334 250 286.25 555 214.16666666666666 S885 173.66666666666666 1040 194.66666666666666 S1240 142.83333333333331 1390 152.33333333333334" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.5691666666666667" d="M-60 147.16666666666666 C185 59.79166666666666 250 282.875 555 214.58333333333334 S885 166.83333333333334 1040 196.83333333333334 S1240 135.91666666666669 1390 157.16666666666666" />
          <path stroke="url(#silk)" fill="none" strokeWidth="1.15" opacity="0.5900000000000001" d="M-60 151 C185 67.5 250 279.5 555 215 S885 160 1040 199 S1240 129 1390 162" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.6108333333333333" d="M-60 154.83333333333331 C185 75.20833333333333 250 276.125 555 215.41666666666666 S885 153.16666666666669 1040 201.16666666666666 S1240 122.08333333333334 1390 166.83333333333331" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.6316666666666667" d="M-60 158.66666666666669 C185 82.91666666666667 250 272.75 555 215.83333333333334 S885 146.33333333333331 1040 203.33333333333334 S1240 115.16666666666666 1390 171.66666666666669" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.6525000000000001" d="M-60 162.5 C185 90.625 250 269.375 555 216.25 S885 139.5 1040 205.5 S1240 108.25 1390 176.5" />
          <path stroke="url(#silk)" fill="none" strokeWidth="1.15" opacity="0.6733333333333333" d="M-60 166.33333333333331 C185 98.33333333333333 250 266 555 216.66666666666666 S885 132.66666666666669 1040 207.66666666666666 S1240 101.33333333333334 1390 181.33333333333331" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.6941666666666667" d="M-60 170.16666666666669 C185 106.04166666666669 250 262.625 555 217.08333333333334 S885 125.83333333333333 1040 209.83333333333334 S1240 94.41666666666666 1390 186.16666666666669" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.7150000000000001" d="M-60 174 C185 113.75 250 259.25 555 217.5 S885 119 1040 212 S1240 87.5 1390 191" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.7358333333333333" d="M-60 177.83333333333331 C185 121.45833333333331 250 255.875 555 217.91666666666666 S885 112.16666666666669 1040 214.16666666666666 S1240 80.58333333333334 1390 195.83333333333331" />
          <path stroke="url(#silk)" fill="none" strokeWidth="1.15" opacity="0.7566666666666667" d="M-60 181.66666666666669 C185 129.16666666666669 250 252.5 555 218.33333333333334 S885 105.33333333333331 1040 216.33333333333334 S1240 73.66666666666666 1390 200.66666666666669" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.7775000000000001" d="M-60 185.5 C185 136.875 250 249.125 555 218.75 S885 98.5 1040 218.5 S1240 66.75 1390 205.5" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.7983333333333333" d="M-60 189.33333333333331 C185 144.58333333333331 250 245.75 555 219.16666666666666 S885 91.66666666666669 1040 220.66666666666666 S1240 59.83333333333334 1390 210.33333333333331" />
          <path stroke="url(#silk)" fill="none" strokeWidth="0.72" opacity="0.8191666666666667" d="M-60 193.16666666666669 C185 152.29166666666669 250 242.375 555 219.58333333333334 S885 84.83333333333331 1040 222.83333333333334 S1240 52.91666666666666 1390 215.16666666666669" />
          <path stroke="url(#silk)" fill="none" strokeWidth="1.15" opacity="0.8400000000000001" d="M-60 197 C185 160 250 239 555 220 S885 78 1040 225 S1240 46 1390 220" />
        </svg></div>
      <div className="col centerEntry">
        <div className="entrymark"><img alt="研迹" src={mark} width={70} height={70} className="trailLogo" /><Gem size={27} /></div>
        <div className="title1">今天，想<span className="grtext">研究</span>什么？</div>
        <div className="inputbox">
          <div className="row qtitle">
            <span className="ticker"><AtSign className="ico" size={15} strokeWidth={1.7} />贵州茅台</span>
            <input className="tour-question" aria-label="研究问题" placeholder="输入研究问题" maxLength={160} />
          </div>
          <div className="row qtools">
            <CirclePlus className="ico mt" size={21} strokeWidth={1.7} />
            <span className="sep" />
            <span className="but lav">
              <Telescope className="ico" size={17} strokeWidth={1.7} />
              自动选择
              <ChevronDown className="ico" size={14} strokeWidth={1.7} />
            </span>
            <div className="row sym mt">
              <CalendarDays className="ico" size={15} strokeWidth={1.7} />
              {"截至今天 "}
              <ChevronDown className="ico" size={14} strokeWidth={1.7} />
            </div>
            <div className="row sym mt">
              <Files className="ico" size={15} strokeWidth={1.7} />
              {"公开资料 "}
              <ChevronDown className="ico" size={14} strokeWidth={1.7} />
            </div>
            <span className="space" />
            <Mic className="ico mt" size={20} strokeWidth={1.7} />
            <span className="send"><ArrowUp className="ico" size={20} strokeWidth={2} /></span>
          </div>
        </div>
        <div className="row shortcuts">
          <div className="row sym"><BookOpenText className="ico" size={15} strokeWidth={1.7} />解读财报</div>
          <span className="sep" />
          <div className="row sym"><ChartNoAxesColumn className="ico" size={15} strokeWidth={1.7} />对比公司</div>
          <span className="sep" />
          <div className="row sym"><ListRestart className="ico" size={15} strokeWidth={1.7} />复核判断</div>
        </div>
        <div className="row intentPreview">
          <GitFork className="ico violet" size={15} strokeWidth={1.7} />
          <span>建议争议深研</span>
          <span className="sep" />
          <span>分别核对财报、渠道与结算条款</span>
          <span className="space" />
          <span className="act">{"预览计划 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></span>
        </div>
        <div className="entryRecent">
          <div className="row panelhead">
            <b>继续研究</b>
            <span className="space" />
            <span className="act">{"全部档案 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></span>
          </div>
          <div className="row entryrow">
            <span className="docic"><ChartNoAxesCombined className="ico" size={18} strokeWidth={1.7} /></span>
            <b>贵州茅台</b>
            <span className="spl">/</span>
            <span className="qprev">半年报里的渠道回款发生了什么变化？</span>
            <span className="space" />
            <span className="pill honey">待复核</span>
            <span className="time">今天 09:15</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row entryrow">
            <span className="docic blue"><Globe2 className="ico" size={18} strokeWidth={1.7} /></span>
            <b>宁德时代</b>
            <span className="spl">/</span>
            <span className="qprev">海外业务毛利率为何增长？</span>
            <span className="space" />
            <span className="pill mint">已完成</span>
            <span className="time">昨天 16:37</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
        </div>
      </div>
      <div className="sample">示例数据   ·   由 AI 生成的内容请核对来源</div>
    </div>
  </>;
}
