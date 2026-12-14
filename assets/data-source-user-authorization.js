(function(){
'use strict';
if(document.body.dataset.page!=='resources')return;
const B=window.KnoraDataSourceBridge,KEY='knora:data-source-user-grants:v2',LEGACY='knora:data-source-user-grants:v1';
const users=[['chenyu','陈宇','赛力斯集团'],['liuxin','刘欣','赛力斯集团'],['zhangmin','张敏','赛力斯集团董事委员会'],['wanghao','王浩','赛力斯集团董事委员会'],['zhaoning','赵宁','采购组'],['lixin','李欣','采购组'],['zhouqi','周琪','采购1组'],['wujie','吴杰','采购1组'],['yangfan','杨帆','采购质量组'],['heyu','何宇','采购质量组'],['zhoulan','周岚','数字化中心'],['wangmin','王敏','采购组'],['linxiao','林晓','个人空间'],['chenmo','陈墨','数字化中心']].map(([id,name,dept])=>({id,name,dept}));
// UUMS「数据 BP」角色成员池（授权与筛选仅面向该池）
const BP_IDS=['chenyu','zhoulan','zhaoning','lixin','zhouqi','wujie','yangfan','wangmin'];
const OWNERS={'ds-crm':'chenyu','ds-order':'chenyu','ds-risk':'chenyu','ds-search':'zhangmin','ds-supply':'zhaoning'};
// 出厂默认授权：level 分 use（使用权限）/ manage（管理权限）两档
const SEEDS={'ds-crm':[['zhoulan','manage'],['zhaoning','manage']],'ds-order':[['zhoulan','use'],['zhaoning','use']],'ds-risk':[],'ds-search':[['chenyu','use']],'ds-supply':[['chenyu','use']]};
let account='chenyu';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const current=()=>{account=window.knoraRolePerspective?.config?.account||'chenyu';return users.find(u=>u.id===account)},today=()=>new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'});
const userById=id=>users.find(u=>u.id===id),userName=id=>userById(id)?.name||id;
const bpUser=id=>BP_IDS.includes(id)?userById(id):null;
const bpMembers=()=>BP_IDS.map(bpUser).filter(Boolean);
const isSuperAdmin=()=>!window.knoraRolePerspective||window.knoraRolePerspective.key==='superadmin';
function normalize(rec,fallbackOwner){if(!rec||typeof rec!=='object')return{owner:fallbackOwner||account,grants:[]};rec.owner=rec.owner||fallbackOwner||account;rec.grants=(Array.isArray(rec.grants)?rec.grants:[]).map(g=>({user:g.user,grantor:g.grantor||rec.owner,start:g.start||'',end:g.end||'',level:g.level==='use'?'use':'manage'}));return rec}
function seedData(){const data={};Object.keys(OWNERS).forEach(id=>{data[id]=normalize({owner:OWNERS[id],grants:(SEEDS[id]||[]).map(([user,level])=>({user,grantor:OWNERS[id],start:'',end:'',level}))},OWNERS[id])});return data}
function migrate(data){Object.keys(data).forEach(id=>data[id]=normalize(data[id],OWNERS[id]));Object.keys(SEEDS).forEach(id=>{if(!data[id]){data[id]=normalize({owner:OWNERS[id],grants:SEEDS[id].map(([user,level])=>({user,grantor:OWNERS[id],start:'',end:'',level}))},OWNERS[id])}else{const r=data[id];SEEDS[id].forEach(([user,level])=>{if(!r.grants.some(g=>g.user===user))r.grants.push({user,grantor:r.owner,start:'',end:'',level})})}});return data}
function read(){
 let data=null;
 try{data=JSON.parse(localStorage.getItem(KEY)||'null')}catch(_){data=null}
 if(data&&typeof data==='object'){Object.keys(data).forEach(id=>data[id]=normalize(data[id],OWNERS[id]));return data}
 try{const legacy=JSON.parse(localStorage.getItem(LEGACY)||'null');if(legacy&&typeof legacy==='object'){data=migrate(legacy);save(data);return data}}catch(_){data=null}
 data=seedData();save(data);return data;
}
function save(data){localStorage.setItem(KEY,JSON.stringify(data))}
function record(source){const data=read();if(!data[source.id]){data[source.id]=normalize({owner:OWNERS[source.id]||account,grants:[]},OWNERS[source.id]||account);save(data)}return data[source.id]}
function active(g){let now=today();return (!g.start||g.start<=now)&&(!g.end||g.end>=now)}
function grantOf(source,userId){return record(source).grants.find(g=>g.user===userId)}
function owner(source){current();return record(source).owner===account}
function permissionLevel(source){current();const r=record(source);if(r.owner===account)return 'owner';const g=r.grants.find(g=>g.user===account&&active(g));if(g)return g.level||'manage';return isSuperAdmin()?'manage':'none'}
function allowed(source,operation){current();const r=record(source);if(r.owner===account||isSuperAdmin())return true;const g=r.grants.find(g=>g.user===account&&active(g));if(!g)return false;const level=g.level||'manage';return level==='use'?operation==='allocate':['manage','sync','edit','allocate'].includes(operation)}
function visible(source,tab='owned'){current();let r=record(source);return tab==='owned'?r.owner===account:r.owner!==account&&r.grants.some(g=>g.user===account&&active(g))}
function mutate(source,fn){let data=read();fn(data[source.id]);save(data)}
function refresh(manager){B.refresh(manager);manager._stSelect?.()}
function dialog(manager,source){
 if(!owner(source)&&!isSuperAdmin())return;
 const layer=document.createElement('div');layer.className='dsa-layer';layer.innerHTML='<section class="dsa-dialog" role="dialog" aria-modal="true" aria-label="数据源授权"><header><div><h2>数据源授权</h2><p>授权资源：'+esc(source.name)+'</p></div><button data-dsa-close aria-label="关闭">×</button></header><nav><button class="active" data-dsa-tab="new">新增授权</button><button data-dsa-tab="list">查看已授权信息</button></nav><main></main><footer></footer></section>';manager.append(layer);
 const main=layer.querySelector('main'),footer=layer.querySelector('footer');let chosen=new Set(),dept='',word='';
 const departmentOptions=()=>'<option value="">全部部门</option>'+[...new Set(users.map(u=>u.dept))].map(d=>'<option '+(d===dept?'selected':'')+'>'+esc(d)+'</option>').join('');
 function tab(mode){layer.querySelectorAll('[data-dsa-tab]').forEach(b=>b.classList.toggle('active',b.dataset.dsaTab===mode));if(mode==='list')list();else form()}
 function valid(start,end){return (!start&&!end)||(start&&end&&start<=end)}
 function form(editing){
 const fixed=editing&&users.find(u=>u.id===editing.user);main.innerHTML='<div class="dsa-grid"><section class="dsa-card"><h3>授权对象'+(fixed?'':' · 用户')+'</h3>'+(fixed?'<div class="dsa-fixed"><b>'+esc(fixed.name)+'</b><p>'+esc(fixed.id)+' · '+esc(fixed.dept)+'</p></div>':'<div class="dsa-filter"><select data-dsa-dept>'+departmentOptions()+'</select><input data-dsa-search placeholder="搜索工号 / 姓名" value="'+esc(word)+'"></div><div data-dsa-users></div>')+'</section><section class="dsa-card"><h3>'+(fixed?'编辑授权':'授权设置')+'</h3><div class="dsa-settings"><b>权限类型</b><p><em>管理</em></p><p>可编辑数据源、执行同步及分发数据表。</p><p class="dsa-muted">授权和删除数据源仅限创建者操作。</p><b>有效期</b><div class="dsa-dates"><input type="date" data-dsa-start value="'+(editing?.start||'')+'" aria-label="授权开始日期"><span>至</span><input type="date" data-dsa-end value="'+(editing?.end||'')+'" aria-label="授权结束日期"></div><small>不填表示长期有效</small><p data-dsa-error class="dsa-error" role="alert"></p></div></section></div>';
 footer.innerHTML='<span data-dsa-count></span><button data-dsa-cancel>取消</button><button class="primary" data-dsa-save>'+(fixed?'保存':'确认授权')+'</button>';
 function renderUsers(){const rows=users.filter(u=>u.id!==record(source).owner&&(!dept||u.dept===dept)&&(!word||(u.id+u.name).toLowerCase().includes(word.toLowerCase())));main.querySelector('[data-dsa-users]').innerHTML='<table><thead><tr><th><input type="checkbox" data-dsa-all aria-label="全选当前筛选用户" '+(rows.length&&rows.every(u=>chosen.has(u.id))?'checked':'')+'></th><th>工号</th><th>姓名</th><th>所属部门</th></tr></thead><tbody>'+rows.map(u=>'<tr><td><input type="checkbox" data-dsa-user="'+u.id+'" '+(chosen.has(u.id)?'checked':'')+'></td><td>'+esc(u.id)+'</td><td>'+esc(u.name)+'</td><td>'+esc(u.dept)+'</td></tr>').join('')+(rows.length?'':'<tr><td colspan="4" class="dsa-empty">暂无匹配用户</td></tr>')+'</tbody></table>';footer.querySelector('[data-dsa-count]').textContent='已选择 '+chosen.size+' 个用户';main.querySelectorAll('[data-dsa-user]').forEach(c=>c.onchange=()=>{c.checked?chosen.add(c.dataset.dsaUser):chosen.delete(c.dataset.dsaUser);renderUsers()});main.querySelector('[data-dsa-all]').onchange=e=>{rows.forEach(u=>e.target.checked?chosen.add(u.id):chosen.delete(u.id));renderUsers()}}
 if(!fixed){renderUsers();main.querySelector('[data-dsa-dept]').onchange=e=>{dept=e.target.value;renderUsers()};main.querySelector('[data-dsa-search]').oninput=e=>{word=e.target.value;renderUsers()}}else footer.querySelector('[data-dsa-count]').textContent='授权对象：'+fixed.name;
 footer.querySelector('[data-dsa-cancel]').onclick=()=>fixed?tab('list'):layer.remove();footer.querySelector('[data-dsa-save]').onclick=()=>{const start=main.querySelector('[data-dsa-start]').value,end=main.querySelector('[data-dsa-end]').value,error=main.querySelector('[data-dsa-error]');if(!owner(source)&&!isSuperAdmin()){layer.remove();return}if(!fixed&&!chosen.size){error.textContent='请至少选择一个用户';return}if(!valid(start,end)){error.textContent='请填写完整有效期，或全部留空表示长期有效';return}mutate(source,r=>{(fixed?[fixed.id]:[...chosen]).forEach(id=>{const i=r.grants.findIndex(g=>g.user===id),grant={user:id,grantor:account,start,end,level:'manage'};if(i<0)r.grants.push(grant);else r.grants[i]=grant})});chosen.clear();tab('list');refresh(manager);syncAfterChange(manager)};
 }
 function list(){const grants=record(source).grants;main.innerHTML='<div class="dsa-filter"><select data-dsa-list-dept>'+departmentOptions()+'</select><input data-dsa-list-search placeholder="搜索被授权用户 / 工号"></div><div class="dsa-list-table"></div>';footer.innerHTML='<span>仅数据源创建者可修改或取消授权</span><button data-dsa-close>关闭</button>';footer.querySelector('[data-dsa-close]').onclick=()=>layer.remove();
 function rows(){let q=main.querySelector('[data-dsa-list-search]').value.toLowerCase(),d=main.querySelector('[data-dsa-list-dept]').value,filtered=grants.filter(g=>{let u=users.find(u=>u.id===g.user);return u&&(!d||u.dept===d)&&(!q||(u.name+u.id).toLowerCase().includes(q))});main.querySelector('.dsa-list-table').innerHTML='<table><thead><tr>'+['被授权用户','所属部门','授权人','权限','有效期','授权状态','操作'].map(h=>'<th>'+h+'</th>').join('')+'</tr></thead><tbody>'+filtered.map(g=>{let u=users.find(u=>u.id===g.user),by=users.find(u=>u.id===g.grantor),level=g.level==='use'?'使用':'管理';return '<tr><td>'+esc(u.name)+'<small>'+esc(u.id)+'</small></td><td>'+esc(u.dept)+'</td><td>'+esc(by?.name||g.grantor)+'</td><td><em>'+level+'</em></td><td>'+(g.start?g.start+' 至 '+g.end:'长期有效')+'</td><td>'+(active(g)?'授权中':g.start>today()?'待生效':'已过期')+'</td><td><button data-dsa-edit="'+u.id+'">编辑</button><button class="danger" data-dsa-revoke="'+u.id+'">取消授权</button></td></tr>'}).join('')+(filtered.length?'':'<tr><td colspan="7" class="dsa-empty">暂无符合条件的授权记录</td></tr>')+'</tbody></table>';main.querySelectorAll('[data-dsa-edit]').forEach(b=>b.onclick=()=>form(grants.find(g=>g.user===b.dataset.dsaEdit)));main.querySelectorAll('[data-dsa-revoke]').forEach(b=>b.onclick=()=>{if(!owner(source)&&!isSuperAdmin())return;if(confirm('确定取消此用户的数据源权限？')){mutate(source,r=>r.grants=r.grants.filter(g=>g.user!==b.dataset.dsaRevoke));list();refresh(manager);syncAfterChange(manager)}})}main.querySelector('[data-dsa-list-dept]').onchange=rows;main.querySelector('[data-dsa-list-search]').oninput=rows;rows();
 }
 layer.querySelector('[data-dsa-close]').onclick=()=>layer.remove();layer.querySelectorAll('[data-dsa-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.dsaTab));form();
}
function mount(manager){if(manager.dataset.dsaMounted)return;manager.dataset.dsaMounted='1';current();manager.dataset.dsAccessTab='owned';const pane=manager.querySelector('.ds-connected-pane'),controls=document.createElement('div');controls.className='dsa-list-controls';controls.innerHTML='<nav><button class="active" data-dsa-scope="owned">本人创建</button><button data-dsa-scope="shared">他人授权</button></nav>';pane.querySelector('header').after(controls);controls.querySelectorAll('[data-dsa-scope]').forEach(b=>b.onclick=()=>{manager.dataset.dsAccessTab=b.dataset.dsaScope;controls.querySelectorAll('[data-dsa-scope]').forEach(n=>n.classList.toggle('active',n===b));refresh(manager)});refresh(manager);if(!B.sources().some(s=>visible(s,'owned'))){const shared=controls.querySelector('[data-dsa-scope="shared"]');shared.click()}mountAdmin(manager)}
// 日常左栏数据源卡片上的两档权限轻标识（数据 BP 等非超管可见）；仅在内容变化时改 DOM，避免触发观察器死循环
function decorateCards(){const supers=isSuperAdmin();document.querySelectorAll('.ds-manager .ds-connected-card').forEach(card=>{const existing=card.querySelector('.dsa-perm-tag');if(supers){existing?.remove();return}const source=B.sources().find(s=>s.id===card.dataset.dsId);if(!source){existing?.remove();return}const level=permissionLevel(source);if(level!=='manage'&&level!=='use'){existing?.remove();return}const host=card.querySelector('.ds-connected-info');if(!host)return;const label=level==='manage'?'管理权限':'使用权限';if(existing){if(existing.textContent!==label){existing.textContent=label;existing.className='dsa-perm-tag '+(level==='manage'?'manage':'use')}return}const tag=document.createElement('span');tag.className='dsa-perm-tag '+(level==='manage'?'manage':'use');tag.textContent=label;host.append(tag)})}
function syncAfterChange(manager){decorateCards()}
// Enforce the same boundaries on both the list menu and the detail actions.
document.addEventListener('click',e=>{const manager=e.target.closest('.ds-manager');if(!manager)return;const button=e.target.closest('[data-ds-delete],[data-ds-edit],[data-ds-allocate],[data-ds-sync],[data-ds-incremental-sync],[data-ds-authorize]');if(!button)return;const id=button.closest('[data-ds-id]')?.dataset.dsId,source=B.sources().find(s=>s.id===id),op=button.hasAttribute('data-ds-delete')?'delete':button.hasAttribute('data-ds-authorize')?'authorize':button.hasAttribute('data-ds-edit')?'edit':button.hasAttribute('data-ds-sync')||button.hasAttribute('data-ds-incremental-sync')?'sync':'allocate';if(!source||!allowed(source,op)){e.preventDefault();e.stopImmediatePropagation();return}if(op==='authorize'){e.preventDefault();e.stopImmediatePropagation();dialog(manager,source)}},true);
window.KnoraDataSourceAccess={current,owner,allowed,visible,hasAccess:()=>B.sources().some(s=>allowed(s,'manage')),mount,authorize:dialog,ownerName:s=>users.find(u=>u.id===record(s).owner)?.name||record(s).owner,isSuperAdmin,permissionLevel,bpMembers,grantOf,decorateCards};

/* ================= 超管专属「数据源管理」态：全量数据源 + 数据 BP 权限分配 ================= */
function mountAdmin(manager){
 if(manager.dataset.dsaAdminMounted)return;manager.dataset.dsaAdminMounted='1';
 const header=manager.querySelector('.ds-manager-header'),title=header.querySelector('.ds-manager-title'),sub=title.querySelector('p');
 const subText=sub?sub.textContent:'';
 const body=manager.querySelector('.ds-manager-body');
 const view=document.createElement('main');view.className='dsa-admin-view';view.hidden=true;
 view.innerHTML='<aside class="dsa-admin-left"><header><b>全部数据源 (<em data-dsa-src-count>0</em>)</b><button type="button" class="dsa-add-src" data-dsa-add>＋ 新增数据源</button></header><div class="dsa-admin-filters"><label class="dsa-admin-search"><i>⌕</i><input data-dsa-admin-search placeholder="搜索名称 / 类型 / 连接地址 / 创建人" aria-label="搜索数据源"></label><label class="dsa-bp-filter-wrap"><span>按数据 BP 筛选</span><select data-dsa-bp-filter aria-label="按数据 BP 筛选"><option value="">全部数据 BP</option><option value="none">未分配 BP</option>'+bpMembers().map(u=>'<option value="'+u.id+'">'+esc(u.name)+'</option>').join('')+'</select></label></div><div class="dsa-admin-list"></div></aside><section class="dsa-admin-right"><div class="dsa-admin-src-head"></div><div class="dsa-admin-bp-panel"></div></section>';
 body.after(view);
 const leftList=view.querySelector('.dsa-admin-list'),srcHead=view.querySelector('.dsa-admin-src-head'),bpPanel=view.querySelector('.dsa-admin-bp-panel');
 let open=false,srcId=null,word='',bpFilter='',permFilter='',deptFilter='',memberWord='';
 // 进出合一按钮：仅超级管理员可见，日常态与管理态同一 DOM 同一位置
 const btn=document.createElement('button');btn.id='btn-toggle-ds-manage';btn.type='button';btn.dataset.uumsPerm='dataSourceAuthManage';btn.title='唯一进出按钮 · 仅超级管理员可见（UUMS：dataSourceAuthManage）';btn.innerHTML='<i>⚙</i><span>数据源管理</span>';
 function syncToggle(){const want=isSuperAdmin();if(want&&!btn.isConnected){header.querySelector('.ds-manager-close').before(btn)}else if(!want&&btn.isConnected){btn.remove();if(open)exit()}}
 syncToggle();manager._dsaSyncToggle=syncToggle;
 function enter(){open=true;manager.setAttribute('data-dsa-admin','1');body.hidden=true;view.hidden=false;btn.classList.add('active');btn.innerHTML='<i>←</i><span>退出数据源管理</span>';if(sub)sub.textContent='超管全量数据源与数据 BP 权限管理 · 调整实时生效';const sources=B.sources();if(!sources.some(s=>s.id===srcId))srcId=sources[0]?.id||null;renderLeft();renderRight()}
 function exit(){open=false;manager.removeAttribute('data-dsa-admin');manager.removeAttribute('data-dsa-market');body.hidden=false;view.hidden=true;btn.classList.remove('active');btn.innerHTML='<i>⚙</i><span>数据源管理</span>';if(sub)sub.textContent=subText;view.querySelector('.dsa-market-back')?.classList.remove('dsa-show');refresh(manager)}
 btn.onclick=()=>open?exit():enter();
 // 新增数据源：复用原数据源接入市场（.ds-market-pane），支持返回管理态
 view.querySelector('[data-dsa-add]').onclick=()=>{manager.setAttribute('data-dsa-market','1');body.hidden=false;view.hidden=true;const market=manager.querySelector('.ds-market-pane'),detail=manager.querySelector('.st-source-detail');if(market)market.hidden=false;if(detail)detail.hidden=true;if(title.querySelector('h2'))title.querySelector('h2').textContent='新增数据源';if(sub)sub.textContent='选择数据源类型，创建新的连接信息 · 保存后返回权限管理';view.querySelector('.dsa-market-back')?.classList.add('dsa-show')};
 const backBtn=document.createElement('button');backBtn.type='button';backBtn.className='dsa-market-back';backBtn.textContent='‹ 返回数据源管理';backBtn.onclick=()=>{manager.removeAttribute('data-dsa-market');body.hidden=true;view.hidden=false;const market=manager.querySelector('.ds-market-pane');if(market)market.hidden=true;if(title.querySelector('h2'))title.querySelector('h2').textContent='数据源管理';if(sub)sub.textContent='超管全量数据源与数据 BP 权限管理 · 调整实时生效';backBtn.classList.remove('dsa-show');renderLeft();renderRight()};
 const heroDiv=manager.querySelector('.ds-market-hero>div');if(heroDiv)heroDiv.prepend(backBtn);
 view.querySelector('[data-dsa-admin-search]').oninput=e=>{word=e.target.value.trim();renderLeft()};
 view.querySelector('[data-dsa-bp-filter]').onchange=e=>{bpFilter=e.target.value;renderLeft()};
 function bpChips(source){const rows=record(source).grants.filter(g=>active(g)&&bpUser(g.user));return rows.length?rows.map(g=>'<span class="dsa-bp-chip'+(g.level==='manage'?' manage':'')+'">'+esc(userName(g.user))+'·'+(g.level==='manage'?'管理':'使用')+'</span>').join(''):'<span class="dsa-none-bp">未分配 BP</span>'}
 function renderLeft(){
  const q=word.toLowerCase();
  const filtered=B.sources().filter(s=>{const r=record(s);const creator=userById(r.owner);
   if(bpFilter==='none'){if(r.grants.some(g=>active(g)&&bpUser(g.user)))return false}
   else if(bpFilter&&!r.grants.some(g=>active(g)&&g.user===bpFilter))return false;
   if(!q)return true;
   const host=(s.connection&&s.connection.host)||'';
   return (s.name+' '+s.type+' '+(s.meta||'')+' '+host+' '+(creator?creator.name+' '+creator.id:'')).toLowerCase().includes(q)});
  view.querySelector('[data-dsa-src-count]').textContent=filtered.length;
  if(!filtered.some(s=>s.id===srcId))srcId=filtered[0]?.id||null;
  leftList.innerHTML=filtered.map(s=>{const r=record(s),creator=userById(r.owner),ok=s.status==='连接正常'||s.status==='同步成功';
   return '<article class="dsa-src-card'+(s.id===srcId?' active':'')+'" data-dsa-src="'+esc(s.id)+'" tabindex="0" role="button" aria-label="'+esc(s.name)+'">'+B.mark(s.type,s.brand)+'<div class="dsa-src-main"><div class="dsa-src-name"><b>'+esc(s.name)+'</b><span>'+esc(s.type)+'</span></div><small>'+esc(s.meta||'')+'</small><em class="'+(ok?'ok':'warn')+'"><i></i>'+esc(s.status||'')+'</em><div class="dsa-src-bps">'+bpChips(s)+'</div><small class="dsa-src-owner">创建人：'+esc(creator?creator.name:r.owner)+'</small></div></article>'}).join('')||'<div class="dsa-admin-empty">未找到匹配的数据源<br><small>请调整关键词或数据 BP 筛选条件</small></div>';
  leftList.querySelectorAll('[data-dsa-src]').forEach(card=>card.onclick=()=>{srcId=card.dataset.dsaSrc;renderLeft();renderRight()});
 }
 function grantRows(source){const r=record(source);const rows=r.grants.filter(g=>bpUser(g.user)).map(g=>({grant:g,user:bpUser(g.user),creator:false}));const creator=userById(r.owner);if(creator&&BP_IDS.includes(creator.id))rows.unshift({grant:null,user:creator,creator:true});return rows}
 function renderRight(){
  const source=B.sources().find(s=>s.id===srcId);
  if(!source){srcHead.innerHTML='<div class="dsa-right-placeholder">在左侧选择数据源后，在此管理该数据源已授权的数据 BP</div>';bpPanel.innerHTML='';return}
  const r=record(source),creator=userById(r.owner);
  srcHead.innerHTML=B.mark(source.type,source.brand)+'<div class="dsa-right-headinfo"><div class="dsa-right-name"><b>'+esc(source.name)+'</b><span>'+esc(source.type)+'</span></div><small>'+esc(source.meta||'')+'</small><div class="dsa-right-meta">连接状态：'+esc(source.status||'—')+'　·　创建人：'+esc(creator?creator.name+'（'+creator.id+'）':r.owner)+'</div></div>';
  const all=grantRows(source);
  const rows=all.filter(row=>{if(row.creator)return true;if(permFilter&&row.grant.level!==permFilter)return false;if(deptFilter&&row.user.dept!==deptFilter)return false;if(memberWord&&!(row.user.name+row.user.id).toLowerCase().includes(memberWord.toLowerCase()))return false;return true});
  const deptOptions='<option value="">全部部门</option>'+[...new Set(bpMembers().map(u=>u.dept))].map(d=>'<option '+(d===deptFilter?'selected':'')+'>'+esc(d)+'</option>').join('');
  bpPanel.innerHTML='<div class="dsa-bp-toolbar"><h3>已授权数据 BP (<span data-dsa-bp-count>'+rows.length+'</span>)<small>使用权限：仅查看与表分拨；管理权限：可编辑、同步与分拨</small></h3><select data-dsa-perm-filter aria-label="权限筛选"><option value="">全部权限</option><option value="use" '+(permFilter==='use'?'selected':'')+'>使用权限</option><option value="manage" '+(permFilter==='manage'?'selected':'')+'>管理权限</option></select><select data-dsa-dept-filter aria-label="部门筛选">'+deptOptions+'</select><input data-dsa-member-search placeholder="搜索姓名 / 工号" value="'+esc(memberWord)+'" aria-label="搜索成员"><button type="button" class="dsa-add-src" data-dsa-assign>＋ 分配数据 BP</button></div><div class="dsa-bp-table-wrap"></div>';
  const wrap=bpPanel.querySelector('.dsa-bp-table-wrap');
  const seg=(row)=>'<span class="dsa-perm-seg"><button type="button" data-dsa-level="use" '+(row.creator?'disabled':'')+' class="'+(row.grant?.level==='use'?'active use':'')+'">使用权限</button><button type="button" data-dsa-level="manage" '+(row.creator?'disabled':'')+' class="'+(row.creator||row.grant?.level==='manage'?'active manage':'')+'">管理权限</button></span>';
  wrap.innerHTML=rows.length?'<table class="dsa-bp-table"><thead><tr><th>数据 BP</th><th>所属部门</th><th>权限</th><th>有效期</th><th>授权人</th><th>状态</th><th>操作</th></tr></thead><tbody>'+rows.map(row=>{const g=row.grant,gabor=g?userName(g.grantor):'—';
   return '<tr><td><b>'+esc(row.user.name)+'</b><small>'+esc(row.user.id)+'</small>'+(row.creator?'<span class="dsa-creator-tag">创建者</span>':'')+'</td><td>'+esc(row.user.dept)+'</td><td>'+seg(row)+'</td><td>'+(g?(g.start?esc(g.start)+' 至 '+esc(g.end):'长期有效'):'长期有效')+'</td><td>'+esc(gabor)+'</td><td>'+(row.creator?'<span class="dsa-status-tag on">创建者</span>':active(g)?'<span class="dsa-status-tag on">授权中</span>':g.start>today()?'<span class="dsa-status-tag pending">待生效</span>':'<span class="dsa-status-tag expired">已过期</span>')+'</td><td class="dsa-row-actions">'+(row.creator?'<span class="dsa-none-status">—</span>':'<button type="button" class="dsa-link" data-dsa-validity="'+esc(row.user.id)+'">编辑有效期</button><button type="button" class="dsa-link danger" data-dsa-remove="'+esc(row.user.id)+'">移除</button>')+'</td></tr>'}).join('')+'</tbody></table>':'<div class="dsa-bp-empty"><b>暂未分配数据 BP</b><span>分配后，对应成员可在此数据源下进行查看与表分拨</span><button type="button" class="dsa-add-src" data-dsa-assign>＋ 分配数据 BP</button></div>';
  bpPanel.querySelector('[data-dsa-perm-filter]').onchange=e=>{permFilter=e.target.value;renderRight()};
  bpPanel.querySelector('[data-dsa-dept-filter]').onchange=e=>{deptFilter=e.target.value;renderRight()};
  bpPanel.querySelector('[data-dsa-member-search]').oninput=e=>{memberWord=e.target.value.trim();renderRight()};
  bpPanel.querySelectorAll('[data-dsa-assign]').forEach(b=>b.onclick=()=>assignDialog(source));
  wrap.querySelectorAll('[data-dsa-level]').forEach(b=>b.onclick=()=>{if(b.disabled)return;const id=b.closest('tr')?.querySelector('[data-dsa-remove]')?.dataset.dsaRemove;if(!id)return;const level=b.dataset.dsaLevel;mutate(source,r=>{const g=r.grants.find(g=>g.user===id);if(g)g.level=level});B.toast('已将 '+userName(id)+' 的权限切换为「'+(level==='manage'?'管理权限':'使用权限')+'」');renderRight();renderLeft()});
  wrap.querySelectorAll('[data-dsa-remove]').forEach(b=>b.onclick=()=>{const id=b.dataset.dsaRemove;if(confirm('确定移除 '+userName(id)+' 在该数据源的数据 BP 权限？移除后立即生效。')){mutate(source,r=>r.grants=r.grants.filter(g=>g.user!==id));B.toast('已移除 '+userName(id)+' 的数据 BP 权限');renderRight();renderLeft()}});
  wrap.querySelectorAll('[data-dsa-validity]').forEach(b=>b.onclick=()=>validityDialog(source,b.dataset.dsaValidity));
 }
 function validityDialog(source,userId){
  const g=grantOf(source,userId);if(!g)return;
  const layer=document.createElement('div');layer.className='dsa-layer';layer.innerHTML='<section class="dsa-dialog dsa-validity-dialog" role="dialog" aria-modal="true" aria-label="编辑有效期"><header><div><h2>编辑有效期</h2><p>授权对象：'+esc(userName(userId))+'（'+esc(userId)+'） · '+esc(source.name)+'</p></div><button data-dsa-close aria-label="关闭">×</button></header><main><div class="dsa-settings"><b>有效期</b><div class="dsa-dates"><input type="date" data-dsa-start value="'+esc(g.start||'')+'" aria-label="授权开始日期"><span>至</span><input type="date" data-dsa-end value="'+esc(g.end||'')+'" aria-label="授权结束日期"></div><small>不填表示长期有效</small><p data-dsa-error class="dsa-error" role="alert"></p></div></main><footer><button data-dsa-cancel>取消</button><button class="primary" data-dsa-save>保存</button></footer></section>';manager.append(layer);
  layer.querySelector('[data-dsa-close]').onclick=()=>layer.remove();layer.querySelector('[data-dsa-cancel]').onclick=()=>layer.remove();
  layer.querySelector('[data-dsa-save]').onclick=()=>{const start=layer.querySelector('[data-dsa-start]').value,end=layer.querySelector('[data-dsa-end]').value;if(start&&end&&start>end){layer.querySelector('[data-dsa-error]').textContent='请填写完整有效期，或全部留空表示长期有效';return}mutate(source,r=>{const t=r.grants.find(x=>x.user===userId);if(t){t.start=start;t.end=end}});layer.remove();B.toast('已更新 '+userName(userId)+' 的有效期');renderRight();renderLeft()};
 }
 function assignDialog(source){
  const layer=document.createElement('div');layer.className='dsa-layer';layer.innerHTML='<section class="dsa-dialog dsa-assign-dialog" role="dialog" aria-modal="true" aria-label="分配数据 BP"><header><div><h2>分配数据 BP</h2><p>授权资源：'+esc(source.name)+'</p></div><button data-dsa-close aria-label="关闭">×</button></header><main><div class="dsa-assign-grid"><section class="dsa-card"><h3>选择数据 BP 成员（UUMS 角色成员池）</h3><div class="dsa-settings"><div class="dsa-filter"><select data-dsa-member-dept><option value="">全部部门</option>'+[...new Set(bpMembers().map(u=>u.dept))].map(d=>'<option>'+esc(d)+'</option>').join('')+'</select><input data-dsa-member-word placeholder="搜索工号 / 姓名"></div><div data-dsa-member-table></div></div></section><section class="dsa-card"><h3>权限设置</h3><div class="dsa-settings"><b>权限类型</b><div class="dsa-perm-opts"><label class="dsa-perm-opt" data-dsa-perm-opt="use"><input type="radio" name="dsa-assign-perm" value="use"><span><b>使用权限</b><small>仅可查看数据源并进行库表分拨，不可修改数据源配置或执行同步。</small></span></label><label class="dsa-perm-opt active" data-dsa-perm-opt="manage"><input type="radio" name="dsa-assign-perm" value="manage" checked><span><b>管理权限</b><small>可编辑数据源、执行同步及分发数据表；授权与删除数据源仅限创建者操作。</small></span></label></div><b>有效期</b><div class="dsa-dates"><input type="date" data-dsa-start aria-label="授权开始日期"><span>至</span><input type="date" data-dsa-end aria-label="授权结束日期"></div><small>不填表示长期有效</small><p data-dsa-error class="dsa-error" role="alert"></p></div></section></div></main><footer><span data-dsa-count>已选择 0 位成员</span><button data-dsa-cancel>取消</button><button class="primary" data-dsa-confirm>确认分配</button></footer></section>';manager.append(layer);
  const main=layer.querySelector('main'),footer=layer.querySelector('footer');let chosen=new Set(),dept='',word='';
  const owner=record(source).owner;
  function renderMembers(){const rows=bpMembers().filter(u=>u.id!==owner&&(!dept||u.dept===dept)&&(!word||(u.id+u.name).toLowerCase().includes(word.toLowerCase())));
   main.querySelector('[data-dsa-member-table]').innerHTML='<div class="dsa-member-wrap"><table><thead><tr><th></th><th>工号</th><th>姓名</th><th>所属部门</th><th>当前权限</th></tr></thead><tbody>'+rows.map(u=>{const g=grantOf(source,u.id),granted=!!g;
    return '<tr'+(granted?' class="granted"':'')+'><td><input type="checkbox" data-dsa-member="'+u.id+'" '+(granted?'disabled checked':'')+'></td><td>'+esc(u.id)+'</td><td>'+esc(u.name)+'</td><td>'+esc(u.dept)+'</td><td>'+(granted?'<span class="dsa-assigned-chip">已授权·'+(g.level==='manage'?'管理':'使用')+'</span>':'<span class="dsa-none-status">—</span>')+'</td></tr>'}).join('')+(rows.length?'':'<tr><td colspan="5" class="dsa-empty">暂无匹配的数据 BP 成员</td></tr>')+'</tbody></table></div>';
   footer.querySelector('[data-dsa-count]').textContent='已选择 '+chosen.size+' 位成员';
   main.querySelectorAll('[data-dsa-member]').forEach(c=>c.onchange=()=>{c.checked?chosen.add(c.dataset.dsaMember):chosen.delete(c.dataset.dsaMember);footer.querySelector('[data-dsa-count]').textContent='已选择 '+chosen.size+' 位成员'})}
  main.querySelector('[data-dsa-member-dept]').onchange=e=>{dept=e.target.value;renderMembers()};
  main.querySelector('[data-dsa-member-word]').oninput=e=>{word=e.target.value.trim();renderMembers()};
  main.querySelectorAll('[data-dsa-perm-opt] input').forEach(radio=>radio.onchange=()=>main.querySelectorAll('[data-dsa-perm-opt]').forEach(n=>n.classList.toggle('active',n.querySelector('input').checked)));
  layer.querySelector('[data-dsa-close]').onclick=()=>layer.remove();layer.querySelector('[data-dsa-cancel]').onclick=()=>layer.remove();
  footer.querySelector('[data-dsa-confirm]').onclick=()=>{
   const level=main.querySelector('[data-dsa-perm-opt] input:checked').value,start=layer.querySelector('[data-dsa-start]').value,end=layer.querySelector('[data-dsa-end]').value,error=layer.querySelector('[data-dsa-error]');
   if(start&&end&&start>end){error.textContent='请填写完整有效期，或全部留空表示长期有效';return}
   if(!chosen.size){error.textContent='请至少选择一位数据 BP 成员';return}
   mutate(source,r=>{chosen.forEach(id=>{if(!r.grants.some(g=>g.user===id))r.grants.push({user:id,grantor:account,start,end,level})})});
   const count=chosen.size;chosen.clear();layer.remove();B.toast('已为 '+count+' 位成员分配「'+(level==='manage'?'管理权限':'使用权限')+'」');renderRight();renderLeft()};
  renderMembers();
 }
}
// 角色视角脚本为动态 defer 加载，可能在弹窗挂载后才写入 body class；届时再确认按钮可见性与卡片轻标识
new MutationObserver(()=>{document.querySelectorAll('.ds-manager').forEach(manager=>{manager._dsaSyncToggle?.()});decorateCards()}).observe(document.body,{attributes:true,attributeFilter:['class']});
new MutationObserver(()=>queueMicrotask(decorateCards)).observe(document.body,{childList:true,subtree:true});
})();
