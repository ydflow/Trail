import React from 'react';
import { Activity, Blocks, ChevronDown, ChevronRight, ClipboardCheck, Database, Grid2X2, History, Info, LockKeyhole, MousePointer2, ShieldCheck } from 'lucide-react';
import { Gem } from './Gem';

export function CovView() {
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
        <span className="tab"><Blocks className="ico" size={16} strokeWidth={1.7} />组合搜索</span>
        <span className="tab tabon"><Grid2X2 className="ico" size={16} strokeWidth={1.7} />协方差适应</span>
        <span className="space" />
        <span className="small mt">消费品 · 回款核查</span>
        <span className="sep" />
        <span className="but version">{"候选 v2.4 "}<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
      </div>
      <div className="labarea">
        <div className="row labtitle">
          <div className="col">
            <div className="h2">降低筛选门槛时，要给反证留多少预算？</div>
            <div className="labdesc">CMA-ES　 /　固定 C07 组件组合，在开发集上探索 4 个连续参数。</div>
          </div>
          <span className="space" />
          <span className="but">
            <Blocks className="ico" size={15} strokeWidth={1.7} />
            {"组合 C07 "}
            <ChevronDown className="ico" size={14} strokeWidth={1.7} />
          </span>
          <span className="but">
            <History className="ico" size={15} strokeWidth={1.7} />
            {"第 8 代 / 8 "}
            <ChevronDown className="ico" size={14} strokeWidth={1.7} />
          </span>
        </div>
        <div className="row labpanels">
          <div className="labcard cxbox">
            <div className="row labhead"><b>搜索协方差矩阵</b><span className="space" /><span className="small mt">标准化参数空间</span></div>
            <svg style={{ flexShrink: "0" }} width="557" height="312" viewBox="0 0 557 312" xmlns="http://www.w3.org/2000/svg">
              <text x="173" y="22" textAnchor="middle" fill="#62596f" fontSize="13.4" fontWeight="460">证据门槛</text>
              <text x="111" y="67" textAnchor="end" fill="#62596f" fontSize="13.4" fontWeight="460">证据门槛</text>
              <rect x="128" y="37" height="48" width="90" rx="7" fill="rgb(118,73,196)" fillOpacity="0.732" stroke="none" strokeWidth="2" />
              <text x="173" y="67" textAnchor="middle" fill="white" fontSize="15" fontWeight="560">0.80</text>
              <rect x="224" y="37" height="48" width="90" rx="7" fill="rgb(118,73,196)" fillOpacity="0.1776" stroke="none" strokeWidth="2" />
              <text x="269" y="67" textAnchor="middle" fill="#432468" fontSize="15" fontWeight="560">0.14</text>
              <rect x="320" y="37" height="48" width="90" rx="7" fill="rgb(118,73,196)" fillOpacity="0.12719999999999998" stroke="none" strokeWidth="2" />
              <text x="365" y="67" textAnchor="middle" fill="#432468" fontSize="15" fontWeight="560">0.08</text>
              <rect x="416" y="37" height="48" width="90" rx="7" fill="rgb(229,140,60)" fillOpacity="0.4884" stroke="#c98234" strokeWidth="2" />
              <text x="461" y="67" textAnchor="middle" fill="#744218" fontSize="15" fontWeight="665">−0.51</text>
              <text x="269" y="22" textAnchor="middle" fill="#62596f" fontSize="13.4" fontWeight="460">扩词权重</text>
              <text x="111" y="121" textAnchor="end" fill="#62596f" fontSize="13.4" fontWeight="460">扩词权重</text>
              <rect x="128" y="91" height="48" width="90" rx="7" fill="rgb(118,73,196)" fillOpacity="0.1776" stroke="none" strokeWidth="2" />
              <text x="173" y="121" textAnchor="middle" fill="#432468" fontSize="15" fontWeight="560">0.14</text>
              <rect x="224" y="91" height="48" width="90" rx="7" fill="rgb(118,73,196)" fillOpacity="0.5388" stroke="none" strokeWidth="2" />
              <text x="269" y="121" textAnchor="middle" fill="#432468" fontSize="15" fontWeight="560">0.57</text>
              <rect x="320" y="91" height="48" width="90" rx="7" fill="rgb(229,140,60)" fillOpacity="0.0852" stroke="none" strokeWidth="2" />
              <text x="365" y="121" textAnchor="middle" fill="#744218" fontSize="15" fontWeight="560">−0.03</text>
              <rect x="416" y="91" height="48" width="90" rx="7" fill="rgb(229,140,60)" fillOpacity="0.12719999999999998" stroke="none" strokeWidth="2" />
              <text x="461" y="121" textAnchor="middle" fill="#744218" fontSize="15" fontWeight="560">−0.08</text>
              <text x="365" y="22" textAnchor="middle" fill="#62596f" fontSize="13.4" fontWeight="460">首轮预算</text>
              <text x="111" y="175" textAnchor="end" fill="#62596f" fontSize="13.4" fontWeight="460">首轮预算</text>
              <rect x="128" y="145" height="48" width="90" rx="7" fill="rgb(118,73,196)" fillOpacity="0.12719999999999998" stroke="none" strokeWidth="2" />
              <text x="173" y="175" textAnchor="middle" fill="#432468" fontSize="15" fontWeight="560">0.08</text>
              <rect x="224" y="145" height="48" width="90" rx="7" fill="rgb(229,140,60)" fillOpacity="0.0852" stroke="none" strokeWidth="2" />
              <text x="269" y="175" textAnchor="middle" fill="#744218" fontSize="15" fontWeight="560">−0.03</text>
              <rect x="320" y="145" height="48" width="90" rx="7" fill="rgb(118,73,196)" fillOpacity="0.5892" stroke="none" strokeWidth="2" />
              <text x="365" y="175" textAnchor="middle" fill="white" fontSize="15" fontWeight="560">0.63</text>
              <rect x="416" y="145" height="48" width="90" rx="7" fill="rgb(229,140,60)" fillOpacity="0.3792" stroke="none" strokeWidth="2" />
              <text x="461" y="175" textAnchor="middle" fill="#744218" fontSize="15" fontWeight="560">−0.38</text>
              <text x="461" y="22" textAnchor="middle" fill="#62596f" fontSize="13.4" fontWeight="460">反证预留</text>
              <text x="111" y="229" textAnchor="end" fill="#62596f" fontSize="13.4" fontWeight="460">反证预留</text>
              <rect x="128" y="199" height="48" width="90" rx="7" fill="rgb(229,140,60)" fillOpacity="0.4884" stroke="#c98234" strokeWidth="2" />
              <text x="173" y="229" textAnchor="middle" fill="#744218" fontSize="15" fontWeight="665">−0.51</text>
              <rect x="224" y="199" height="48" width="90" rx="7" fill="rgb(229,140,60)" fillOpacity="0.12719999999999998" stroke="none" strokeWidth="2" />
              <text x="269" y="229" textAnchor="middle" fill="#744218" fontSize="15" fontWeight="560">−0.08</text>
              <rect x="320" y="199" height="48" width="90" rx="7" fill="rgb(229,140,60)" fillOpacity="0.3792" stroke="none" strokeWidth="2" />
              <text x="365" y="229" textAnchor="middle" fill="#744218" fontSize="15" fontWeight="560">−0.38</text>
              <rect x="416" y="199" height="48" width="90" rx="7" fill="rgb(118,73,196)" fillOpacity="0.9336" stroke="none" strokeWidth="2" />
              <text x="461" y="229" textAnchor="middle" fill="white" fontSize="15" fontWeight="560">1.04</text>
              <defs><linearGradient id="sdiv">
                  <stop stopColor="#edaa68" />
                  <stop offset=".36" stopColor="#f7f5f5" />
                  <stop offset="1" stopColor="#7740c0" />
                </linearGradient></defs>
              <rect x="129" y="269" width="376" rx="4" height="8" fill="url(#sdiv)" />
              <text x="129" y="299" textAnchor="start" fill="#8e6535" fontSize="12.5" fontWeight="460">−0.6　反向</text>
              <text x="264" y="299" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">0</text>
              <text x="505" y="299" textAnchor="end" fill="#7444b1" fontSize="12.5" fontWeight="460">同向　+1.1</text>
            </svg>
            <div className="row cxfoot">
              <MousePointer2 className="ico violet" size={15} strokeWidth={1.7} />
              选中联动项
              <span className="sep" />
              <b>证据门槛 × 反证预留</b>
              <span className="space" />
              <span className="tag honey">−0.51</span>
            </div>
          </div>
          <div className="labcard cxbox">
            <div className="row labhead">
              <b>两项参数的搜索范围</b>
              <span className="space" />
              <span className="lableg"><span className="labkey" style={{ background: "#bdb6c6" }} />初始</span>
              <span className="lableg"><span className="labkey" style={{ background: "#8656c4" }} />第 8 代</span>
            </div>
            <svg style={{ flexShrink: "0" }} width="565" height="312" viewBox="0 0 565 312" xmlns="http://www.w3.org/2000/svg">
              <line x1="70" y1="246" x2="530" y2="246" stroke="#e5e0ea" strokeWidth="1" strokeDasharray="3 4" />
              <text x="57" y="250" textAnchor="end" fill="#847b8e" fontSize="12.5" fontWeight="460">10%</text>
              <line x1="70" y1="178" x2="530" y2="178" stroke="#e5e0ea" strokeWidth="1" strokeDasharray="3 4" />
              <text x="57" y="182" textAnchor="end" fill="#847b8e" fontSize="12.5" fontWeight="460">20%</text>
              <line x1="70" y1="110" x2="530" y2="110" stroke="#e5e0ea" strokeWidth="1" strokeDasharray="3 4" />
              <text x="57" y="114" textAnchor="end" fill="#847b8e" fontSize="12.5" fontWeight="460">30%</text>
              <line x1="70" y1="42" x2="530" y2="42" stroke="#e5e0ea" strokeWidth="1" strokeDasharray="3 4" />
              <text x="57" y="46" textAnchor="end" fill="#847b8e" fontSize="12.5" fontWeight="460">40%</text>
              <line x1="70" y1="24" x2="70" y2="246" stroke="#eae7ef" strokeWidth="1" strokeDasharray="3 4" />
              <text x="70" y="269" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">0.3</text>
              <line x1="146.66666666666669" y1="24" x2="146.66666666666669" y2="246" stroke="#eae7ef" strokeWidth="1" strokeDasharray="3 4" />
              <text x="146.66666666666669" y="269" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">0.4</text>
              <line x1="223.33333333333334" y1="24" x2="223.33333333333334" y2="246" stroke="#eae7ef" strokeWidth="1" strokeDasharray="3 4" />
              <text x="223.33333333333334" y="269" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">0.5</text>
              <line x1="300" y1="24" x2="300" y2="246" stroke="#eae7ef" strokeWidth="1" strokeDasharray="3 4" />
              <text x="300" y="269" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">0.6</text>
              <line x1="376.66666666666663" y1="24" x2="376.66666666666663" y2="246" stroke="#eae7ef" strokeWidth="1" strokeDasharray="3 4" />
              <text x="376.66666666666663" y="269" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">0.7</text>
              <line x1="453.33333333333337" y1="24" x2="453.33333333333337" y2="246" stroke="#eae7ef" strokeWidth="1" strokeDasharray="3 4" />
              <text x="453.33333333333337" y="269" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">0.8</text>
              <line x1="530.0000000000001" y1="24" x2="530.0000000000001" y2="246" stroke="#eae7ef" strokeWidth="1" strokeDasharray="3 4" />
              <text x="530.0000000000001" y="269" textAnchor="middle" fill="#827e8d" fontSize="12.5" fontWeight="460">0.9</text>
              <text x="8" y="12" textAnchor="start" fill="#70687b" fontSize="12.5" fontWeight="460">反证预留 ↑</text>
              <text x="531" y="298" textAnchor="end" fill="#70687b" fontSize="12.5" fontWeight="460">证据门槛 →</text>
              <ellipse cx="353.6666666666667" cy="164.4" rx="102" ry="60" fill="#9c94ac" fillOpacity=".04" stroke="#c1b8cc" strokeWidth="1.5" strokeDasharray="5 5" />
              <ellipse cx="261.66666666666674" cy="116.80000000000001" rx="157" ry="54" fill="#8355cf" fillOpacity=".07" stroke="#bca0e9" transform="rotate(20 261.66666666666674 116.80000000000001)" strokeWidth="1.2" />
              <ellipse cx="261.66666666666674" cy="116.80000000000001" rx="105.19000000000001" ry="36.18" fill="#8355cf" fillOpacity=".07" stroke="#bca0e9" transform="rotate(20 261.66666666666674 116.80000000000001)" strokeWidth="1.2" />
              <ellipse cx="261.66666666666674" cy="116.80000000000001" rx="53.38" ry="18.360000000000003" fill="#8355cf" fillOpacity=".07" stroke="#bca0e9" transform="rotate(20 261.66666666666674 116.80000000000001)" strokeWidth="1.2" />
              <circle cx="316.02163217534184" cy="136.48465628063232" r="3.228697144872227" fill="#8952d2" opacity="0.4826611079952317" stroke="#fff" strokeWidth="1" />
              <circle cx="285.579371899954" cy="99.83154567884795" r="3.219420340861585" fill="#8952d2" opacity="0.5824636215786111" stroke="#fff" strokeWidth="1" />
              <circle cx="221.74436154927736" cy="134.72922247882948" r="3.3468847609561725" fill="#8952d2" opacity="0.643097525283785" stroke="#fff" strokeWidth="1" />
              <circle cx="384.0967694907688" cy="144.49917388209036" r="3.4812347092490965" fill="#8952d2" opacity="0.729481623968558" stroke="#fff" strokeWidth="1" />
              <circle cx="303.2043616999122" cy="145.83172562760052" r="3.3433585501679763" fill="#8952d2" opacity="0.6914747950914081" stroke="#fff" strokeWidth="1" />
              <circle cx="354.84820386827533" cy="154.96280512210333" r="3.230247027874223" fill="#8952d2" opacity="0.5956665556045868" stroke="#fff" strokeWidth="1" />
              <circle cx="209.82654599485662" cy="137.17201652193657" r="3.3521675422807853" fill="#8952d2" opacity="0.7229192832605161" stroke="#fff" strokeWidth="1" />
              <circle cx="387.4823106770331" cy="157.54488238471458" r="4.44108988385749" fill="#8952d2" opacity="0.5824635332426648" stroke="#fff" strokeWidth="1" />
              <circle cx="240.26843362868144" cy="127.58077634460544" r="4.132140890818221" fill="#8952d2" opacity="0.787167499472543" stroke="#fff" strokeWidth="1" />
              <circle cx="277.5944322330628" cy="141.22458344904783" r="4.3343253296188315" fill="#8952d2" opacity="0.7488448340574696" stroke="#fff" strokeWidth="1" />
              <circle cx="361.5205566333328" cy="135.76977029929446" r="3.5845443511237804" fill="#8952d2" opacity="0.5081890137150781" stroke="#fff" strokeWidth="1" />
              <circle cx="195.03689059292796" cy="58.720621046631564" r="3.2706964978675326" fill="#8952d2" opacity="0.5615398799083566" stroke="#fff" strokeWidth="1" />
              <circle cx="174.15275327351347" cy="75.13427286080002" r="3.6729869368700188" fill="#8952d2" opacity="0.6429468259522195" stroke="#fff" strokeWidth="1" />
              <circle cx="245.48522546989327" cy="72.16569398601786" r="4.05801115539671" fill="#8952d2" opacity="0.8286604834894281" stroke="#fff" strokeWidth="1" />
              <circle cx="227.52277452036682" cy="70.07447907493486" r="4.395690546925823" fill="#8952d2" opacity="0.6387403513106893" stroke="#fff" strokeWidth="1" />
              <circle cx="256.21372485605156" cy="98.16213984217214" r="3.6647121161359477" fill="#8952d2" opacity="0.7098767057060047" stroke="#fff" strokeWidth="1" />
              <circle cx="221.1141378147739" cy="58.61888952534024" r="3.6586958942084533" fill="#8952d2" opacity="0.5421563168588619" stroke="#fff" strokeWidth="1" />
              <circle cx="273.514073092437" cy="75.39272007896709" r="3.028849466684134" fill="#8952d2" opacity="0.5567940432548467" stroke="#fff" strokeWidth="1" />
              <circle cx="196.78821251545756" cy="52.66798477706519" r="4.213693662512762" fill="#8952d2" opacity="0.5313449294505128" stroke="#fff" strokeWidth="1" />
              <circle cx="212.03424348533488" cy="87.11890188023759" r="3.469781896583533" fill="#8952d2" opacity="0.6497181926525367" stroke="#fff" strokeWidth="1" />
              <circle cx="271.4759431716149" cy="116.74287296734298" r="3.647402211462522" fill="#8952d2" opacity="0.6630245299339523" stroke="#fff" strokeWidth="1" />
              <circle cx="290.1331244388505" cy="112.45573285968129" r="4.137960183562674" fill="#8952d2" opacity="0.6234607868487582" stroke="#fff" strokeWidth="1" />
              <circle cx="340.5085560963482" cy="142.8898021713015" r="4.01435103976573" fill="#8952d2" opacity="0.6031033811095202" stroke="#fff" strokeWidth="1" />
              <circle cx="188.486854785557" cy="103.78150482078578" r="3.3174341665277574" fill="#8952d2" opacity="0.5862451048113826" stroke="#fff" strokeWidth="1" />
              <circle cx="313.2042885508176" cy="120.7261882609576" r="3.78814470715648" fill="#8952d2" opacity="0.8193147708282943" stroke="#fff" strokeWidth="1" />
              <circle cx="318.6352682945334" cy="122.13162648569008" r="4.5182647568809475" fill="#8952d2" opacity="0.5779527129074118" stroke="#fff" strokeWidth="1" />
              <circle cx="231.4341171592722" cy="64.85423447377167" r="3.4381536611711176" fill="#8952d2" opacity="0.7576515367465573" stroke="#fff" strokeWidth="1" />
              <circle cx="338.6623201589055" cy="99.35971175556915" r="4.578719006319268" fill="#8952d2" opacity="0.8156582676392591" stroke="#fff" strokeWidth="1" />
              <circle cx="221.09201362645274" cy="131.88585475368367" r="4.693851086817543" fill="#8952d2" opacity="0.5531327449885501" stroke="#fff" strokeWidth="1" />
              <circle cx="288.95498661856203" cy="112.03997488347933" r="3.2601666818001926" fill="#8952d2" opacity="0.5255889996100115" stroke="#fff" strokeWidth="1" />
              <circle cx="292.5784205758685" cy="164.57785538561643" r="3.12238371825999" fill="#8952d2" opacity="0.8100634117145682" stroke="#fff" strokeWidth="1" />
              <circle cx="248.27075106569197" cy="104.18054498680324" r="3.8662098146194683" fill="#8952d2" opacity="0.7452507600982214" stroke="#fff" strokeWidth="1" />
              <circle cx="191.8427823062818" cy="125.98999601663927" r="3.4892190149884845" fill="#8952d2" opacity="0.7072929620717586" stroke="#fff" strokeWidth="1" />
              <circle cx="204.47571785575894" cy="76.70197300590135" r="3.441239910983704" fill="#8952d2" opacity="0.5868928317231059" stroke="#fff" strokeWidth="1" />
              <circle cx="362.99236744443283" cy="151.95430625640196" r="3.1572142247177792" fill="#8952d2" opacity="0.5828355393817979" stroke="#fff" strokeWidth="1" />
              <circle cx="317.03342859500566" cy="179.66752828804974" r="3.590762454635242" fill="#8952d2" opacity="0.6744731220085854" stroke="#fff" strokeWidth="1" />
              <circle cx="353.6666666666667" cy="164.4" r="7" stroke="white" strokeWidth="2" fill="#a39aae" />
              <circle cx="261.66666666666674" cy="116.80000000000001" r="7" stroke="white" strokeWidth="2" fill="#7039c4" />
              <line x1="261.66666666666674" y1="107.80000000000001" x2="261.66666666666674" y2="52" stroke="#8656c4" strokeWidth="1" strokeDasharray="3 3" />
              <rect x="185.66666666666674" y="18" width="152" height="34" rx="8" fill="#7544bd" />
              <text x="261.66666666666674" y="40" textAnchor="middle" fill="white" fontSize="13" fontWeight="560">第 8 代　0.55 / 29%</text>
              <text x="366.6666666666667" y="185.4" textAnchor="start" fill="#756b80" fontSize="12.5" fontWeight="460">初始中心</text>
            </svg>
            <div className="row cxfoot"><Info className="ico" size={15} strokeWidth={1.7} />本代更常尝试降低证据门槛，同时增加反证预算。</div>
          </div>
        </div>
        <div className="row labpanels">
          <div className="labcard cxbench">
            <div className="row labhead"><b>等预算对照</b><span className="space" /><span className="small mt">开发集 · 每种方案重复 5 次</span></div>
            <div className="row cxresults">
              <div className="col cxresult">
                <span className="small mt">固定参数</span>
                <div className="row"><b>92.5%</b><span className="small mt">当前值</span></div>
              </div>
              <div className="col cxresult">
                <span className="small mt">随机搜索</span>
                <div className="row"><b>92.0%</b><span className="small mt">± 1.0</span></div>
              </div>
              <div className="col cxresult">
                <span className="small mt">对角协方差</span>
                <div className="row"><b>92.5%</b><span className="small mt">± 1.6</span></div>
              </div>
              <div className="col cxresult">
                <span className="small mt">完整协方差</span>
                <div className="row"><b>93.0%</b><span className="small mt">± 1.9</span></div>
              </div>
            </div>
            <div className="row labnote">补查召回率均值 · ± 表示跨次标准差，单位为百分点</div>
          </div>
          <div className="labcard cxdecision">
            <div className="row labhead"><Gem size={23} /><b>保留 C07 的原始参数</b><span className="space" /><span className="tag honey">暂不调参</span></div>
            <div className="cbtxt">完整协方差的召回率仅提升 0.5 个百分点，仍在重复试验的波动范围内。</div>
            <div className="row act">{"回到实验总览 "}<ChevronRight className="ico" size={15} strokeWidth={1.7} /></div>
          </div>
        </div>
        <div className="row labsmall">
          <ShieldCheck className="ico" size={15} strokeWidth={1.7} />
          参数联动只描述搜索方向。总预算、权限和核验规则固定。
          <span className="space" />
          离线实验　·　示例数据
        </div>
      </div>
    </div>
  </>;
}
