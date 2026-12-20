import React from 'react';
import { Activity, ArrowDownWideNarrow, Blocks, BookOpenText, ChevronDown, ChevronRight, ClipboardCheck, Cpu, Database, GitBranch, Grid2X2, Info, LockKeyhole, Plus, ScanSearch, SlidersHorizontal } from 'lucide-react';
import { Gem } from './Gem';

export function CombosView() {
  return <>
    <div className="col main labview">
      <div className="row top flat labtop">
        <div className="row crumb">
          <span className="sub">评测中心</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>自进化实验室</b>
        </div>
        <span className="pill honey">示例数据</span>
        <span className="space" />
        <div className="row sym mt"><Database className="ico" size={15} strokeWidth={1.7} />开发集 · 80 题</div>
        <span className="sep" />
        <div className="row sym mt"><LockKeyhole className="ico" size={15} strokeWidth={1.7} />留出集已锁定</div>
        <span className="but primary">
          <ClipboardCheck className="ico" size={15} strokeWidth={1.7} />
          {"对照评测 "}
          <ChevronRight className="ico" size={15} strokeWidth={1.7} />
        </span>
      </div>
      <div className="row tabs labtabs">
        <span className="tab"><Activity className="ico" size={16} strokeWidth={1.7} />实验总览</span>
        <span className="tab tabon"><Blocks className="ico" size={16} strokeWidth={1.7} />组合搜索</span>
        <span className="tab"><Grid2X2 className="ico" size={16} strokeWidth={1.7} />协方差适应</span>
        <span className="space" />
        <span className="small mt">消费品 · 回款核查</span>
        <span className="sep" />
        <span className="but version">{"候选 v2.4 "}<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
      </div>
      <div className="labarea">
        <div className="row labtitle">
          <div className="col"><div className="h2">哪些组件值得一起用？</div><div className="labdesc">离散组合搜索　 /　固定模型与资料快照，比较不同的检索、补查和反证流程。</div></div>
          <span className="space" />
          <div className="row sym mt"><SlidersHorizontal className="ico" size={15} strokeWidth={1.7} />实验条件</div>
          <span className="sep" />
          <span className="but">
            <Grid2X2 className="ico" size={16} strokeWidth={1.7} />
            {"查看连续调参 "}
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </span>
        </div>
        <div className="labcard chainBox">
          <div className="row labhead">
            <b>C07</b>
            <span className="tag mint">入围</span>
            <span className="space" />
            <span className="small mt">第 7 代 · 复测通过</span>
          </div>
          <div className="row cchain">
            <div className="row cnode">
              <span className="docic blue"><BookOpenText className="ico" size={18} strokeWidth={1.7} /></span>
              <div className="col"><span className="small mt">研究技能</span><b>财报核查</b></div>
            </div>
            <Plus className="ico dim" size={15} strokeWidth={1.7} />
            <div className="row cnode">
              <span className="docic"><ScanSearch className="ico" size={18} strokeWidth={1.7} /></span>
              <div className="col"><span className="small mt">文档工具</span><b>SAG2 多跳</b></div>
            </div>
            <Plus className="ico dim" size={15} strokeWidth={1.7} />
            <div className="row cnode">
              <span className="docic sage"><GitBranch className="ico" size={18} strokeWidth={1.7} /></span>
              <div className="col"><span className="small mt">工作流程</span><b>对照补查 + 反证</b></div>
            </div>
            <Plus className="ico dim" size={15} strokeWidth={1.7} />
            <div className="row cnode">
              <span className="docic amber"><Cpu className="ico" size={18} strokeWidth={1.7} /></span>
              <div className="col"><span className="small mt">研究模型</span><b>推理模型 C</b></div>
            </div>
          </div>
        </div>
        <div className="row labpanels">
          <div className="labcard combotable">
            <div className="row labhead">
              <b>代表组合</b>
              <span className="space" />
              <span className="small mt">5 个候选 + 1 个基线</span>
              <span className="sep" />
              <div className="row sym mt"><ArrowDownWideNarrow className="ico" size={15} strokeWidth={1.7} />按选择顺序</div>
            </div>
            <div className="row crow blockhead">
              <span className="cbv cbv0">组合</span>
              <span className="cbv cbv1">检索</span>
              <span className="cbv cbv2">流程</span>
              <span className="cbv cbv3">补查命中</span>
              <span className="cbv cbv4">正确保留</span>
              <span className="cbv cbv5">平均 Token</span>
              <span className="cbv cbv6">状态</span>
            </div>
            <div className="row crow block0">
              <span className="cbv cbv0">C07</span>
              <span className="cbv cbv1">SAG2</span>
              <span className="cbv cbv2">对照 + 反证</span>
              <span className="cbv cbv3">37 / 40</span>
              <span className="cbv cbv4">38 / 40</span>
              <span className="cbv cbv5">7,600</span>
              <span className="cbv cbv6"><span className="tag lav">入围</span></span>
            </div>
            <div className="row crow block1">
              <span className="cbv cbv0">C12</span>
              <span className="cbv cbv1">SAG2</span>
              <span className="cbv cbv2">全量并行</span>
              <span className="cbv cbv3">38 / 40</span>
              <span className="cbv cbv4">38 / 40</span>
              <span className="cbv cbv5">8,410</span>
              <span className="cbv cbv6"><span className="tag honey">超预算</span></span>
            </div>
            <div className="row crow block2">
              <span className="cbv cbv0">C14</span>
              <span className="cbv cbv1">SAG2</span>
              <span className="cbv cbv2">仅反证</span>
              <span className="cbv cbv3">35 / 40</span>
              <span className="cbv cbv4">38 / 40</span>
              <span className="cbv cbv5">7,460</span>
              <span className="cbv cbv6"><span className="tag">备选</span></span>
            </div>
            <div className="row crow block3">
              <span className="cbv cbv0">C05</span>
              <span className="cbv cbv1">SAG2</span>
              <span className="cbv cbv2">仅补查</span>
              <span className="cbv cbv3">34 / 40</span>
              <span className="cbv cbv4">37 / 40</span>
              <span className="cbv cbv5">7,250</span>
              <span className="cbv cbv6"><span className="tag">备选</span></span>
            </div>
            <div className="row crow block4">
              <span className="cbv cbv0">C02</span>
              <span className="cbv cbv1">BM25</span>
              <span className="cbv cbv2">对照 + 反证</span>
              <span className="cbv cbv3">32 / 40</span>
              <span className="cbv cbv4">38 / 40</span>
              <span className="cbv cbv5">6,890</span>
              <span className="cbv cbv6"><span className="tag">备选</span></span>
            </div>
            <div className="row crow block5">
              <span className="cbv cbv0">v2.3</span>
              <span className="cbv cbv1">SAG2</span>
              <span className="cbv cbv2">固定流程</span>
              <span className="cbv cbv3">29 / 40</span>
              <span className="cbv cbv4">38 / 40</span>
              <span className="cbv cbv5">7,400</span>
              <span className="cbv cbv6"><span className="tag">基线</span></span>
            </div>
            <div className="row labnote"><Info className="ico" size={15} strokeWidth={1.7} />每个组合都使用相同的 40 道应补查题与 40 道证据充分题。</div>
          </div>
          <div className="col cbside">
            <div className="labcard cbplot">
              <div className="row labhead"><b>补查召回率与成本</b><span className="space" /></div>
              <div className="row labnote">补查召回率 ↑<span className="space" />平均每题 Token →</div>
              <svg style={{ flexShrink: "0" }} width="411" height="204" viewBox="0 0 411 204" xmlns="http://www.w3.org/2000/svg">
                <rect x="55" width="193.05" y="20" height="147" rx="3" fill="#f8f5ff" />
                <line x1="49" y1="167" x2="385" y2="167" stroke="#e2dfe9" strokeWidth="1" strokeDasharray="3 4" />
                <text x="40" y="171" textAnchor="end" fill="#817a88" fontSize="12" fontWeight="460">65%</text>
                <line x1="49" y1="125" x2="385" y2="125" stroke="#e2dfe9" strokeWidth="1" strokeDasharray="3 4" />
                <text x="40" y="129" textAnchor="end" fill="#817a88" fontSize="12" fontWeight="460">75%</text>
                <line x1="49" y1="83" x2="385" y2="83" stroke="#e2dfe9" strokeWidth="1" strokeDasharray="3 4" />
                <text x="40" y="87" textAnchor="end" fill="#817a88" fontSize="12" fontWeight="460">85%</text>
                <line x1="49" y1="41" x2="385" y2="41" stroke="#e2dfe9" strokeWidth="1" strokeDasharray="3 4" />
                <text x="40" y="45" textAnchor="end" fill="#817a88" fontSize="12" fontWeight="460">95%</text>
                <text x="55" y="189" textAnchor="middle" fill="#827b89" fontSize="11.5" fontWeight="460">6,600</text>
                <text x="137.5" y="189" textAnchor="middle" fill="#827b89" fontSize="11.5" fontWeight="460">7,100</text>
                <text x="220" y="189" textAnchor="middle" fill="#827b89" fontSize="11.5" fontWeight="460">7,600</text>
                <text x="302.5" y="189" textAnchor="middle" fill="#827b89" fontSize="11.5" fontWeight="460">8,100</text>
                <text x="385" y="189" textAnchor="middle" fill="#827b89" fontSize="11.5" fontWeight="460">8,600</text>
                <line x1="248.05" y1="18" x2="248.05" y2="168" stroke="#d69452" strokeWidth="1.5" strokeDasharray="4 3" />
                <text x="254.05" y="13" textAnchor="middle" fill="#bd7930" fontSize="12" fontWeight="500">上限 7,770</text>
                <circle cx="220" cy="51.5" r="12" fill="#e4d3ff" />
                <circle cx="220" cy="51.5" r="6.5" fill="#7941cb" stroke="white" strokeWidth="1.4" />
                <text x="208" y="55.5" textAnchor="end" fill="#7941cb" fontSize="12.5" fontWeight="600">C07</text>
                <circle cx="353.65000000000003" cy="41" r="5.6" fill="#d28943" stroke="white" strokeWidth="1.4" />
                <text x="341.65000000000003" y="45" textAnchor="end" fill="#d28943" fontSize="12.5" fontWeight="600">C12</text>
                <circle cx="196.9" cy="72.5" r="5.6" fill="#a193bc" stroke="white" strokeWidth="1.4" />
                <text x="184.9" y="76.5" textAnchor="end" fill="#a193bc" fontSize="12.5" fontWeight="600">C14</text>
                <circle cx="162.25" cy="83" r="5.6" fill="#a193bc" stroke="white" strokeWidth="1.4" />
                <text x="150.25" y="87" textAnchor="end" fill="#a193bc" fontSize="12.5" fontWeight="600">C05</text>
                <circle cx="102.85" cy="104" r="5.6" fill="#a193bc" stroke="white" strokeWidth="1.4" />
                <text x="90.85" y="108" textAnchor="end" fill="#a193bc" fontSize="12.5" fontWeight="600">C02</text>
                <circle cx="187" cy="135.5" r="5.6" fill="#414050" stroke="white" strokeWidth="1.4" />
                <text x="200" y="139.5" textAnchor="start" fill="#414050" fontSize="12.5" fontWeight="600">v2.3</text>
              </svg>
            </div>
            <div className="labcard cbdecision">
              <div className="row labhead"><Gem size={22} /><b>C12 多命中 1 题，为什么没入围？</b></div>
              <div className="cbtxt">C12 每题比 C07 多用 810 Token，超过 7,770 的预算上限。两组都保留了 38 条正确结论。</div>
              <div className="row act">{"查看筛选过程 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></div>
            </div>
          </div>
        </div>
        <div className="row labsmall">
          <LockKeyhole className="ico" size={15} strokeWidth={1.7} />
          筛选前已剔除含答案或公司名的候选。
          <span className="space" />
          离线实验　·　示例数据
        </div>
      </div>
    </div>
  </>;
}
