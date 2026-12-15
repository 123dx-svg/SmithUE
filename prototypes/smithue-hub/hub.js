'use strict';

const $ = selector => document.querySelector(selector);
const paths = {
  repo:'M5 20V5a2 2 0 0 1 2-2h12v14H7a2 2 0 0 0 0 4h12v-4 M10 7h5',
  branch:'M6 3v12 M6 16q0-6 6-6t6-3 M9 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0 M21 5a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0 M15 15l6 6',
  right:'M9 6l6 6-6 6', down:'M6 9l6 6 6-6', close:'M6 6l12 12M18 6 6 18',
  reset:'M3 4v6h6 M3 10a9 9 0 1 1 2 8',
  inbox:'M2 14l5-10h10l5 10v6H2z M2 14h6l2 3h4l2-3h6',
  activity:'M2 12h5l3-9 4 18 3-9h5',
  trend:'M2 17l8-8 4 4 8-8 M15 5h7v7',
  clock:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 6v6l4 2',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 16v-5 M12 7.5v.3',
  warn:'M10 4Q12 1 14 4l8 15q1 2-2 2H4q-3 0-2-2z M12 9v5 M12 17v.2',
  nodes:'M2 3h7v6H2z M15 15h7v6h-7z M9 6h6q3 0 3 3v6 M5 9v6q0 3 3 3h7',
  layers:'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  wave:'M3 10v4 M7 6v12 M12 3v18 M17 7v10 M21 10v4',
  check:'M4 12l5 5L20 6'
};
const icon = key => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[key]}"/></svg>`;
document.querySelectorAll('[data-icon]').forEach(el => el.replaceWith(...new DOMParser()
  .parseFromString(icon(el.dataset.icon),'text/html').body.children));


// Local fixtures only. Counts represent deduplicated, completed live calls.
const verified = '已验证', review = '待复验', unknown = '未验证', blocked = '不兼容';
const colors = {[verified]:'mint',[review]:'amber',[unknown]:'gray',[blocked]:'pink'};
function sample(status, lastWeek = [], reason = '', failures = [], seed = 0) {
  const previous = Array.from({length:23}, (_,i) =>
    !seed ? 0 : Math.floor(seed * (1 + Math.sin(i*3.7+seed)*.5 + Math.cos(i*2.4)*.4)));
  const days = previous.concat(lastWeek.length ? lastWeek : Array(7).fill(0)).map((total,i) => ({
    total, failed: i < 23 ? Math.floor(total/10) : failures[i-23] || 0
  }));
  return {status, days, reason:reason || '最近一次正式运行通过了全部验收检查。'};
}
const untested = sample(unknown, [], '该版本通过文件校验，尚无当前引擎的验收记录。');
const unsupported = sample(blocked, [], '工作流依赖 UE 5.8 专属工具，当前引擎无法通过运行前检查。');
const live = location.protocol !== 'file:';
let snapshot;
const escapeText = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
let workflows = live ? [] : [
  ['蓝图依赖分析','bp-dependencies','1.4.2','按引用方向检查蓝图循环依赖。',
    sample(verified,[12,18,10,20,16,25,19],'',[0,1,0,0,1,0,0],13),
    sample(verified,[9,12,14,8,5,10,9],'',[1,0,0,0,0,0,0],7)],
  ['静态网格体 LOD 检查','mesh-lod','2.1.0','列出缺少 LOD 或屏幕尺寸配置异常的网格体。',
    sample(verified,[6,10,5,11,7,18,11],'',[1,0,0,1,0,0,0],7),
    sample(review,[8,12,5,6,10,3,4],'最近一次检查缺少模型层级输出，需要复核工具返回值。',[0,0,1,0,0,1,1],4)],
  ['道具蓝图组件盘点','prop-inventory','1.0.0','扫描道具目录，读取样例蓝图组件并检查输出是否为空。',
    sample(verified,[5,6,4,7,5,8,0],'',[],4),
    sample(verified,[16,19,12,15,20,22,25],'',[],14)],
  ['角色碰撞通道审查','collision-review','1.2.3','对照角色预设，列出被覆盖的自定义通道。',
    sample(review,[0,3,2,4,2,1,0],'最近一次执行未能读取继承组件的碰撞响应，已停止后续检查。',[0,0,0,1,0,1,0],2),
    sample(verified,[2,4,5,6,0,3,4],'',[],3)],
  ['材质实例参数比对','material-diff','1.0.1','对比父材质参数和实例覆盖值。',untested,
    sample(verified,[],'最近一次验收已通过，近 7 天无调用。',[],3)],
  ['PCG 图表巡检','pcg-audit','1.1.0','检查生成图中的节点配置与输出。',unsupported,
    sample(verified,[1,3,0,0,2,4,5],'',[],2)],
  ['场景性能追踪','insights-review','1.0.0','分析性能跟踪中耗时较长的区段。',unsupported,untested]
].map(([name,slug,version,desc,v52,v58],id)=>({
  id,name,file:slug+'.workflow.json',version,desc,'5.2':v52,'5.8':v58
}));

const query = new URLSearchParams(location.search);
let engine = query.get('engine') === '5.8' ? '5.8' : '5.2';
let period = 7;
let descending = true;
const dateLabel = i => live ? snapshot?.dates[i] : i<15 ? '11/'+(16+i) : '12/'+String(i-14).padStart(2,'0');
const percentage = ({total,failed,pending=0})=>total>pending ? ((total-pending-failed)/(total-pending)*100).toFixed(1)+'%' : '—';
const sum = days => days.reduce((acc,d)=>({total:acc.total+d.total, failed:acc.failed+d.failed,pending:acc.pending+(d.pending||0)}),{total:0,failed:0,pending:0});
const badge = status => `<span class="badge ${colors[status]}">${status}</span>`;
function summarize(w) {
  const {days,status,reason} = w[engine];
  const last = days.findLastIndex(day=>day.total>0);
  return {...w,...sum(days.slice(-period)),status,reason,last:w[engine].last ?? (last<0?'—':dateLabel(last))};
}

function overview() {
  document.querySelectorAll('[data-engine]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.engine===engine));
  document.querySelectorAll('[data-days]').forEach(b=>b.setAttribute('aria-pressed',Number(b.dataset.days)===period));
  const days = Array.from({length:period},(_,i)=>sum(workflows.map(w=>w[engine].days[30-period+i])));
  const totals = sum(days);
  const peak = Math.max(1,...days.map(day=>day.total));
  $('#calls').innerHTML = `<strong>${totals.total}</strong> 次　<span>日均 ${(totals.total/period).toFixed(1)} 次</span>`;
  $('#bars').innerHTML = days.map(({total,failed,pending},i)=>{
    const label = `${dateLabel(i+30-period)} · 成功 ${total-pending-failed} · 失败 ${failed} · 其他 ${pending}`;
    return `<div class="bar" tabindex="0" aria-label="${label}" data-label="${label}" style="--align:${i/(period-1)*100}%">
      <i style="height:${failed/peak*100}%"></i><i style="height:${(total-pending-failed)/peak*100}%"></i>${pending?`<i style="background:#94a5be;height:${pending/peak*100}%"></i>`:""}</div>`;
  }).join('');
  $('#dates').innerHTML = days.map((_,i)=>`<span>${period===7 || i%6===0 || i===29 ? dateLabel(30-period+i):''}</span>`).join('');
  $('#success').innerHTML = `<div class="ring" style="--rate:${totals.total===totals.pending?'0%':percentage(totals)}"><strong>${percentage(totals)}</strong></div>
    <div class="pair"><span>成功 <b>${totals.total-totals.pending-totals.failed}</b></span><span>失败 <b>${totals.failed}</b></span></div>`;
  const counts = Object.keys(colors).map(status=>({status,count:workflows.filter(w=>w[engine].status===status).length}));
  $('#coverage').innerHTML = `<div><strong>${counts[0].count}</strong> / ${workflows.length} 已验证</div>
    <div class="track">${counts.map(({status,count})=>count?`<i class="${colors[status]}" style="flex:${count}"></i>`:'').join('')}</div>
    <div class="breakdown">${counts.map(({status,count})=>`<span><i class="${colors[status]}"></i>${status}<b>${count}</b></span>`).join('')}</div>`;
  table();
}

function table() {
  const text = $('#search').value.trim().toLowerCase();
  const status = $('#status').value;
  const rows = workflows.map(summarize)
    .filter(w=>(!status || w.status===status) && (w.name+' '+w.file).toLowerCase().includes(text))
    .sort((a,b)=>descending ? b.total-a.total : a.total-b.total);
  $('#count').textContent = rows.length+' / '+workflows.length;
  $('#empty').hidden = rows.length>0;
  $('#rows').innerHTML = rows.map(w=>`<tr data-id="${w.id}">
    <td><button class="name"><span class="tile t${w.id%4}">${icon(['nodes','layers','inbox','activity'][w.id%4])}</span>${escapeText(w.name)} <code>v${w.version}</code></button></td>
    <td>${badge(w.status)}</td><td><b>${w.total}</b></td><td>${(w.total/period).toFixed(1)}</td>
    <td>${percentage(w)}</td><td>${w.last}</td><td>${icon('right')}</td></tr>`).join('');
}
document.querySelectorAll('[data-engine]').forEach(b=>b.onclick=()=>{engine=b.dataset.engine; overview();});
document.querySelectorAll('[data-days]').forEach(b=>b.onclick=()=>{period=Number(b.dataset.days); overview();});
$('#search').oninput = $('#status').onchange = table;
$('#clear').onclick = () => {
  $('#search').value = $('#status').value = '';
  table();
  $('#search').focus();
};
$('#sort').onclick = () => {
  descending = !descending;
  $('#sort').textContent = '调用次数 '+(descending?'↓':'↑');
  $('#sort').parentElement.setAttribute('aria-sort',descending?'descending':'ascending');
  table();
};

const dialog = $('dialog');
let origin;
function preview(category,title,fields,source=document.activeElement) {
  origin = source;
  $('#category').textContent = category;
  $('#title').textContent = title;
  $('#content').innerHTML = '<dl>'+fields.map(([k,v])=>`<dt>${k}</dt><dd>${v}</dd>`).join('')+'</dl>';
  dialog.showModal();
  dialog.scrollTop = 0;
}
$('#close').onclick = $('#back').onclick = () => dialog.close();
dialog.onclose = () => origin?.focus({preventScroll:true});
dialog.onclick = e => {
  if (e.target!==dialog) return;
  const r=dialog.getBoundingClientRect();
  if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) dialog.close();
};
$('#rows').onclick = e => {
  const tr=e.target.closest('tr');
  if (!tr) return;
  const w=summarize(workflows[tr.dataset.id]);
  preview('工作流详情 · UE '+engine+' · 近 '+period+' 天',w.name,[
    ['用途',escapeText(w.desc)],['仓库文件','workflows/'+escapeText(w.file)],['版本','v'+w.version+' · '+(snapshot?.revision.slice(0,8)??'7ac42bd')],...(w.key?[['工作流 ID',w.key]]:[]),
    ['文件校验','格式通过'],['引擎验证','UE 5.2 '+badge(w['5.2'].status)+'　UE 5.8 '+badge(w['5.8'].status)],
    ['当前依据',w.reason],['正式调用',w.total+' 次 · 日均 '+(w.total/period).toFixed(1)+' 次'],
    ['运行结果','成功 '+(w.total-w.failed-w.pending)+' 次 · 失败 '+w.failed+' 次 · 其他 '+w.pending+' 次 · 成功率 '+percentage(w)],
    ['最近调用',w.last]
  ],tr.querySelector('button'));
};
$('#source').onclick = () => preview('共享仓库 · 离线样例','studio / ue-knowledge',[
  ['来源','GitLab · main · 7ac42bd'],['快照时间','2026-12-15 16:30（北京时间）'],
  ['数据范围','全团队共用已合并的工作流定义和 CLI 汇总的运行结果。'],
  ['当前状态','本地模拟数据，尚未连接 GitLab 或局域网服务。']
]);
$('#guide').onclick = () => preview('团队协作 · 设计预览','通过 SmithUE CLI 提交',[
  ['本机确认','在本机核对内容、适用版本与脱敏结果。'],
  ['唯一入口','由 SmithUE CLI 校验并提交至团队 GitLab 仓库，沿用已有仓库权限。'],
  ['团队查看','合并后由内网服务更新快照。所有人可从 UE 打开同一看板，无需登录。'],
  ['演示范围','当前仅展示只读样例，尚未接入提交和同步功能。']
]);
$('#method').onclick = () => preview(live?'数据说明 · UTC':'数据说明 · 演示样例','统计口径',[
  ['范围','所选引擎和自然日内，仓库当前版本的全团队数据。搜索和状态筛选只影响表格。'],
  ['调用次数','执行端已接受的正式运行按工作区和运行 ID 去重。失败也计入，重试不重复计数。嵌套调用按各自工作流归属。'],
  ['日均调用','调用次数除以所选天数，包含没有调用的日期。'],
  ['成功率','成功次数除以成功与失败次数之和。无结果时显示横线。运行中、取消和无法判定的结果不进入分母。'],
  ['验证状态','以快照时该引擎的兼容性和最近验证证据为准，与统计周期独立。最近调用显示最近一次正式执行日期。']
]);
if (!live) overview();
else {
  $('.demo').textContent='正在连接';
  $('.heading p').textContent='等待团队快照';
  $('#source').textContent='团队知识库';
  $('#source').onclick=()=>snapshot && preview('共享仓库',snapshot.source,[
    ['工作区',snapshot.workspace],['当前提交',snapshot.revision],['统计时间',snapshot.generatedAt],
    ['同步状态',snapshot.stale?'同步失败，显示最近快照':'使用已加载的仓库快照']
  ]);
  $('#guide').onclick=()=>preview('团队协作','通过 SmithUE CLI 提交',[
    ['预览','smithue-cli workflows publish &lt;文件路径&gt;'],
    ['提交','核实内容后添加 --confirm。需要服务端启用发布及本机凭据。'],
    ['生效','GitLab 评审合并并同步到服务后更新。']
  ]);
  async function refresh() {
    try {
      const res=await fetch('./v1/stats',{cache:'no-store'});
      if(!res.ok) throw Error();
      const next=await res.json();
      const changed=!snapshot||snapshot.revision!==next.revision||JSON.stringify(next.workflows)!==JSON.stringify(snapshot.workflows)||next.dates[0]!==snapshot.dates[0];
      snapshot=next;
      workflows=next.workflows.map((w,id)=>({...w,id}));
      $('#source').textContent=next.workspace+' / '+next.source;
      $('.demo').textContent=next.stale?'同步异常':'团队只读';
      $('.heading p').textContent='仓库快照　'+next.revision.slice(0,8)+'　·　更新于 '+new Date(next.generatedAt).toLocaleString('zh-CN')+'　·　按 UTC 统计';
      if(changed) overview();
    } catch {
      $('.demo').textContent=snapshot?'离线 · 上次快照':'连接失败';
    }
    setTimeout(refresh,5000);
  }
  refresh();
}
