(function(){'use strict';
var modulePage=document.getElementById('ontologyModulePage');if(!modulePage)return;
var esc=function(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})};
function project(){return new URLSearchParams(location.search).get('project')||localStorage.getItem('knora:lastProject')||'personal'}
function personal(){return project()==='personal'||((document.getElementById('currentProjectKind')||{}).textContent||'').indexOf('个人')>-1}
function currentModule(){return new URLSearchParams(location.search).get('module')||'knowledge'}
function projectSpace(){var key=project(),row=document.querySelector('#projectTree [data-project="'+key+'"]'),path=row&&row.querySelector('small')?row.querySelector('small').textContent.trim():'',fallback={personal:'个人空间',insight:'赛豆企业空间 / 市场营销域 / 客户运营部',experience:'赛豆企业空间 / 市场营销域 / 客户运营部',channel:'赛豆企业空间 / 市场营销域 / 华东渠道组',ai:'赛豆企业空间 / 创新业务空间'}[key]||'当前项目所属空间',parts=(path||fallback).split('/').map(function(x){return x.trim()}).filter(Boolean);return {path:path||fallback,name:parts[parts.length-1]||fallback}}
function resourceKindLabel(kind){return {agent:'智能体',entity:'实体',relation:'关系',event:'事件',action:'Action',flow:'流程'}[kind]||'本体资源'}
function savePublishedResource(kind,card,target){var stored=[];try{stored=JSON.parse(localStorage.getItem('knora:publishedProjectResources')||'[]')}catch(e){}var name=kind==='agent'?(card.dataset.agentName||((card.querySelector('header b')||{}).textContent||'智能体')):((card.querySelector('h3')||{}).textContent||resourceKindLabel(kind)),api=kind==='agent'?(card.dataset.agentRun||'project_agent'):((card.querySelector('.om-api')||{}).textContent||name),desc=kind==='agent'?((card.querySelector(':scope>p')||{}).textContent||'项目智能体'):((card.querySelector('.om-linkline span')||{}).textContent||'项目本体资源'),projectName=((document.getElementById('currentProjectName')||{}).textContent||'当前项目').trim(),record={id:'project-published-'+kind+'-'+api,category:kind==='agent'?'agent':'ontology',type:kind,name:name,api:api,kind:resourceKindLabel(kind),project:projectName,source:projectName,owner:'陈宇',space:target.name,spacePath:target.path,status:'审批中',updated:'2026-10-20',desc:desc,metrics:kind==='agent'?['来源项目：'+projectName,'发布空间：'+target.name,'等待空间管理员审批']:['来源项目：'+projectName,'发布空间：'+target.name,'等待空间管理员审批'],attributes:kind==='action'?[['输入参数','input','文本','必填'],['执行结果','result','对象','选填']]:[['名称','name','文本','是'],['业务标识','business_key','文本','否']]};stored=stored.filter(function(item){return item.id!==record.id||item.space!==record.space});stored.push(record);localStorage.setItem('knora:publishedProjectResources',JSON.stringify(stored))}
function toast(title,text){document.querySelector('.oac-toast')?.remove();var n=document.createElement('div');n.className='oac-toast';n.innerHTML='<b>'+esc(title)+'</b><small>'+esc(text||'')+'</small>';document.body.appendChild(n);setTimeout(function(){n.remove()},2600)}
function closeMenus(except){document.querySelectorAll('.oac-menu-open').forEach(function(card){if(card!==except)card.classList.remove('oac-menu-open')})}
function agentType(card){var old=card.querySelector('[data-agent-config]');if(old&&old.dataset.agentType)return old.dataset.agentType;var label=(card.querySelector('header small')||{}).textContent||'';return label.indexOf('FAQ')>-1?'faq':label.indexOf('知识库')>-1?'kb':label.indexOf('问数')>-1?'data':'react'}
function decorateAgents(){document.querySelectorAll('.agent-app-card:not([data-oac-ready])').forEach(function(card){card.dataset.oacReady='1';var footer=card.querySelector('footer'),id=card.dataset.agentRun||'agent',name=card.dataset.agentName||((card.querySelector('header b')||{}).textContent||'智能体'),type=agentType(card),meta=(footer&&footer.querySelector('small')?footer.querySelector('small').textContent:'项目智能体');if(footer){footer.className='oac-actions';footer.innerHTML='<small>'+esc(meta)+'</small><button class="oac-btn primary" data-oac-agent-edit data-id="'+esc(id)+'">编辑</button><button class="oac-btn" data-agent-config data-agent-id="'+esc(id)+'" data-agent-type="'+esc(type)+'">配置</button><button class="oac-btn" data-agent-evaluation data-agent-id="'+esc(id)+'" data-agent-name="'+esc(name)+'">评测管理</button><button class="oac-btn" data-oac-space-publish="agent">发布</button><button class="oac-btn oac-more-trigger" data-oac-more>更多⌄</button>'}card.querySelector('.agent-card-more')?.remove();card.insertAdjacentHTML('beforeend','<div class="oac-menu"><button data-oac-agent-memory>记忆管理</button><button data-oac-agent-copy>复制</button><button class="danger" data-oac-agent-delete>删除</button></div>')})}
function entityState(){try{return Object.assign({build:'idle',progress:0},JSON.parse(localStorage.getItem('knora:entity-builder:v2:'+project())||'{}'))}catch(e){return {build:'idle',progress:0}}}
function decorateEntities(){if(currentModule()!=='entity')return;var s=entityState(),cards=modulePage.querySelectorAll('.om-card[data-entity-open]'),active=modulePage.querySelector('[data-eb-active-card]')||cards[0];cards.forEach(function(card){card.querySelector('.eb-card-build-actions')?.remove();if(!card.hasAttribute('data-entity-actions-v2')){card.setAttribute('data-entity-actions-v2','1');var actions=card.querySelector('.om-card-actions');if(actions){actions.className='om-card-actions oac-actions';actions.innerHTML='<button class="oac-btn primary" data-entity-edit="'+esc(card.dataset.entityOpen||'')+'">设置</button><button class="oac-btn" data-oac-entity-publish>发布</button><button class="oac-btn" data-oac-space-publish="entity">发布到空间</button><button class="oac-btn oac-more-trigger" data-oac-more>更多⌄</button>'}card.insertAdjacentHTML('beforeend','<div class="oac-menu"><button data-eb-rerun>数据同步</button><button data-oac-entity-copy>复制</button><button data-oac-history>历史版本</button><button class="danger" data-oac-entity-delete>删除</button></div>')}if(card===active&&personal()){var status=card.querySelector('.entity-data-state'),topStatus=card.querySelector('.om-status'),workingLabel=s.progressMode==='sync'?'同步中':'构建中';if(status&&s.build!=='idle'){var statusClass='entity-data-state '+(s.build==='building'?'eb-building':'eb-available'),statusHtml='<i></i><span>'+(s.build==='building'?workingLabel:'可用')+'</span>'+(s.build==='building'?'<em>'+s.progress+'%</em>':'');if(status.className!==statusClass)status.className=statusClass;if(status.innerHTML!==statusHtml)status.innerHTML=statusHtml}if(topStatus&&s.build==='building'){if(topStatus.textContent!==workingLabel)topStatus.textContent=workingLabel;if(!topStatus.classList.contains('eb-building'))topStatus.classList.add('eb-building');if(!topStatus.hasAttribute('data-eb-progress'))topStatus.setAttribute('data-eb-progress','');var progressTitle='点击查看'+(s.progressMode==='sync'?'同步':'构建')+'进程';if(topStatus.getAttribute('title')!==progressTitle)topStatus.setAttribute('title',progressTitle)}else if(topStatus){if(topStatus.hasAttribute('data-eb-progress'))topStatus.removeAttribute('data-eb-progress');if(topStatus.hasAttribute('title'))topStatus.removeAttribute('title');if(topStatus.classList.contains('eb-building'))topStatus.classList.remove('eb-building')}}});var create=modulePage.querySelector('.om-card.om-create button');if(create){if(!create.hasAttribute('data-eb-new'))create.setAttribute('data-eb-new','');if(create.textContent!=='＋ 新增实体')create.textContent='＋ 新增实体'}}
function decoratePublishableResources(){var kind=currentModule();if(['relation','event','action','flow'].indexOf(kind)<0)return;modulePage.querySelectorAll('.om-card:not(.om-create):not([data-oac-publishable])').forEach(function(card){card.dataset.oacPublishable=kind;var actions=card.querySelector('.om-card-actions');if(!actions)return;var more=Array.from(actions.querySelectorAll('button')).find(function(button){return button.textContent.trim()==='更多'}),button=document.createElement('button');button.className='om-mini';button.dataset.oacSpacePublish=kind;button.textContent='发布到空间';actions.insertBefore(button,more||null)})}
window.KnoraSpacePublisher={projectSpace:projectSpace,save:savePublishedResource,kindLabel:resourceKindLabel};
function agentEdit(card){var name=card.dataset.agentName||card.querySelector('header b').textContent,desc=(card.querySelector(':scope>p')||{}).textContent||'',iconNode=card.querySelector('.agent-app-icon'),icon=(card.dataset.agentIcon||(iconNode&&iconNode.textContent)||'AI').trim(),icons=['AI','R','KB','FAQ','SQL','DOC'];if(icons.indexOf(icon)<0)icons.unshift(icon);var mask=document.createElement('div');mask.className='oac-mask';mask.innerHTML='<section class="oac-dialog agent-basic-edit"><header><h2>编辑智能体</h2><button class="oac-close" data-oac-close>×</button></header><main class="oac-agent-basic-form"><div class="oac-agent-field"><label><span class="required">*</span> 图标和名称</label><div class="oac-agent-name-row"><button type="button" class="oac-agent-icon-button" data-oac-agent-icon-trigger><i data-oac-agent-icon-preview>'+esc(icon)+'</i><em>✎</em></button><input data-oac-agent-name maxlength="30" value="'+esc(name)+'" placeholder="请输入名称"><div class="oac-agent-icon-picker">'+icons.map(function(item){return '<button type="button" class="'+(item===icon?'active':'')+'" data-oac-agent-icon="'+esc(item)+'">'+esc(item)+'</button>'}).join('')+'</div></div></div><div class="oac-agent-field"><label>描述</label><textarea data-oac-agent-desc maxlength="200" placeholder="请输入描述">'+esc(desc)+'</textarea></div></main><footer><span></span><button class="oac-button" data-oac-close>取消(Esc)</button><button class="oac-button primary" data-oac-agent-save>确定(Ctrl+Enter)</button></footer></section>';mask._card=card;mask._agentIcon=icon;mask.querySelector('[data-oac-agent-icon-trigger]').addEventListener('click',function(e){e.preventDefault();mask.querySelector('.oac-agent-icon-picker').classList.toggle('show')});mask.querySelectorAll('[data-oac-agent-icon]').forEach(function(button){button.addEventListener('click',function(e){e.preventDefault();mask._agentIcon=button.dataset.oacAgentIcon;mask.querySelector('[data-oac-agent-icon-preview]').textContent=mask._agentIcon;mask.querySelector('.oac-agent-icon-picker').classList.remove('show');mask.querySelectorAll('[data-oac-agent-icon]').forEach(function(item){item.classList.toggle('active',item===button)})})});document.body.appendChild(mask)}
function publishModal(kind,card){var name=kind==='agent'?(card.dataset.agentName||card.querySelector('header b').textContent):(card.querySelector('h3')||{}).textContent||resourceKindLabel(kind),target=projectSpace(),label=resourceKindLabel(kind),mask=document.createElement('div');mask.className='oac-mask';mask.innerHTML='<section class="oac-dialog fixed-publish"><header><div><h2>发布'+esc(label)+'到项目所属空间</h2><p>'+esc(name)+' · 发布目标由项目归属自动确定，不支持修改</p></div><button class="oac-close" data-oac-close>×</button></header><main class="oac-publish-fixed"><section class="oac-fixed-target"><i>空</i><div><small>项目所属空间</small><h3>'+esc(target.name)+'</h3><p>'+esc(target.path)+'</p></div><em>固定目标</em></section><section class="oac-fixed-message"><b>发布说明</b><p>将此'+esc(label)+'发布到 <strong>'+esc(target.name)+'</strong> 空间。审批通过后，资源会出现在知识门户“资源管理”的对应空间中，由该空间节点管理员进行后续授权与共享操作。</p></section><section class="oac-approval"><h3>审批链路</h3><div class="oac-chain"><span><b>1</b>陈宇提交</span><i>→</i><span><b>2</b>'+esc(target.name)+'管理员审批</span><i>→</i><span><b>3</b>发布至'+(kind==='agent'?'智能体':'本体资源')+'目录</span></div><label>申请说明<textarea>用于项目能力在所属空间内发布与复用。</textarea></label><div class="oac-approval-note">目标空间来自当前项目配置；审批通过后由空间管理员继续管理资源权限。</div></section></main><footer><span>发布范围固定为当前项目所属空间。</span><button class="oac-button" data-oac-close>取消</button><button class="oac-button primary" data-oac-publish-submit>提交发布申请</button></footer></section>';mask._kind=kind;mask._resource=name;mask._target=target;mask._card=card;document.body.appendChild(mask)}
function entityAuth(card){var name=(card.querySelector('h3')||{}).textContent||'实体';var mask=document.createElement('div');mask.className='oac-mask';mask.innerHTML='<section class="oac-dialog"><header><div><h2>授权实体 · '+esc(name)+'</h2><p>按用户或角色授予实体及其属性的查看、使用权限。</p></div><button class="oac-close" data-oac-close>×</button></header><nav class="oac-auth-tabs"><button class="active">按用户授权</button><button>按角色授权</button></nav><main class="oac-auth-body"><div class="oac-auth-org"><b>选择空间</b><select><option>赛力斯集团（企业级）</option><option>市场营销域</option><option>客户运营部</option></select><span>切换后，下方用户列表同步更新</span></div><div class="oac-auth-list"><div class="oac-auth-row header"><span></span><span>用户</span><span>所属空间</span><span>授权范围</span></div>'+[['陈凯','客户运营部'],['王敏','市场营销域'],['刘欣','客户运营部']].map(function(x){return '<label class="oac-auth-row"><input type="checkbox"><span>'+x[0]+'</span><span>'+x[1]+'</span><select><option>全部属性</option><option>指定属性</option></select></label>'}).join('')+'</div></main><footer><span>授权不改变资源所属项目和空间。</span><button class="oac-button" data-oac-close>取消</button><button class="oac-button primary" data-oac-auth-save>确认授权</button></footer></section>';document.body.appendChild(mask)}
function historyLogContent(log){
const start=log.steps[0]?.time||log.time;
const lines=[start+' INFO PublicationRunner: version='+log.version+' operator='+log.operator,start+' INFO PublicationRunner: target='+log.target];
for(const step of log.steps){
  const level=step.title==='发布失败'?'ERROR':'INFO';
  lines.push(step.time+' '+level+' PublicationRunner: '+step.title+' · '+step.detail);
}
if(!['审批中','发布中'].includes(log.status)){
  lines.push('',...JSON.stringify({version:log.version,status:log.status,operator:log.operator,finishedAt:log.time},null,2).split('\n'));
}
return '<div class="oac-log-console" tabindex="0" role="region" aria-label="发布执行日志">'+lines.map(function(line,i){return '<div class="oac-log-line"><span class="oac-log-number" aria-hidden="true">'+(i+1)+'</span><code class="'+(line.trim().charAt(0)==='"'?'oac-log-value':'')+'">'+esc(line||' ')+'</code></div>'}).join('')+'</div>';
}
function history(card){var historyLogs={v3:{version:'V3',status:'发布成功',statusType:'success',operator:'陈宇',time:'2026-10-20 09:42',target:'赛豆企业空间 / 客户体验提升项目',steps:[{time:'2026-10-20 09:35',title:'提交发布申请',detail:'提交人：陈宇；说明：补充客户风险属性并调整枚举值。'},{time:'2026-10-20 09:37',title:'审批通过',detail:'审批人：张敏 · 客户运营部管理员；意见：影响范围已确认。'},{time:'2026-10-20 09:41',title:'模型构建完成',detail:'实体存储构建成功，新增客户风险等级、最近跟进时间属性。'},{time:'2026-10-20 09:42',title:'索引重建与版本切换',detail:'客户名称语义索引重建完成；已切换至 V3，原版本继续保留。'}]},v2:{version:'V2',status:'发布成功',statusType:'success',operator:'王敏',time:'2026-10-12 16:30',target:'赛豆企业空间 / 客户体验提升项目',steps:[{time:'2026-10-12 16:18',title:'提交发布申请',detail:'提交人：王敏；说明：扩展客户等级索引，用于经营分析查询。'},{time:'2026-10-12 16:22',title:'审批通过',detail:'审批人：张敏 · 客户运营部管理员；意见：同意发布。'},{time:'2026-10-12 16:29',title:'模型构建完成',detail:'实体存储构建成功，客户等级索引由精确索引调整为语义索引。'},{time:'2026-10-12 16:30',title:'索引重建与版本切换',detail:'索引重建成功；已切换至 V2。'}]},v1:{version:'V1',status:'发布成功',statusType:'success',operator:'陈宇',time:'2026-09-18 11:20',target:'赛豆企业空间 / 客户体验提升项目',steps:[{time:'2026-09-18 11:08',title:'提交发布申请',detail:'提交人：陈宇；说明：首次发布客户主体模型。'},{time:'2026-09-18 11:12',title:'审批通过',detail:'审批人：张敏 · 客户运营部管理员；意见：基础字段完整。'},{time:'2026-09-18 11:19',title:'模型构建完成',detail:'实体存储和基础索引构建成功。'},{time:'2026-09-18 11:20',title:'版本发布',detail:'客户主体 V1 已发布并开放查询。'}]}};
const name=card.querySelector('h3')?.textContent.trim()||'实体';
const base=[['客户编号','customer_id','字符串','主键'],['客户名称','customer_name','字符串','标题'],['客户等级','customer_tier','枚举',''],['累计订单金额','total_order_amount','小数','']];
const {v1,v2,v3}=historyLogs;
v1.props=base;
v1.changes=[{item:'首次发布',value:'创建“'+name+'”，包含 4 个属性'}];
v2.props=base.map((p,i)=>i===2?[...p,'','','',{语义:true}]:p);
v2.changes=[{item:'编辑索引',value:'客户等级：精确 → 语义'}];
v3.props=[...v2.props,['客户风险等级','risk_level','枚举'],['最近跟进时间','last_contact','日期时间']];
v3.changes=[{item:'新增属性',value:'新增“客户风险等级”属性'},{item:'新增属性',value:'新增“最近跟进时间”属性'}];
v1.impacts=[];
v2.impacts=[{type:'数据',name:'客户主体 · 全部实例数据',volume:'126,000'},{type:'智能体',name:'客户经营分析助手'}];
v3.impacts=[{type:'实体',name:'产品目录'},{type:'关系',name:'客户购买产品'},{type:'事件',name:'客户等级变更事件'},{type:'数据',name:'客户主体 · 全部实例数据',volume:'128,000'},{type:'Action',name:'客户等级变更通知'},{type:'流程',name:'高风险客户处置流程'},{type:'智能体',name:'客户经营分析助手'}];
const failed={...v2,status:'发布失败',time:'2026-10-12 16:10',reason:'治理流程生成失败，流程服务连接超时，仍使用 V1。'};
failed.steps=[{time:'2026-10-12 16:08',title:'提交发布申请',detail:'调整客户等级索引'},{time:failed.time,title:'发布失败',detail:failed.reason}];
const mask=document.createElement('div');
mask.className='oac-mask';
mask.innerHTML='<section class="oac-dialog wide oac-versions" role="dialog" aria-label="历史版本"><header><div><h2>历史版本 · '+esc(name)+'</h2><p>查看各版本的属性结构、索引和引用信息</p></div><div class="oac-history-header-actions"><button class="oac-close" data-oac-close aria-label="关闭">×</button></div></header><main><div class="oac-history-head"><label for="oacVersion">版本</label><select id="oacVersion" data-oac-version></select><button type="button" class="oac-button oac-history-log-btn" data-oac-changes><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M3 5v6h6M3 11a9 9 0 1 1 2 7M12 7v6l4 2"/></svg>变更记录</button></div><div class="oac-history-table-wrap"><table class="oac-history-table"><thead><tr><th>序号</th><th>属性类型</th><th>文本最大长度</th><th>名称 / API名称</th><th>多值</th><th>索引</th><th>引用实体</th><th>PK</th><th>Title</th><th>描述</th></tr></thead><tbody></tbody></table></div></main><footer><span>历史版本只读，发布失败不影响当前生效版本。</span><button class="oac-button" data-oac-close>关闭</button></footer></section>';
window.GraphVersions?.attach(mask,card);
document.body.appendChild(mask);
const select=mask.querySelector('select'),trigger=mask.querySelector('[data-oac-changes]');
let records=[],groups=[],panel,tab,opened,confirming=false;
const latest=()=>groups.find(g=>g.version===select.value)?.attempts[0];
const runs=()=>groups.find(g=>g.version===select.value)?.attempts||[];
const key=r=>r.id||r.version+'-'+r.time;
const tone=r=>r.status==='发布成功'?'ok':['发布失败','已驳回'].includes(r.status)?'error':'pending';
const pill=r=>'<span class="vr-pill '+tone(r)+'">'+esc(r.status)+'</span>';
const state=document.createElement('span');
state.className='vr-state';
select.after(state);
function loadRecords(){
  const saved=window.KnoraOntologyPublication?.publicationHistory(card)||[];
  const customer=card.querySelector('.om-api')?.textContent.trim()==='customer_profile';
  records=customer&&(!saved.length||Number(saved.at(-1).version.slice(1))>3)?[...saved,v3,v2,failed,v1]:saved;
  const current=records.find(r=>r.status==='发布成功');
  groups=Array.from(new Set(records.map(r=>r.version)),version=>({version,attempts:records.filter(r=>r.version===version)}));
  const previous=select.value;
  select.disabled=!groups.length;
  select.replaceChildren(...groups.map(g=>new Option(g.version+(g.version===current?.version?' · 当前发布版本':''),g.version)));
  if(!groups.length)select.add(new Option('暂无历史版本',''));
  if(groups.some(g=>g.version===previous))select.value=previous;
  renderTable();
}
function renderTable(){
  const log=latest();
  state.innerHTML=log?pill(log)+'　'+esc(log.time):'';
  if(!log){mask.querySelector('tbody').innerHTML='<tr><td colspan="10">暂无历史版本快照</td></tr>';return}
  mask.querySelector('tbody').innerHTML=log.props.map((row,i)=>{
    const p=Array.isArray(row)?{name:row[0],api:row[1],type:row[2],pk:row[3]==='主键',title:row[3]==='标题',multi:row[7]?.multi,index:row[7],desc:row[7]?.desc||row[8]}:row;
    const index=typeof p.index==='string'?p.index:['精确','全文','语义'].filter(k=>p.index?.[k]).join('、');
    return '<tr><td>'+(i+1)+'</td><td>'+esc(p.type)+'</td><td>'+esc(p.maxLength||'—')+'</td><td><b>'+esc(p.name)+'</b><small>'+esc(p.api)+'</small></td><td>'+(p.multi?'是':'否')+'</td><td>'+esc(index||(!log.id?'精确':'—'))+'</td><td>'+esc(p.refEntity||'—')+'</td><td>'+(p.pk?'是':'否')+'</td><td>'+(p.title?'是':'否')+'</td><td>'+esc(p.desc||'—')+'</td></tr>';
  }).join('')||'<tr><td colspan="10">此版本暂无属性快照</td></tr>';
}
select.onchange=renderTable;
loadRecords();
function snapshot(r){
  const impacts=r.impacts||[];
  return '<h3>本次变更 <small>'+r.changes.length+' 项</small></h3><div class="oac-change-items">'+(r.changes.map(c=>'<div><b>'+esc(c.item)+'</b><span>'+esc(c.value)+'</span></div>').join('')||'<p>暂无变更明细</p>')+'</div>'+
  '<h3>'+(r.status==='发布成功'?'影响范围':'预计影响范围')+' <small>'+impacts.length+' 项</small></h3>'+
  '<div class="oac-change-items oac-impact-items">'+(impacts.length?'<div class="oac-impact-head"><b>影响类型</b><span>影响对象</span></div>'+impacts.map(item=>'<div><b>'+esc(item.type)+'</b><span>'+esc(item.name)+(item.type==='数据'?'<small>实例数据数量：'+esc(item.volume?item.volume+' 条':'待统计')+'</small>':'')+'</span></div>').join(''):'<p>'+(r.impacts?'本次发布未涉及下游对象。':'该历史版本未保存影响范围。')+'</p>')+'</div>';
}
function draw(){
  const r=latest(),list=runs(),main=panel.querySelector('main');
  if(!r){main.innerHTML='<p>暂无变更记录，提交发布后可在此查看。</p>';return}
  panel.querySelector('header p').textContent=name+' · '+r.version;
  const active=tab==='runs';
  panel.querySelector('nav').innerHTML='<button data-tab="changes" aria-pressed="'+!active+'">变更记录</button><button data-tab="runs" aria-pressed="'+active+'">发布记录 <span>'+list.length+'</span></button>';
  const canRetry=r===records[0]&&r.status==='发布失败'&&r.canRetry;
  const summary='<div class="vr-summary '+tone(r)+'"><div><strong>'+esc(r.status)+'</strong><span>最近一次 · '+esc(r.time)+' · '+esc(r.operator)+'</span></div>'+
    (canRetry?'<button class="vr-primary" data-retry>重新发布</button>':!active?'<button data-tab="runs">查看发布记录 ›</button>':'')+
    (r.reason?'<p>'+esc(r.reason)+'</p>':'')+'</div>';
  const target='<div class="vr-target">目标空间　'+esc(r.target||'—')+'</div>';
  const confirm=confirming?'<section class="vr-confirm"><b>重新发布 '+esc(r.version)+'？</b><p>将按原配置重新生成治理流程，新增一条发布记录。版本号不变，原失败日志保留。</p><button data-cancel>取消</button><button class="vr-primary" data-submit>确认重新发布</button></section>':'';
  main.innerHTML=summary+confirm+target+(active?'<h3>发布历程 <small>最新在前</small></h3>'+list.map((run,i)=>{
    const on=key(run)===opened;
    return '<article class="vr-run"><button class="vr-row" data-run="'+i+'" aria-expanded="'+on+'"><b>第 '+(list.length-i)+' 次</b>'+pill(run)+'<span>'+esc(run.time)+'　'+esc(run.operator)+'</span><em>'+(on?'收起日志 ⌃':'查看日志 ⌄')+'</em></button>'+
      (run.reason?'<p>'+esc(run.reason)+'</p>':'')+
      (on?'<section class="vr-log"><div><b>发布日志</b><span>'+esc(run.id||run.version+' · 第 '+(list.length-i)+' 次')+'</span><button data-refresh>刷新</button><button data-expand>'+(panel.classList.contains('is-expanded')?'还原':'展开')+'</button></div>'+historyLogContent(run)+'</section>':'')+'</article>';
  }).join(''):snapshot(r));
}
function closePanel(){
  panel.remove();panel=null;
  trigger.focus();
}
function show(which){
  tab=which;loadRecords();confirming=false;
  opened=latest()?key(latest()):null;
  panel=document.createElement('section');
  panel.className='oac-history-log-mask oac-change-mask vr-panel';
  panel.innerHTML='<aside class="oac-history-log-drawer" role="dialog" aria-modal="true" aria-label="版本详情"><header><div><h2>版本详情</h2><p></p></div><button class="oac-close" aria-label="关闭版本详情">×</button></header><nav></nav><main></main></aside>';
  mask.appendChild(panel);
  panel.onclick=e=>{
    const b=e.target.closest('button');
    if(e.target===panel||b?.matches('.oac-close'))return closePanel();
    if(!b)return;
    if(b.dataset.tab){tab=b.dataset.tab;confirming=false;panel.classList.remove('is-expanded');panel.querySelector('main').scrollTop=0}
    else if(b.dataset.run!==undefined){const id=key(runs()[Number(b.dataset.run)]);opened=opened===id?null:id;if(!opened)panel.classList.remove('is-expanded')}
    else if(b.hasAttribute('data-retry'))confirming=true;
    else if(b.hasAttribute('data-cancel'))confirming=false;
    else if(b.hasAttribute('data-submit')){
      confirming=false;tab='runs';opened=null;
      if(!window.KnoraOntologyPublication.retryPublication(card,latest().id)){loadRecords();draw();toast('无法重新发布','请检查权限及最新发布状态');return}
    }
    else if(b.hasAttribute('data-refresh'))loadRecords();
    else if(b.hasAttribute('data-expand'))panel.classList.toggle('is-expanded');
    else return;
    draw();
    if(b.hasAttribute('data-refresh'))panel.querySelector('[data-refresh]').textContent='已刷新';
    if(b.dataset.run!==undefined&&opened)panel.querySelector('.vr-log')?.scrollIntoView({block:'nearest'});
  };
  panel.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();closePanel()}};
  draw();panel.querySelector('.oac-close').focus();
}
trigger.onclick=()=>show('changes');
function sync(){
  if(!mask.isConnected)return;
  const last=latest();
  loadRecords();
  if(panel&&latest()&&(!last||key(latest())!==key(last)||latest()?.status!==last?.status)){
    opened=key(latest());confirming=false;draw();
  }
}
window.addEventListener('knora:ontology-publication-updated',sync);
const cleanup=new MutationObserver(()=>{if(!mask.isConnected){cleanup.disconnect();window.removeEventListener('knora:ontology-publication-updated',sync)}});
cleanup.observe(document.body,{childList:true});
}
function impactAnalysis(card){var name=(card.querySelector('h3')||{}).textContent||'当前实体',mask=document.createElement('div');mask.className='oac-mask';mask.innerHTML='<section class="oac-dialog wide oac-impact-dialog"><header><div><h2>发布前变更影响分析 · '+esc(name)+'</h2><p>系统已分析当前草稿与已发布版本的差异，请确认下游影响后再发布。</p></div><button class="oac-close" data-oac-close>×</button></header><main class="oac-impact-main"><section class="oac-impact-summary"><article><b>6</b><span>受影响能力</span></article><article><b>11</b><span>相关用户</span></article><article class="warn"><b>2</b><span>需要重点确认</span></article><article class="change"><b>4</b><span>属性变更</span></article></section><section class="oac-impact-change"><h3>本次发布变更</h3><div><span class="add">新增</span><b>客户风险等级、最近跟进时间</b><small>新增属性不会影响现有查询</small></div><div><span class="update">修改</span><b>客户等级枚举范围</b><small>A/B/C 调整为 S/A/B/C，可能影响规则条件</small></div><div><span class="index">索引</span><b>客户名称增加语义索引</b><small>发布后将重新构建索引</small></div></section><section class="oac-impact-list"><h3>下游能力与用户</h3>'+[['关系','客户所属组织','客户关系分析看板','王敏、刘欣'],['事件','客户流失预警事件','预警中心','陈凯'],['Action','客户等级变更通知','客户运营组','王敏、李萌'],['流程','高风险客户处置流程','客户运营部','陈凯、赵阳'],['智能体','客户经营分析助手','市场营销域','7 位已授权用户']].map(function(x,i){return '<article class="'+(i===2||i===4?'attention':'')+'"><i>'+esc(x[0].slice(0,2))+'</i><span><b>'+esc(x[1])+'</b><small>'+esc(x[2])+'</small></span><em>'+esc(x[3])+'</em><strong>'+(i===2||i===4?'需确认':'兼容')+'</strong></article>'}).join('')+'</section><aside class="oac-impact-warning"><b>发布确认</b><p>发布后将按“构建实体存储 → 构建索引 → 发布模型版本（不含数据同步）”执行。构建期间已发布版本继续可用，完成后自动切换至新版本。</p></aside></main><footer><span>建议先通知受影响能力的负责人；原型仅示意影响分析结果。</span><button class="oac-button" data-oac-close>取消</button><button class="oac-button primary" data-oac-impact-publish>确认并发布</button></footer></section>';mask._card=card;document.body.appendChild(mask)}
function confirmAction(title,text,confirmLabel,action){var mask=document.createElement('div');mask.className='oac-mask';mask.innerHTML='<section class="oac-dialog small"><header><div><h2>'+esc(title)+'</h2></div><button class="oac-close" data-oac-close>×</button></header><main class="oac-confirm-copy">'+text+'</main><footer><span></span><button class="oac-button" data-oac-close>取消</button><button class="oac-button '+(confirmLabel==='删除'?'danger':'primary')+'" data-oac-confirm>'+esc(confirmLabel)+'</button></footer></section>';mask._confirm=action;document.body.appendChild(mask)}
function cloneCard(card,kind){var clone=card.cloneNode(true),name=kind==='agent'?(clone.querySelector('header b')||clone.querySelector('h3')):clone.querySelector('h3');if(name)name.textContent=name.textContent+'（副本）';clone.classList.remove('oac-menu-open');clone.removeAttribute('data-oac-ready');clone.removeAttribute('data-entity-actions-v2');clone.querySelector('.oac-menu')?.remove();if(kind==='entity'){var actions=clone.querySelector('.om-card-actions');if(actions){actions.className='om-card-actions';actions.innerHTML=''}}card.after(clone);decorate();toast('复制成功','已生成“'+(name?name.textContent:'资源副本')+'”')}
function decorate(){decorateAgents();decorateEntities();decoratePublishableResources()}
document.addEventListener('click',function(e){var b=e.target.closest('[data-oac-agent-save]');if(!b)return;e.preventDefault();e.stopImmediatePropagation();var mask=b.closest('.oac-mask'),card=mask&&mask._card;if(!mask||!card)return;var name=mask.querySelector('[data-oac-agent-name]').value.trim(),desc=mask.querySelector('[data-oac-agent-desc]').value.trim(),icon=mask._agentIcon||'AI';if(!name){mask.querySelector('[data-oac-agent-name]').focus();return toast('请填写名称','智能体名称不能为空')}card.dataset.agentName=name;card.dataset.agentIcon=icon;card.querySelector('header b').textContent=name;card.querySelector(':scope>p').textContent=desc;var iconNode=card.querySelector('.agent-app-icon');if(iconNode)iconNode.textContent=icon;mask.remove();toast('保存成功','智能体图标、名称和描述已更新')},true);
document.addEventListener('click',function(e){var b=e.target.closest('[data-oac-agent-memory],[data-oac-more],[data-oac-agent-edit],[data-oac-space-publish],[data-oac-agent-copy],[data-oac-agent-delete],[data-oac-entity-publish],[data-oac-impact-publish],[data-oac-entity-copy],[data-oac-history],[data-oac-entity-delete],[data-oac-close],[data-oac-agent-save],[data-oac-publish-submit],[data-oac-auth-save],[data-oac-confirm]');if(!b){if(!e.target.closest('.oac-menu'))closeMenus();return}e.preventDefault();e.stopImmediatePropagation();var card=b.closest('.agent-app-card,.om-card');if(b.hasAttribute('data-oac-more')){var open=card.classList.toggle('oac-menu-open');closeMenus(open?card:null);return}if(b.hasAttribute('data-oac-agent-memory')){var u=new URL('agent-memory.html',location.href);u.searchParams.set('view','data');u.searchParams.set('agent',card.dataset.agentRun||'agent');u.searchParams.set('name',card.dataset.agentName||'智能体');u.searchParams.set('project',project());u.searchParams.set('return',location.href);location.href=u.href;return}if(b.hasAttribute('data-oac-agent-edit'))return agentEdit(card);if(b.dataset.oacSpacePublish)return closeMenus(),publishModal(b.dataset.oacSpacePublish,card);if(b.hasAttribute('data-oac-agent-copy'))return closeMenus(),cloneCard(card,'agent');if(b.hasAttribute('data-oac-agent-delete'))return closeMenus(),confirmAction('删除智能体','确认删除 <b>'+esc(card.dataset.agentName||'当前智能体')+'</b>？删除后不可恢复。','删除',function(){card.remove();toast('智能体已删除','卡片已从当前项目移除')});if(b.hasAttribute('data-oac-entity-publish')){closeMenus();var publication=window.KnoraOntologyPublication;var publishModel=publication&&publication.modelForCard?publication.modelForCard(card):null;if(publication&&publication.publish&&publishModel)return publication.publish([publishModel]);return impactAnalysis(card);}if(b.hasAttribute('data-oac-impact-publish')){var impact=b.closest('.oac-mask'),entityCard=impact&&impact._card;if(impact)impact.remove();if(entityCard)document.dispatchEvent(new CustomEvent('knora:entity-list-publish',{detail:{card:entityCard}}));return}if(b.hasAttribute('data-oac-entity-copy'))return closeMenus(),cloneCard(card,'entity');if(b.hasAttribute('data-oac-history'))return closeMenus(),history(card);if(b.hasAttribute('data-oac-entity-delete'))return closeMenus(),confirmAction('删除实体','确认删除 <b>'+esc((card.querySelector('h3')||{}).textContent||'当前实体')+'</b>？其映射流程将同时停止。','删除',function(){card.remove();toast('实体已删除','实体已从当前项目移除')});if(b.hasAttribute('data-oac-close'))return b.closest('.oac-mask')?.remove();if(b.hasAttribute('data-oac-agent-save')){var mask=b.closest('.oac-mask'),c=mask._card,n=mask.querySelector('[data-oac-agent-name]').value,d=mask.querySelector('[data-oac-agent-desc]').value;c.dataset.agentName=n;c.querySelector('header b').textContent=n;c.querySelector(':scope>p').textContent=d;mask.remove();return toast('保存成功','智能体基础信息已更新')};if(b.hasAttribute('data-oac-publish-submit')){var mask=b.closest('.oac-mask'),target=mask._target;savePublishedResource(mask._kind,mask._card,target);mask.querySelector('main').className='oac-success';mask.querySelector('main').innerHTML='<section><i>✓</i><h3>发布申请已提交</h3><p>'+esc(mask._resource)+' 将发布至“'+esc(target.name)+'”。<br>审批通过后将在知识门户对应空间的'+(mask._kind==='agent'?'智能体':'本体资源')+'中展示。</p></section>';b.style.display='none';return};if(b.hasAttribute('data-oac-auth-save')){b.closest('.oac-mask').remove();return toast('授权成功','用户与属性权限已保存')};if(b.hasAttribute('data-oac-confirm')){var m=b.closest('.oac-mask'),fn=m._confirm;m.remove();if(fn)fn()}},true);
var decorateScheduled=false;new MutationObserver(function(){if(decorateScheduled)return;decorateScheduled=true;requestAnimationFrame(function(){decorateScheduled=false;decorate()})}).observe(modulePage,{childList:true,subtree:true});setTimeout(decorate,80);setTimeout(decorate,450);
})();
