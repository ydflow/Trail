import React from 'react';
import { ArrowUp, AtSign, ChartColumn, ChartSpline, ChevronDown, ChevronRight, Copy, Ellipsis, ListFilter, Maximize, Mic, PanelRight, Plus, RotateCw, ScanLine, Search, SlidersHorizontal, SquarePen, Star, ThumbsDown, ThumbsUp, X } from 'lucide-react';
import { Gem } from './Gem';

export function StockView() {
  return <>
    <div className="col main readmode stockmode">
      <div className="row top flat">
        <div className="row crumb">
          <span className="sub">自选关注</span>
          <ChevronRight className="ico dim" size={14} strokeWidth={1.7} />
          <b>贵州茅台</b>
        </div>
        <span className="space" />
        <div className="row sym"><Search className="ico" size={15} strokeWidth={1.7} />搜索证券</div>
        <span className="sep" />
        <span className="but"><ChartSpline className="ico" size={15} strokeWidth={1.7} />对比</span>
        <Star className="ico starred" size={17} strokeWidth={1.7} />
        <Ellipsis className="ico" size={18} strokeWidth={1.7} />
      </div>
      <div className="stage">
        <div className="row securityname">
          <div className="h2">贵州茅台</div>
          <span className="mktcode">600519.SH</span>
          <span className="tag">白酒</span>
          <span className="space" />
          <span className="small mt">11 月 2 日  15:00　已收盘</span>
        </div>
        <div className="row snapshot">
          <div className="row marketprice"><b>1,439.10</b>+17.91<span>+1.26%</span></div>
          <span className="space" />
          <div className="col metric"><span className="mut">开盘</span><b>1,428.59</b></div>
          <div className="col metric"><span className="mut">最高</span><b>1,447.12</b></div>
          <div className="col metric"><span className="mut">最低</span><b>1,420.80</b></div>
          <div className="col metric"><span className="mut">成交量</span><b>3.27 万手</b></div>
        </div>
        <div className="row tabs">
          <span className="tab tabon">行情</span>
          <span className="tab">财务</span>
          <span className="tab">公告</span>
          <span className="tab">新闻</span>
          <span className="tab">研究档案</span>
          <span className="space" />
          <span className="but lav"><Gem size={17} />发起研究</span>
        </div>
        <div className="row chartctrl">
          <span>分时</span>
          <span className="cpick">日 K</span>
          <span>周 K</span>
          <span>月 K</span>
          <span className="sep" />
          <div className="row sym">
            <SlidersHorizontal className="ico" size={15} strokeWidth={1.7} />
            {"指标 "}
            <ChevronDown className="ico" size={14} strokeWidth={1.7} />
          </div>
          <span className="space" />
          <div className="row sym cpick"><ScanLine className="ico" size={15} strokeWidth={1.7} />区间追问</div>
          <span className="sep" />
          <Maximize className="ico" size={15} strokeWidth={1.7} />
        </div>
        <div className="row klegend">
          <span style={{ color: "#9355d4" }}>MA5　1,421.66</span>
          <span style={{ color: "#c78439" }}>MA20　1,370.02</span>
          <span className="space" />
          <span>{"前复权 "}<ChevronDown className="ico" size={14} strokeWidth={1.7} /></span>
        </div>
        <div className="kplot">
          <svg style={{ flexShrink: "0" }} width="857" height="349" viewBox="0 0 857 349" xmlns="http://www.w3.org/2000/svg">
            <defs><linearGradient id="focus" x1="0" x2="0" y1="0" y2="1"><stop stopColor="#a271f4" stopOpacity=".12" /><stop offset="1" stopColor="#9f80de" stopOpacity=".06" /></linearGradient></defs>
            <line x1="0" x2="794" y1="247" y2="247" stroke="#e7e5eb" strokeWidth="1" strokeDasharray="3 4" />
            <text x="848" y="251" fill="#868293" textAnchor="end" fontWeight="420" fontSize="12">1,260</text>
            <line x1="0" x2="794" y1="200.8" y2="200.8" stroke="#e7e5eb" strokeWidth="1" strokeDasharray="3 4" />
            <text x="848" y="204.8" fill="#868293" textAnchor="end" fontWeight="420" fontSize="12">1,300</text>
            <line x1="0" x2="794" y1="154.6" y2="154.6" stroke="#e7e5eb" strokeWidth="1" strokeDasharray="3 4" />
            <text x="848" y="158.6" fill="#868293" textAnchor="end" fontWeight="420" fontSize="12">1,340</text>
            <line x1="0" x2="794" y1="108.4" y2="108.4" stroke="#e7e5eb" strokeWidth="1" strokeDasharray="3 4" />
            <text x="848" y="112.4" fill="#868293" textAnchor="end" fontWeight="420" fontSize="12">1,380</text>
            <line x1="0" x2="794" y1="62.2" y2="62.2" stroke="#e7e5eb" strokeWidth="1" strokeDasharray="3 4" />
            <text x="848" y="66.2" fill="#868293" textAnchor="end" fontWeight="420" fontSize="12">1,420</text>
            <line x1="0" x2="794" y1="16" y2="16" stroke="#e7e5eb" strokeWidth="1" strokeDasharray="3 4" />
            <text x="848" y="20" fill="#868293" textAnchor="end" fontWeight="420" fontSize="12">1,460</text>
            <line x1="0" x2="794" y1="319" y2="319" stroke="#ece9ef" strokeWidth="1" strokeDasharray="0" />
            <text x="19.490000000000002" y="343" fill="#918e9a" textAnchor="middle" fontWeight="420" fontSize="12">07/15</text>
            <text x="145.37" y="343" fill="#918e9a" textAnchor="middle" fontWeight="420" fontSize="12">07/31</text>
            <text x="260.76" y="343" fill="#918e9a" textAnchor="middle" fontWeight="420" fontSize="12">08/17</text>
            <text x="386.64" y="343" fill="#918e9a" textAnchor="middle" fontWeight="420" fontSize="12">09/02</text>
            <text x="512.52" y="343" fill="#918e9a" textAnchor="middle" fontWeight="420" fontSize="12">09/18</text>
            <text x="638.4" y="343" fill="#918e9a" textAnchor="middle" fontWeight="420" fontSize="12">10/14</text>
            <text x="774.77" y="343" fill="#918e9a" textAnchor="middle" fontWeight="420" fontSize="12">11/02</text>
            <rect x="664.625" y="4" width="115.38999999999999" height="315" fill="url(#focus)" />
            <line x1="664.625" x2="664.625" y1="4" y2="319" stroke="#a57ae1" strokeWidth="1" strokeDasharray="3 3" />
            <rect x="662.625" y="134" width="4" rx="2" height="24" fill="#9871d6" />
            <line x1="780.015" x2="780.015" y1="4" y2="319" stroke="#a57ae1" strokeWidth="1" strokeDasharray="3 3" />
            <rect x="778.015" y="134" width="4" rx="2" height="24" fill="#9871d6" />
            <line x1="9" x2="9" y1="181.14619959025282" y2="210.40531650659497" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="5.95" width="6.1" y="186.94" height="8.941730602015838" rx=".45" fill="#d85249" />
            <rect x="5.9" width="6.2" y="298.31761741043334" height="20.68238258956667" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="19.490000000000002" x2="19.490000000000002" y1="181.0838451168218" y2="203.3131096569384" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="16.44" width="6.1" y="188.94558147825197" height="3.7694185217480367" rx=".45" fill="#129679" />
            <rect x="16.39" width="6.2" y="300.75685673222097" height="18.243143267779047" fill="#129679" opacity=".43" rx=".6" />
            <line x1="29.98" x2="29.98" y1="171.43121466856334" y2="204.80932403429426" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="26.93" width="6.1" y="183.475" height="8.254208208022305" rx=".45" fill="#d85249" />
            <rect x="26.88" width="6.2" y="294.1090026063511" height="24.890997393648895" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="40.47" x2="40.47" y1="161.96868085332628" y2="202.753740942526" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="37.42" width="6.1" y="174.9076559052439" height="14.3423440947561" rx=".45" fill="#129679" />
            <rect x="37.37" width="6.2" y="287.32458262189226" height="31.675417378107714" fill="#129679" opacity=".43" rx=".6" />
            <line x1="50.96" x2="50.96" y1="163.6521688531965" y2="197.93636300265055" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="47.910000000000004" width="6.1" y="168.46" height="24.5931716786572" rx=".45" fill="#d85249" />
            <rect x="47.86" width="6.2" y="288.47080847029207" height="30.52919152970795" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="61.45" x2="61.45" y1="150.01203722175705" y2="192.38914014045758" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="58.400000000000006" width="6.1" y="164.83178043062816" height="10.558219569371857" rx=".45" fill="#129679" />
            <rect x="58.35" width="6.2" y="297.3039717253193" height="21.696028274680707" fill="#129679" opacity=".43" rx=".6" />
            <line x1="71.94" x2="71.94" y1="144.28017783047892" y2="181.39844481094195" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="68.89" width="6.1" y="161.53" height="16.347232047403708" rx=".45" fill="#d85249" />
            <rect x="68.84" width="6.2" y="284.66967296280427" height="34.33032703719573" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="82.43" x2="82.43" y1="120.55307957884219" y2="174.75298539550386" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="79.38000000000001" width="6.1" y="132.655" height="27.91641707965144" rx=".45" fill="#d85249" />
            <rect x="79.33000000000001" width="6.2" y="284.53141620906695" height="34.46858379093307" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="92.92" x2="92.92" y1="117.40731632943081" y2="153.0791341059066" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="89.87" width="6.1" y="125.6577756055687" height="15.082224394431307" rx=".45" fill="#129679" />
            <rect x="89.82000000000001" width="6.2" y="297.69351490078327" height="21.3064850992167" fill="#129679" opacity=".43" rx=".6" />
            <line x1="103.41" x2="103.41" y1="118.13898789066738" y2="147.34443875530758" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="100.36" width="6.1" y="126.88" height="6.638840981379303" rx=".45" fill="#d85249" />
            <rect x="100.31" width="6.2" y="304.87412143696974" height="14.125878563030273" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="113.9" x2="113.9" y1="127.4842740653059" y2="150.0493255264958" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="110.85000000000001" width="6.1" y="133.74953641015833" height="5.83546358984168" rx=".45" fill="#129679" />
            <rect x="110.80000000000001" width="6.2" y="295.0925983733659" height="23.90740162663411" fill="#129679" opacity=".43" rx=".6" />
            <line x1="124.39" x2="124.39" y1="133.1291934402816" y2="154.62327505557505" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="121.34" width="6.1" y="144.205" height="4.912367924843778" rx=".45" fill="#d85249" />
            <rect x="121.29" width="6.2" y="299.08214611835524" height="19.91785388164474" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="134.88" x2="134.88" y1="127.35236982126325" y2="175.56622522526303" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="131.82999999999998" width="6.1" y="145.55783844880398" height="15.972161551196024" rx=".45" fill="#129679" />
            <rect x="131.78" width="6.2" y="285.7658827819774" height="33.234117218022604" fill="#129679" opacity=".43" rx=".6" />
            <line x1="145.37" x2="145.37" y1="156.27978041763396" y2="178.44067921808147" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="142.32" width="6.1" y="168.46" height="1.8" rx=".45" fill="#d85249" />
            <rect x="142.27" width="6.2" y="300.3466354563104" height="18.653364543689598" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="155.86" x2="155.86" y1="136.18177472762227" y2="165.88884770113725" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="152.81" width="6.1" y="153.445" height="8.881685333200778" rx=".45" fill="#d85249" />
            <rect x="152.76000000000002" width="6.2" y="291.8727616388053" height="27.127238361194735" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="166.35" x2="166.35" y1="155.67142950480334" y2="178.39226326272802" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="163.29999999999998" width="6.1" y="160.8032387009" height="3.036761299099993" rx=".45" fill="#129679" />
            <rect x="163.25" width="6.2" y="299.89325439525595" height="19.106745604744063" fill="#129679" opacity=".43" rx=".6" />
            <line x1="176.84" x2="176.84" y1="139.3663597478871" y2="162.3258842438408" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="173.79" width="6.1" y="147.67000000000002" height="9.404087342738677" rx=".45" fill="#d85249" />
            <rect x="173.74" width="6.2" y="304.39232530274194" height="14.607674697258052" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="187.33" x2="187.33" y1="120.7053836785936" y2="154.42568314107731" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="184.28" width="6.1" y="131.5" height="13.659109118755339" rx=".45" fill="#d85249" />
            <rect x="184.23000000000002" width="6.2" y="285.2207704849318" height="33.779229515068195" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="197.82" x2="197.82" y1="120.6897474882175" y2="165.81937366683198" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="194.76999999999998" width="6.1" y="136.9672080318262" height="16.47779196817379" rx=".45" fill="#129679" />
            <rect x="194.72" width="6.2" y="288.8805030153368" height="30.11949698466319" fill="#129679" opacity=".43" rx=".6" />
            <line x1="208.31" x2="208.31" y1="141.81716196993568" y2="167.47770094709125" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="205.26" width="6.1" y="152.29" height="8.648866994490305" rx=".45" fill="#d85249" />
            <rect x="205.21" width="6.2" y="293.2773689294164" height="25.722631070583596" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="218.8" x2="218.8" y1="133.96842505504787" y2="194.1261593238763" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="215.75" width="6.1" y="144.91898381630185" height="31.62601618369817" rx=".45" fill="#129679" />
            <rect x="215.70000000000002" width="6.2" y="276.5962064269567" height="42.40379357304328" fill="#129679" opacity=".43" rx=".6" />
            <line x1="229.29" x2="229.29" y1="152.1824083159987" y2="202.63688782005974" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="226.23999999999998" width="6.1" y="169.45425854973283" height="19.795741450267172" rx=".45" fill="#129679" />
            <rect x="226.19" width="6.2" y="298.59448348836906" height="20.405516511630907" fill="#129679" opacity=".43" rx=".6" />
            <line x1="239.78" x2="239.78" y1="176.21495743789106" y2="215.69629660238633" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="236.73" width="6.1" y="185.72117694323856" height="23.16382305676143" rx=".45" fill="#129679" />
            <rect x="236.68" width="6.2" y="285.33705100663184" height="33.66294899336815" fill="#129679" opacity=".43" rx=".6" />
            <line x1="250.27" x2="250.27" y1="186.74124149811334" y2="225.7136639415234" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="247.22" width="6.1" y="196.18" height="15.399451974847153" rx=".45" fill="#d85249" />
            <rect x="247.17000000000002" width="6.2" y="291.83161233202264" height="27.16838766797738" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="260.76" x2="260.76" y1="170.3893841587545" y2="221.81379350927557" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="257.71" width="6.1" y="186.25296890160186" height="27.252031098398135" rx=".45" fill="#129679" />
            <rect x="257.65999999999997" width="6.2" y="279.05627394318674" height="39.94372605681326" fill="#129679" opacity=".43" rx=".6" />
            <line x1="271.25" x2="271.25" y1="193.5768306391912" y2="219.8820066558411" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="268.2" width="6.1" y="211.195" height="1.8" rx=".45" fill="#d85249" />
            <rect x="268.15" width="6.2" y="294.2941687717562" height="24.705831228243838" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="281.74" x2="281.74" y1="190.08136113043383" y2="238.1678039499095" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="278.69" width="6.1" y="203.22510259304985" height="18.36489740695015" rx=".45" fill="#129679" />
            <rect x="278.64" width="6.2" y="286.0306468173633" height="32.96935318263672" fill="#129679" opacity=".43" rx=".6" />
            <line x1="292.23" x2="292.23" y1="183.45724203261756" y2="244.8298833807167" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="289.18" width="6.1" y="193.87" height="33.166662447084605" rx=".45" fill="#d85249" />
            <rect x="289.13" width="6.2" y="287.04513962924517" height="31.95486037075481" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="302.72" x2="302.72" y1="174.77264926263388" y2="206.38605765220896" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="299.67" width="6.1" y="190.405" height="5.137192454939338" rx=".45" fill="#d85249" />
            <rect x="299.62" width="6.2" y="298.43077881327457" height="20.56922118672544" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="313.21" x2="313.21" y1="169.56344262217488" y2="202.06334173144933" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="310.15999999999997" width="6.1" y="180.01" height="6.76342975414525" rx=".45" fill="#d85249" />
            <rect x="310.10999999999996" width="6.2" y="303.4317334345979" height="15.568266565402073" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="323.7" x2="323.7" y1="172.0254955235462" y2="203.51201178652198" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="320.65" width="6.1" y="180.33695633940889" height="6.603043660591112" rx=".45" fill="#129679" />
            <rect x="320.59999999999997" width="6.2" y="301.45367215266305" height="17.54632784733696" fill="#129679" opacity=".43" rx=".6" />
            <line x1="334.19" x2="334.19" y1="163.89671023860032" y2="209.39232940482975" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="331.14" width="6.1" y="174.235" height="22.70624584361397" rx=".45" fill="#d85249" />
            <rect x="331.09" width="6.2" y="287.7511236149319" height="31.248876385068144" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="344.68" x2="344.68" y1="149.3588806746563" y2="181.51950532361437" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="341.63" width="6.1" y="161.53" height="13.95195490337943" rx=".45" fill="#d85249" />
            <rect x="341.58" width="6.2" y="292.23383564139624" height="26.76616435860374" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="355.17" x2="355.17" y1="145.58406182282616" y2="182.22738798646722" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="352.12" width="6.1" y="156.6910783832051" height="21.008921616794908" rx=".45" fill="#129679" />
            <rect x="352.07" width="6.2" y="295.3341653753622" height="23.66583462463781" fill="#129679" opacity=".43" rx=".6" />
            <line x1="365.66" x2="365.66" y1="142.8121440206417" y2="193.09098489284014" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="362.61" width="6.1" y="148.82500000000002" height="26.750442247925292" rx=".45" fill="#d85249" />
            <rect x="362.56" width="6.2" y="287.44361466785773" height="31.556385332142252" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="376.15000000000003" x2="376.15000000000003" y1="125.40072680629392" y2="159.11070887128525" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="373.1" width="6.1" y="130.345" height="12.981036318833475" rx=".45" fill="#d85249" />
            <rect x="373.05" width="6.2" y="285.3181968493884" height="33.68180315061159" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="386.64" x2="386.64" y1="129.488803557481" y2="148.3301393303649" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="383.59" width="6.1" y="139.54717685869025" height="1.8" rx=".45" fill="#129679" />
            <rect x="383.53999999999996" width="6.2" y="301.57255980286504" height="17.42744019713495" fill="#129679" opacity=".43" rx=".6" />
            <line x1="397.13" x2="397.13" y1="92.96979776938905" y2="141.74201199281526" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="394.08" width="6.1" y="109.555" height="27.77310728967325" rx=".45" fill="#d85249" />
            <rect x="394.03" width="6.2" y="291.9586770068797" height="27.04132299312026" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="407.62" x2="407.62" y1="92.48812087517979" y2="124.01212523799892" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="404.57" width="6.1" y="100.315" height="13.359591014779099" rx=".45" fill="#d85249" />
            <rect x="404.52" width="6.2" y="289.4161936890254" height="29.583806310974587" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="418.11" x2="418.11" y1="85.39328726236408" y2="121.06791750058558" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="415.06" width="6.1" y="96.43350995881664" height="16.586490041183353" rx=".45" fill="#129679" />
            <rect x="415.01" width="6.2" y="285.3463645457767" height="33.65363545422331" fill="#129679" opacity=".43" rx=".6" />
            <line x1="428.6" x2="428.6" y1="116.59803298778274" y2="131.34377885101713" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="425.55" width="6.1" y="122.44394413670739" height="4.436055863292609" rx=".45" fill="#129679" />
            <rect x="425.5" width="6.2" y="290.4172483084183" height="28.582751691581667" fill="#129679" opacity=".43" rx=".6" />
            <line x1="439.09000000000003" x2="439.09000000000003" y1="89.89043420101785" y2="145.3138266006461" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="436.04" width="6.1" y="104.935" height="28.566416224488023" rx=".45" fill="#d85249" />
            <rect x="435.99" width="6.2" y="282.5505662317813" height="36.44943376821867" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="449.58" x2="449.58" y1="71.37320769473041" y2="109.92147409271423" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="446.53" width="6.1" y="86.455" height="16.618172837161936" rx=".45" fill="#d85249" />
            <rect x="446.47999999999996" width="6.2" y="299.49835506636055" height="19.50164493363947" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="460.07" x2="460.07" y1="64.1029675384174" y2="105.95657001034569" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="457.02" width="6.1" y="76.06" height="18.416937141791237" rx=".45" fill="#d85249" />
            <rect x="456.96999999999997" width="6.2" y="297.23526479628913" height="21.764735203710845" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="470.56" x2="470.56" y1="66.3323818376573" y2="108.25688756727544" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="467.51" width="6.1" y="76.66016382276871" height="15.569836177231295" rx=".45" fill="#129679" />
            <rect x="467.46" width="6.2" y="299.629789045746" height="19.37021095425398" fill="#129679" opacity=".43" rx=".6" />
            <line x1="481.05" x2="481.05" y1="73.50824809909471" y2="122.25723614113143" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="478" width="6.1" y="87.29932040226896" height="24.565679597731048" rx=".45" fill="#129679" />
            <rect x="477.95" width="6.2" y="278.86470181490245" height="40.13529818509753" fill="#129679" opacity=".43" rx=".6" />
            <line x1="491.54" x2="491.54" y1="97.38735639142887" y2="126.77029755823344" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="488.49" width="6.1" y="106.07874719412733" height="15.026252805872673" rx=".45" fill="#129679" />
            <rect x="488.44" width="6.2" y="285.86432524465874" height="33.13567475534125" fill="#129679" opacity=".43" rx=".6" />
            <line x1="502.03000000000003" x2="502.03000000000003" y1="97.63526321914163" y2="136.64235671114153" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="498.98" width="6.1" y="113.02729971182605" height="12.697700288173962" rx=".45" fill="#129679" />
            <rect x="498.93" width="6.2" y="289.384966456061" height="29.615033543938953" fill="#129679" opacity=".43" rx=".6" />
            <line x1="512.52" x2="512.52" y1="103.77461794137689" y2="149.19679668519188" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="509.46999999999997" width="6.1" y="117.64" height="18.48550129294283" rx=".45" fill="#d85249" />
            <rect x="509.41999999999996" width="6.2" y="285.97887455526194" height="33.02112544473806" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="523.01" x2="523.01" y1="110.03784944653157" y2="143.79103180606484" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="519.96" width="6.1" y="123.25218757889276" height="3.6278124211072367" rx=".45" fill="#129679" />
            <rect x="519.91" width="6.2" y="294.4931060184704" height="24.50689398152956" fill="#129679" opacity=".43" rx=".6" />
            <line x1="533.5" x2="533.5" y1="114.3684382788901" y2="154.56941742485813" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="530.45" width="6.1" y="122.61032733328982" height="13.509672666710188" rx=".45" fill="#129679" />
            <rect x="530.4" width="6.2" y="289.065609833347" height="29.934390166652975" fill="#129679" opacity=".43" rx=".6" />
            <line x1="543.99" x2="543.99" y1="110.64721765914052" y2="157.0526104511113" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="540.94" width="6.1" y="126.60364013731675" height="23.376359862683245" rx=".45" fill="#129679" />
            <rect x="540.89" width="6.2" y="294.19839444566816" height="24.801605554331818" fill="#129679" opacity=".43" rx=".6" />
            <line x1="554.48" x2="554.48" y1="120.809352442638" y2="145.65495094402544" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="551.4300000000001" width="6.1" y="138.43" height="2.466447639651534" rx=".45" fill="#d85249" />
            <rect x="551.38" width="6.2" y="293.3602588894362" height="25.639741110563826" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="564.97" x2="564.97" y1="131.6838464041067" y2="162.1659044622763" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="561.9200000000001" width="6.1" y="145.36" height="1.8" rx=".45" fill="#d85249" />
            <rect x="561.87" width="6.2" y="305.79114877338185" height="13.208851226618158" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="575.46" x2="575.46" y1="125.28997086718756" y2="174.6724920658021" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="572.4100000000001" width="6.1" y="142.49727719681874" height="22.49772280318126" rx=".45" fill="#129679" />
            <rect x="572.36" width="6.2" y="280.88995001181473" height="38.11004998818525" fill="#129679" opacity=".43" rx=".6" />
            <line x1="585.95" x2="585.95" y1="158.57788846727354" y2="187.43447599496423" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="582.9000000000001" width="6.1" y="172.70998577446534" height="8.455014225534654" rx=".45" fill="#129679" />
            <rect x="582.85" width="6.2" y="302.4800802785763" height="16.51991972142371" fill="#129679" opacity=".43" rx=".6" />
            <line x1="596.44" x2="596.44" y1="158.7034058178667" y2="193.9322364410087" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="593.3900000000001" width="6.1" y="167.305" height="13.658740017206497" rx=".45" fill="#d85249" />
            <rect x="593.34" width="6.2" y="289.9565186168549" height="29.0434813831451" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="606.9300000000001" x2="606.9300000000001" y1="150.2423804002509" y2="181.02077963312095" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="603.8800000000001" width="6.1" y="164.995" height="1.8" rx=".45" fill="#d85249" />
            <rect x="603.83" width="6.2" y="298.3886789210549" height="20.61132107894508" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="617.42" x2="617.42" y1="149.27996912351443" y2="177.5666597941626" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="614.37" width="6.1" y="160.3737887583089" height="9.241211241691104" rx=".45" fill="#129679" />
            <rect x="614.3199999999999" width="6.2" y="302.96816754126274" height="16.031832458737274" fill="#129679" opacity=".43" rx=".6" />
            <line x1="627.91" x2="627.91" y1="141.87555406538354" y2="179.677811885484" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="624.86" width="6.1" y="149.98" height="23.959907589916327" rx=".45" fill="#d85249" />
            <rect x="624.81" width="6.2" y="293.86055790880306" height="25.13944209119694" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="638.4" x2="638.4" y1="140.79690101969936" y2="169.05269364754287" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="635.35" width="6.1" y="151.135" height="8.673068016684965" rx=".45" fill="#d85249" />
            <rect x="635.3" width="6.2" y="298.29165331416476" height="20.70834668583524" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="648.89" x2="648.89" y1="125.63228811625832" y2="166.4050194905031" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="645.84" width="6.1" y="141.89499999999998" height="19.776372098042373" rx=".45" fill="#d85249" />
            <rect x="645.79" width="6.2" y="298.2720439177261" height="20.727956082273945" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="659.38" x2="659.38" y1="142.95549044443345" y2="166.07718058107253" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="656.33" width="6.1" y="146.51500000000001" height="4.249963401447474" rx=".45" fill="#d85249" />
            <rect x="656.28" width="6.2" y="305.4571684728491" height="13.542831527150883" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="669.87" x2="669.87" y1="133.72999463602605" y2="156.030168062552" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="666.82" width="6.1" y="142.81899999999996" height="6.512942263092356" rx=".45" fill="#d85249" />
            <rect x="666.77" width="6.2" y="305.03084171791556" height="13.969158282084432" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="680.36" x2="680.36" y1="115.22884908093025" y2="169.05284231521966" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="677.3100000000001" width="6.1" y="129.19" height="23.80931014611366" rx=".45" fill="#d85249" />
            <rect x="677.26" width="6.2" y="280.0793730383092" height="38.920626961690814" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="690.85" x2="690.85" y1="91.57888006367153" y2="150.6486885643213" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="687.8000000000001" width="6.1" y="103.78" height="32.10586955223641" rx=".45" fill="#d85249" />
            <rect x="687.75" width="6.2" y="288.95209228901865" height="30.04790771098134" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="701.34" x2="701.34" y1="78.3228997860908" y2="123.6396418364786" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="698.2900000000001" width="6.1" y="96.55682193995004" height="15.308178060049968" rx=".45" fill="#129679" />
            <rect x="698.24" width="6.2" y="295.0967475998416" height="23.903252400158422" fill="#129679" opacity=".43" rx=".6" />
            <line x1="711.83" x2="711.83" y1="77.27269225155032" y2="113.51583442006907" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="708.7800000000001" width="6.1" y="87.61" height="14.944442500279237" rx=".45" fill="#d85249" />
            <rect x="708.73" width="6.2" y="300.86864455374314" height="18.13135544625689" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="722.32" x2="722.32" y1="78.02380339451568" y2="87.80275491353392" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="719.2700000000001" width="6.1" y="84.02332756047288" height="1.8" rx=".45" fill="#129679" />
            <rect x="719.22" width="6.2" y="296.85581023585104" height="22.144189764148976" fill="#129679" opacity=".43" rx=".6" />
            <line x1="732.8100000000001" x2="732.8100000000001" y1="52.41348802975241" y2="104.79862797839516" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="729.7600000000001" width="6.1" y="70.285" height="17.676939265178845" rx=".45" fill="#d85249" />
            <rect x="729.71" width="6.2" y="290.3483832936767" height="28.65161670632327" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="743.3000000000001" x2="743.3000000000001" y1="59.820310226251635" y2="93.48637749602926" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="740.2500000000001" width="6.1" y="65.39087018796182" height="11.82412981203818" rx=".45" fill="#129679" />
            <rect x="740.2" width="6.2" y="289.72556053216607" height="29.274439467833936" fill="#129679" opacity=".43" rx=".6" />
            <line x1="753.79" x2="753.79" y1="38.888917964632896" y2="102.81212649761761" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="750.74" width="6.1" y="52.96" height="33.031323579605534" rx=".45" fill="#d85249" />
            <rect x="750.6899999999999" width="6.2" y="277.6454502468189" height="41.354549753181104" fill="#d85249" opacity=".43" rx=".6" />
            <line x1="764.28" x2="764.28" y1="46.33578751030787" y2="69.84042365736619" stroke="#129679" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="761.23" width="6.1" y="56.510384690569595" height="4.315165309430341" rx=".45" fill="#129679" />
            <rect x="761.18" width="6.2" y="303.8824828501526" height="15.117517149847398" fill="#129679" opacity=".43" rx=".6" />
            <line x1="774.77" x2="774.77" y1="30.876400000000125" y2="61.27600000000005" stroke="#d85249" strokeWidth="1.25" strokeDasharray="0" />
            <rect x="771.72" width="6.1" y="40.139500000000105" height="12.13904999999999" rx=".45" fill="#d85249" />
            <rect x="771.67" width="6.2" y="279.76" height="39.24" fill="#d85249" opacity=".43" rx=".6" />
            <path d="M9,191.56 L19.490000000000002,192.48399999999995 L29.98,189.48100000000005 L40.47,188.5570000000001 L50.96,184.1679999999999 L61.45,181.8579999999999 L71.94,175.62100000000007 L82.43,165.4570000000001 L92.92,155.755 L103.41,147.43899999999996 L113.9,140.2779999999999 L124.39,136.8129999999999 L134.88,142.5879999999999 L145.37,148.13200000000012 L155.86,153.445 L166.35,158.29600000000005 L176.84,158.98899999999995 L187.33,152.9829999999999 L197.82,149.98 L208.31,149.74899999999994 L218.8,152.29 L229.29,160.60600000000005 L239.78,176.08299999999988 L250.27,184.63 L260.76,196.8729999999999 L271.25,203.8029999999999 L281.74,210.27100000000004 L292.23,207.2679999999999 L302.72,206.1129999999999 L313.21,199.41399999999996 L323.7,194.5629999999999 L334.19,185.0920000000001 L344.68,178.62399999999994 L355.17,176.08299999999988 L365.66,169.84600000000006 L376.15000000000003,158.5270000000001 L386.64,151.8279999999999 L397.13,141.43299999999988 L407.62,125.95600000000006 L418.11,118.795 L428.6,118.1020000000001 L439.09000000000003,110.94100000000006 L449.58,106.32100000000005 L460.07,101.47 L470.56,97.31200000000011 L481.05,94.30899999999995 L491.54,97.54299999999989 L502.03000000000003,105.3970000000001 L512.52,113.7129999999999 L523.01,120.6429999999999 L533.5,125.49399999999994 L543.99,131.26899999999995 L554.48,133.81 L564.97,139.35399999999996 L575.46,146.97700000000012 L585.95,155.98600000000005 L596.44,159.45100000000005 L606.9300000000001,164.76399999999995 L617.42,169.615 L627.91,166.6120000000001 L638.4,160.60600000000005 L648.89,155.52399999999994 L659.38,151.8279999999999 L669.87,146.46880000000004 L680.36,142.31080000000014 L690.85,132.83980000000008 L701.34,126.83380000000004 L711.83,115.05279999999999 L722.32,103.3179999999999 L732.8100000000001,91.5370000000001 L743.3000000000001,86.22399999999995 L753.79,74.4429999999999 L764.28,69.08610999999999 L774.77,60.28500999999985" stroke="#9562d6" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M9,194.6207500000001 L19.490000000000002,193.58125 L29.98,191.7332500000001 L40.47,190.28950000000012 L50.96,188.61475000000004 L61.45,188.15274999999994 L71.94,186.59350000000006 L82.43,184.11024999999995 L92.92,181.45375 L103.41,177.5845000000001 L113.9,174.58149999999995 L124.39,172.56024999999994 L134.88,171.28975000000005 L145.37,169.78825000000012 L155.86,168.46 L166.35,167.9979999999999 L176.84,165.9767499999999 L187.33,162.62725000000006 L197.82,160.60600000000005 L208.31,158.70024999999995 L218.8,158.1804999999999 L229.29,158.00725000000006 L239.78,159.27774999999994 L250.27,159.6242499999999 L260.76,161.87649999999996 L271.25,163.6667499999999 L281.74,166.66975000000005 L292.23,169.7304999999999 L302.72,172.21375 L313.21,174.87024999999994 L323.7,177.2379999999999 L334.19,178.7395000000001 L344.68,178.7395000000001 L355.17,179.20149999999995 L365.66,178.9704999999999 L376.15000000000003,177.2957500000001 L386.64,176.9492499999999 L397.13,175.85200000000012 L407.62,173.1954999999999 L418.11,171.2320000000001 L428.6,168.74875 L439.09000000000003,164.5329999999999 L449.58,158.41149999999996 L460.07,152.4054999999999 L470.56,146.3417499999999 L481.05,141.37524999999994 L491.54,136.35100000000006 L502.03000000000003,132.94375000000002 L512.52,129.30549999999988 L523.01,126.64899999999994 L533.5,124.10799999999989 L543.99,122.89524999999995 L554.48,121.74024999999995 L564.97,120.12325000000011 L575.46,120.9317499999999 L585.95,123.47274999999995 L596.44,124.80100000000006 L606.9300000000001,127.5729999999999 L617.42,131.0379999999999 L627.91,132.88600000000005 L638.4,134.09875 L648.89,135.9467499999999 L659.38,138.94975000000005 L669.87,142.28769999999992 L680.36,144.13570000000007 L690.85,143.7314499999999 L701.34,143.26945000000006 L711.83,141.36369999999997 L722.32,139.68894999999992 L732.8100000000001,136.85919999999987 L743.3000000000001,133.91394999999991 L753.79,129.06294999999986 L764.28,125.18272750000008 L774.77,119.92170250000001" stroke="#eb9d4d" strokeWidth="1.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
            <line x1="778.77" x2="792" y1="40.139500000000105" y2="40.139500000000105" stroke="#da544b" strokeWidth="1" strokeDasharray="3 2" />
            <rect x="792" y="29.139500000000105" height="22" width="65" rx="4" fill="#d9574a" />
            <text x="824" y="44.139500000000105" fill="white" textAnchor="middle" fontWeight="600" fontSize="12.3">1,439.10</text>
            <line x1="711.83" x2="711.83" y1="120.51583442006907" y2="234" stroke="#b399da" strokeWidth="1" strokeDasharray="2 4" />
            <g data-market-event="行业调研">
              <circle cx="711.83" cy="245" r="10.5" fill="#f4edff" stroke="#b28be5" />
              <text x="711.83" y="249" fill="#7642bf" textAnchor="middle" fontWeight="650" fontSize="12">1</text>
            </g>
            <line x1="764.28" x2="764.28" y1="76.84042365736619" y2="234" stroke="#b399da" strokeWidth="1" strokeDasharray="2 4" />
            <g data-market-event="公司公告">
              <circle cx="764.28" cy="245" r="10.5" fill="#f4edff" stroke="#b28be5" />
              <text x="764.28" y="249" fill="#7642bf" textAnchor="middle" fontWeight="650" fontSize="12">2</text>
            </g>
          </svg>
          <div className="row floatbar">
            <Gem size={19} />
            <b>已选 11 个交易日</b>
            <span className="sep" />
            <span>10.19 – 11.02</span>
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
        </div>
        <div className="evBody">
          <div className="row panelhead">
            <b>区间事件</b>
            <span className="space" />
            <span className="act"><div className="row sym"><ListFilter className="ico" size={15} strokeWidth={1.7} />只看公告</div></span>
          </div>
          <div className="row evRow">
            <span className="cite">1</span>
            <span className="small">10.23</span>
            <span className="tag">行业调研</span>
            <span className="eventword">渠道调研更新，部分地区批价出现波动</span>
            <span className="space" />
            <span className="small mt">行业资料</span>
            <ChevronRight className="ico" size={15} strokeWidth={1.7} />
          </div>
          <div className="row evRow">
            <span className="cite">2</span>
            <span className="small">10.30</span>
            <span className="tag lav">公司公告</span>
            <span className="eventword">贵州茅台披露 2026 年第三季度报告</span>
            <span className="space" />
            <span className="small mt">收盘后</span>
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
      <div className="col onchat kchat">
        <div className="row selectedperiod"><ScanLine className="ico" size={16} strokeWidth={1.7} />贵州茅台 · 10.19 – 11.02</div>
        <div className="bubble">这段上涨和三季报有关吗？</div>
        <div className="row bot"><Gem size={23} /><b>研迹</b></div>
        <div className="response">
          <div className="para">大部分涨幅出现在三季报披露前。<span className="cite">2</span></div>
          <div className="para">10 月 19 日至 30 日，股价从 1,350.20 元涨至 1,421.19 元。公司在 30 日收盘后披露三季报。</div>
        </div>
        <div className="movechart">
          <div className="row revheading"><b>按披露时间拆分</b><span className="space" /><ChartColumn className="ico dim" size={16} strokeWidth={1.7} /></div>
          <div className="row perrow"><span>10.19 – 10.30</span><span className="space" /><b>+5.26%</b></div>
          <div className="bars"><div className="perf" style={{ width: "88%" }} /></div>
          <div className="row perrow"><span>11.02</span><span className="space" /><b>+1.26%</b></div>
          <div className="bars"><div className="perf warm" style={{ width: "21%" }} /></div>
          <span className="small mt">按收盘价计算，分段涨幅不直接相加。</span>
        </div>
        <div className="response"><div className="para">下一个交易日上涨 1.26%。仅凭这个先后顺序，无法确认财报对股价的影响。</div></div>
        <div className="row miniActions">
          <Copy className="ico" size={15} strokeWidth={1.7} />
          <ThumbsUp className="ico" size={15} strokeWidth={1.7} />
          <ThumbsDown className="ico" size={15} strokeWidth={1.7} />
          <RotateCw className="ico" size={15} strokeWidth={1.7} />
        </div>
        <span className="space" />
        <div className="row pick">和同期白酒指数对比<span className="space" /><ChartSpline className="ico mt" size={15} strokeWidth={1.7} /></div>
      </div>
      <div className="col askfoot">
        <div className="askbox">
          <div className="row askctx">
            <AtSign className="ico" size={14} strokeWidth={1.7} />
            贵州茅台 · 已选区间
            <X className="ico" size={16} strokeWidth={1.7} />
          </div>
          <div className="asktxt">继续追问这段行情…</div>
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
