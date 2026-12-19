import React from 'react';
import { ArrowUpRight, ChartNoAxesCombined, Check, ChevronDown, ChevronRight, CircleCheck, CircleMinus, Eye, FileText, GitFork, Hand, History, LockKeyhole, Newspaper, PanelRight, RotateCcw, ScanSearch, Settings2, ShieldCheck, Store } from 'lucide-react';


export function RolesView() {
  return <>
    <div className="col main readmode rolesmode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">新研究</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>模型与权限</b>
        </div>
        <span className="space" />
        <div className="row sym"><RotateCcw className="ico" size={15} strokeWidth={1.7} />恢复默认</div>
        <span className="sep" />
        <span className="but primary"><Check className="ico" size={15} strokeWidth={1.7} />返回研究计划</span>
      </div>
      <div className="stage">
        <div className="h2">这次研究，谁可以看到哪些资料？</div>
        <div className="row meta">
          贵州茅台  600519.SH
          <span className="sep" />
          仅用于当前任务
          <span className="sep" />
          <div className="row sym"><LockKeyhole className="ico" size={15} strokeWidth={1.7} />只读权限</div>
        </div>
        <div className="row tabs">
          <span className="tab tabon">任务与模型</span>
          <span className="tab">工具权限</span>
          <span className="tab">个人记忆</span>
          <span className="space" />
          <div className="row sym mt"><Settings2 className="ico" size={15} strokeWidth={1.7} />管理模型</div>
        </div>
        <div className="row routingrow">
          <span className="docic"><GitFork className="ico" size={18} strokeWidth={1.7} /></span>
          <div className="col">
            <div className="row rpname"><b>自动判断研究深度</b><span className="tag lav">本地</span></div>
            <div className="sethint">先在本机分析问题，存在多种解释时建议分别取证。</div>
          </div>
          <span className="space" />
          <span className="but">{"争议深研 "}<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
        </div>
        <div className="row roleCap"><b>各环节使用的模型</b><span className="space" /><span className="small mt">独立取证时，各角色互不读取草稿</span></div>
        <div className="modeltable">
          <div className="row wfrow wf0">
            <div className="row wfrole"><span>环节</span></div>
            <span className="wfmodel">模型</span>
            <span className="wfdetail">可以读取的内容</span>
            <span className="space" />
          </div>
          <div className="row wfrow wf1">
            <div className="row wfrole"><span className="docic"><ScanSearch className="ico" size={18} strokeWidth={1.7} /></span><span>文档取证</span></div>
            <span className="wfmodel"><span className="but">本地决策模型<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span></span>
            <span className="wfdetail">SAG2 · 问题与获准的原文片段</span>
            <span className="space" />
            <Settings2 className="ico mt" size={16} strokeWidth={1.7} />
          </div>
          <div className="row wfrow wf2">
            <div className="row wfrole">
              <span className="docic blue"><ChartNoAxesCombined className="ico" size={18} strokeWidth={1.7} /></span>
              <span>财务分析</span>
            </div>
            <span className="wfmodel"><span className="but">通用模型 A<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span></span>
            <span className="wfdetail">公开财报、只读行情</span>
            <span className="space" />
            <Settings2 className="ico mt" size={16} strokeWidth={1.7} />
          </div>
          <div className="row wfrow wf3">
            <div className="row wfrole">
              <span className="docic amber"><Newspaper className="ico" size={18} strokeWidth={1.7} /></span>
              <span>公告检索</span>
            </div>
            <span className="wfmodel"><span className="but">通用模型 A<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span></span>
            <span className="wfdetail">交易所公告、说明会记录</span>
            <span className="space" />
            <Settings2 className="ico mt" size={16} strokeWidth={1.7} />
          </div>
          <div className="row wfrow wf4">
            <div className="row wfrole"><span className="docic sage"><Store className="ico" size={18} strokeWidth={1.7} /></span><span>渠道研究</span></div>
            <span className="wfmodel"><span className="but">检索模型 B<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span></span>
            <span className="wfdetail">公开调研、行业报道</span>
            <span className="space" />
            <Settings2 className="ico mt" size={16} strokeWidth={1.7} />
          </div>
          <div className="row wfrow wf5">
            <div className="row wfrole"><span className="docic"><GitFork className="ico" size={18} strokeWidth={1.7} /></span><span>反证与裁决</span></div>
            <span className="wfmodel"><span className="but">推理模型 C<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span></span>
            <span className="wfdetail">三份独立判断及其引用</span>
            <span className="space" />
            <Settings2 className="ico mt" size={16} strokeWidth={1.7} />
          </div>
          <div className="row wfrow wf6">
            <div className="row wfrole"><span className="docic"><FileText className="ico" size={18} strokeWidth={1.7} /></span><span>报告生成</span></div>
            <span className="wfmodel"><span className="but">推理模型 C<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span></span>
            <span className="wfdetail">裁决结果、已核实的资料</span>
            <span className="space" />
            <Settings2 className="ico mt" size={16} strokeWidth={1.7} />
          </div>
          <div className="row wfrow wf7">
            <div className="row wfrole">
              <span className="docic sage"><ShieldCheck className="ico" size={18} strokeWidth={1.7} /></span>
              <span>数字核验</span>
            </div>
            <span className="wfmodel"><div className="row sym mt"><LockKeyhole className="ico" size={15} strokeWidth={1.7} />本地规则</div></span>
            <span className="wfdetail">草稿数值和原始字段</span>
            <span className="space" />
            <ArrowUpRight className="ico" size={15} strokeWidth={1.7} />
          </div>
        </div>
        <div className="row wfinfo">
          <ShieldCheck className="ico violet" size={17} strokeWidth={1.7} />
          <span>云端模型仅接收问题与获准的资料片段。本次不发送持仓和个人笔记。</span>
        </div>
      </div>
    </div>
    <div className="col advisor">
      <div className="row chatTop">
        <ShieldCheck className="ico violet" size={18} strokeWidth={1.7} />
        <b>本次授权范围</b>
        <span className="space" />
        <PanelRight className="ico mt" size={17} strokeWidth={1.7} />
      </div>
      <div className="permissions">
        <div className="row wfcap">
          <span className="pill mint">仅公开资料</span>
          <span className="space" />
          <div className="row sym mt"><Eye className="ico" size={15} strokeWidth={1.7} />预览发送内容</div>
        </div>
        <div className="accs">
          <div className="row accrow">
            <CircleCheck className="ico wfgreen" size={16} strokeWidth={1.7} />
            公开行情与财报
            <span className="space" />
            <span className="small wfgreen">允许</span>
          </div>
          <div className="row accrow">
            <CircleCheck className="ico wfgreen" size={16} strokeWidth={1.7} />
            公告与公开调研资料
            <span className="space" />
            <span className="small wfgreen">允许</span>
          </div>
          <div className="row accrow">
            <CircleMinus className="ico mt" size={16} strokeWidth={1.7} />
            个股笔记
            <span className="space" />
            <span className="small mt">关闭</span>
          </div>
          <div className="row accrow">
            <CircleMinus className="ico mt" size={16} strokeWidth={1.7} />
            持仓和账户
            <span className="space" />
            <span className="small mt">关闭</span>
          </div>
          <div className="row accrow">
            <CircleMinus className="ico mt" size={16} strokeWidth={1.7} />
            其他本机文件
            <span className="space" />
            <span className="small mt">关闭</span>
          </div>
        </div>
        <div className="line" />
        <div className="row apprcap"><Hand className="ico violet" size={17} strokeWidth={1.7} /><b>需要我确认的操作</b></div>
        <div className="approvecard">
          <div className="row apprrow">扩大资料访问范围<span className="space" /><span className="switchOn" /></div>
          <div className="row apprrow">申请追加检索预算<span className="space" /><span className="switchOn" /></div>
          <div className="row apprrow">向外部分享研究报告<span className="space" /><span className="switchOn" /></div>
        </div>
        <div className="sethint">需要确认时暂停任务，保留已核实的证据。拒绝后只用获准的资料继续。</div>
      </div>
      <span className="space" />
      <div className="actionbottom">
        <span className="but"><History className="ico" size={16} strokeWidth={1.7} />查看执行记录</span>
        <div className="hint">示例配置 · 不连接真实模型</div>
      </div>
    </div>
  </>;
}
