(function(){
'use strict';
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))||fallback}catch(e){return fallback}};
const esc=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const normalize=s=>String(s||'').trim().replace(/^赛豆企业空间$/,'赛豆企业').replace(/^赛力斯企业空间$/,'赛力斯集团');
const parts=p=>String(p||'').split('/').map(normalize).filter(Boolean);
const fact=t=>['entity','relation','event'].includes(t);
const type=t=>({'实体':'entity','关系':'relation','事件':'event','本体':'entity','ontology':'entity','Action':'action','流程':'flow','logic':'flow','智能体':'agent','reasoning':'agent'}[t]||t);
function config(space){const all=read('knora:space-permission-mechanism:v1',{});return Object.assign({publishLocal:true,publishDescendants:false,visible:true,editable:false,ontologyUse:'individual',agentUse:'individual'},all[normalize(space)]||{})}
function target(path){const chain=parts(path);return {name:chain.at(-1),path:chain.join(' / '),level:chain.length===1?'enterprise':chain.length===2?'domain':'department'}}
function allowed(path){const chain=parts(path);return chain.map((_,i)=>target(chain.slice(0,i+1).join('/'))).filter((t,i)=>config(t.name)[i===chain.length-1?'publishLocal':'publishDescendants'])}
function within(path,scope){const a=parts(path),b=parts(scope);return b.length>0&&b.every((v,i)=>a[i]===v)}
const uses={all:'全企业成员',space:'本空间及子空间成员',individual:'需单独配置'};
function summary(dest){const c=config(dest.name);return '<div class="osp-summary"><b>发布后权限</b><p>项目默认可见与引用：'+(c.visible?'开启':'关闭')+'；实体关系事件默认可编辑：'+(c.editable?'开启':'关闭')+'</p><p>本体默认使用范围：'+uses[c.ontologyUse]+'；智能体默认使用范围：'+uses[c.agentUse]+'</p><small>项目共享权限不等于用户数据权限。对象授权可单独调整，数据查询与行权限取交集。</small></div>'}
function choices(model,value='view',attr='data-osp-permission') {return '<span class="osp-permission"><select '+attr+'="'+esc(model.id)+'" aria-label="'+esc(model.name)+'申请权限"><option value="view" '+(value==='view'?'selected':'')+'>可见/引用</option>'+(fact(model.type)?'<option value="edit" '+(value==='edit'?'selected':'')+'>编辑</option>':'')+'</select><span class="osp-help" tabindex="0" aria-label="权限说明">?<span role="tooltip">可见/引用：项目可看到并引用对象，不自动获得用户数据权限。'+(fact(model.type)?'编辑：同时获得可见/引用，可修改模型、配置映射、同步数据并发起发布；不能删除其他项目对象。':'Action、流程、智能体不能申请编辑权限。')+'</span></span></span>'}
function picker(host,models,values){
 host.innerHTML=models.length?'<div class="osp-batch-permissions"><h4>申请权限</h4><span>批量设置已选资源</span><button type="button" data-osp-batch="view">全部设为可见/引用</button><button type="button" data-osp-batch="edit" '+(models.some(m=>fact(m.type))?'':'disabled')+'>实体关系事件设为可编辑</button></div>'+models.map(m=>'<div class="osp-application-row"><span>'+esc(m.name)+'</span>'+choices(m,values[m.id]||'view')+'</div>').join('')+'<small>可逐项调整；Action、流程、智能体仅支持可见/引用，批量设置编辑时自动跳过。审批调整不会撤销已有单独授权。</small>':'';
 host.querySelectorAll('[data-osp-permission]').forEach(s=>s.onchange=()=>values[s.dataset.ospPermission]=s.value);
 host.querySelectorAll('[data-osp-batch]').forEach(b=>b.onclick=()=>{models.forEach(m=>{if(b.dataset.ospBatch==='view'||fact(m.type))values[m.id]=b.dataset.ospBatch});picker(host,models,values)});
}
const authKey='knora:ontology-object-user-policy:v1';
function auth(item,space){
 const mode=config(space)[type(item.type||item.kind)==='agent'?'agentUse':'ontologyUse'];
 if(item._ospAuth&&(item.objectOverride||item.defaultUserScope===mode))return item;
 const saved=read(authKey,{})[item.id];if(saved)Object.assign(item,saved);
 if(!item.ontologyGrants){const legacy=!item.id.startsWith('ontology-model-');item.ontologyGrants=legacy?[{id:'ontology-grant-role',objectType:'角色',name:'普通成员',org:space,permission:fact(item.type)?'查看':'使用',range:fact(item.type)?'全部属性':'使用权限',fields:[],period:'长期有效'},{id:'ontology-grant-user',objectType:'用户',name:'张敏',org:'客户运营部',permission:fact(item.type)?'查看':'使用',range:fact(item.type)?'全部属性':'使用权限',fields:[],period:'2026-10-05 至 2027-10-04'}]:[];}
 if(!item.objectOverride){
  item.ontologyGrants=item.ontologyGrants.filter(g=>!g.id.startsWith('space-default-'));
  if(mode!=='individual')item.ontologyGrants.push({id:'space-default-'+item.id,objectType:mode==='all'?'全体用户':'空间成员',name:mode==='all'?'全体用户':space+'及子空间成员',org:space,permission:fact(item.type)?'查看':'使用',range:fact(item.type)?'全部属性':'使用权限',fields:[],period:'长期有效',grantor:'空间默认配置'});
  item.ontologyVisibility={mode:mode==='all'?'all':'specified',start:'',end:''};item.defaultUserScope=mode;
 }
 if(!saved&&fact(item.type)&&!item.ontologyGrants.some(g=>g.id==='creator-'+item.id))item.ontologyGrants.push({id:'creator-'+item.id,objectType:'用户',name:item.creator||'陈宇',org:item.project||'来源项目',permission:'查看',range:'全部属性',fields:[],period:'长期有效',grantor:'创建者默认权限'});
 item._ospAuth=true;saveAuth(item,false);return item;
}
function saveAuth(item,override=true){if(override)item.objectOverride=true;const all=read(authKey,{});all[item.id]={ontologyGrants:item.ontologyGrants||[],ontologyVisibility:item.ontologyVisibility,defaultUserScope:item.defaultUserScope,objectOverride:!!item.objectOverride};localStorage.setItem(authKey,JSON.stringify(all))}
window.KnoraSpacePolicy={read,esc,normalize,parts,fact,type,config,target,allowed,within,uses,summary,choices,picker,auth,saveAuth};
})();
