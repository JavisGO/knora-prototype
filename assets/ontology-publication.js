(function () {
  'use strict';
  // Model versions and space publication have separate lifecycles.
  const MODEL_TYPES = ['entity', 'relation', 'event'];
  const P=window.KnoraSpacePolicy;
  const STORE = 'knora:ontology-publication:v1';
  const CONFIG = 'knora:ontology-publication:approval';
  const esc = value => String(value == null ? '' : value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (_) { return fallback; } };
  const params = () => new URLSearchParams(location.search);
  const project = () => params().get('project') || localStorage.getItem('knora:lastProject') || 'personal';
  const personal = () => project() === 'personal';
  const kind = () => params().get('module');
  const label = type => ({entity:'实体',relation:'关系',event:'事件',action:'Action',flow:'流程',agent:'智能体'})[type] || '本体';
  const rootName = () => localStorage.getItem('knora:tenant') === 'sailisi' ? '赛力斯集团' : '赛豆企业';
  const normalize = value => String(value || '').trim().replace(/^赛豆企业空间$/, '赛豆企业').replace(/^赛力斯企业空间$/, '赛力斯集团');
  const parts = path => String(path || '').split('/').map(normalize).filter(Boolean);
  function projectPath() {
    const row = Array.from(document.querySelectorAll('#projectTree [data-project]')).find(row => row.dataset.project === project());
    return row?.querySelector('small')?.textContent.trim() || window.KnoraSpacePublisher?.projectSpace().path || rootName();
  }
  const target=path=>P.target(path);
  const levelLabel = level => ({enterprise:'企业级本体',domain:'业务域级本体',department:'部门级本体',draft:'项目未发布本体'})[level]||'本体';
  function state() { const data=read(STORE, {models:[],requests:[],grants:[]});demoRequests().concat(demoEditRequests()).forEach(r=>{if(!data.requests.some(x=>x.id===r.id))data.requests.push(r);});return data; }
  function save(data,change) { window.GraphVersions?.capture(data,change); localStorage.setItem(STORE, JSON.stringify(data)); schedule();window.dispatchEvent(new Event('knora:ontology-publication-updated')); }
  function config(space) { return read(CONFIG, {})[normalize(space)] || {required:false,nodes:[]}; }
  function modelId(type, api, owner) { return [owner || project(), type, api].join(':'); }
  function seeds() {
    const groups=[
      ['enterprise-master','集团客户主数据项目','',[
        ['entity','group_customer_profile','集团客户主体'],['entity','group_legal_entity','企业法人'],['entity','group_organization','集团组织'],
        ['relation','customer_legal_entity','客户归属法人','group_customer_profile','group_legal_entity'],['relation','legal_organization','法人隶属组织','group_legal_entity','group_organization']]],
      ['marketing-master','营销客户模型项目','市场营销域',[
        ['entity','domain_customer_segment','客户分群'],['entity','domain_campaign_template','营销活动模板'],['entity','domain_touch_channel','触达渠道'],
        ['relation','segment_campaign','分群匹配活动','domain_customer_segment','domain_campaign_template'],['relation','campaign_channel','活动覆盖渠道','domain_campaign_template','domain_touch_channel']]],
      ['supply-master','供应链协同建模项目','供应链域',[
        ['entity','domain_supplier','供应商'],['entity','domain_material','采购物料'],['entity','domain_warehouse','仓储库位'],
        ['relation','supplier_material','供应商供应物料','domain_supplier','domain_material'],['relation','material_warehouse','物料存放库位','domain_material','domain_warehouse']]],
      ['innovation-master','智能营销能力建模项目','创新业务空间',[
        ['entity','domain_experiment','营销实验'],['entity','domain_strategy','推荐策略'],['entity','domain_audience','实验客群'],
        ['relation','experiment_strategy','实验采用策略','domain_experiment','domain_strategy'],['relation','strategy_audience','策略面向客群','domain_strategy','domain_audience']]],
      ['service-master','售后服务建模项目','服务运营域',[
        ['entity','domain_service_customer','服务客户'],['entity','domain_service_order','售后工单'],['entity','domain_service_station','服务网点'],
        ['relation','customer_service_order','客户提交工单','domain_service_customer','domain_service_order'],['relation','order_service_station','工单由网点处理','domain_service_order','domain_service_station']]]
    ];
    return groups.flatMap(([owner,projectName,domain,rows])=>rows.map(([type,api,name,sourceApi,targetApi])=>{
      const ownerPath=rootName()+(domain?' / '+domain:'');
      return {id:modelId(type,api,owner),type,api,name,ownerProject:owner,projectName,ownerPath,target:target(ownerPath),status:'已发布',visibility:'public',version:3,sourceApi,targetApi,demo:true,
        desc:sourceApi?rows.find(r=>r[1]===sourceApi)[2]+' → '+name+' → '+rows.find(r=>r[1]===targetApi)[2]:projectName+'维护的已发布'+(domain?'业务域':'企业')+'实体'};
    }));
  }
  function demoRequests() {
    const samples=seeds();
    return [
      {id:'op-demo-marketing-1115',owner:'marketing-master',api:'segment_campaign',reason:'修改客户分群与营销活动的匹配关系。\n补充适用渠道、活动有效期和客户层级说明。\n发布通过后，市场营销域及其下级项目使用更新后的域级本体。'},
      {id:'op-demo-enterprise-1115',owner:'enterprise-master',api:'group_credit_profile',reason:'新增企业级实体“集团信用档案”。\n定义统一信用编号、信用等级、评估日期与所属法人。\n供各业务域在客户经营与供应商管理中复用。'}
    ].map((item,i)=>{const model=samples.find(m=>m.api===item.api)||{id:modelId('entity',item.api,item.owner),type:'entity',api:item.api,name:'集团信用档案',ownerProject:item.owner,projectName:'集团客户主数据项目',ownerPath:rootName(),target:target(rootName()),status:'草稿',version:0};return {id:item.id,type:'publish',models:[model],target:model.target,visibility:'public',reason:item.reason,rule:{required:true,nodes:[{source:'本空间管理员',mode:'any',members:[model.target.name+'管理员']}]},node:0,votes:[],status:'审批中',project:item.owner,projectName:model.projectName,created:'2026-11-15 09:'+(i?'40':'20'),sample:true};});
  }
  function demoEditRequests() {
    const models=seeds().filter(m=>m.ownerProject==='marketing-master'&&['domain_customer_segment','segment_campaign'].includes(m.api));
    const base=models[0];
    models.push({...base,id:modelId('event','customer_segment_changed',base.ownerProject),type:'event',api:'customer_segment_changed',name:'客户分群变更事件',desc:'记录客户分群调整及原因。'});
    return [{id:'op-demo-edit-1116',type:'edit',models,project:'experience',projectName:'客户体验项目',applicant:'王晨',reason:'为客户体验分析完善客户分群定义及关联规则。\n申请共同维护客户分群实体、分群匹配活动关系和客户分群变更事件，补充体验指标与变更原因。',created:'2026-11-16 09:20:00',status:'审批中',node:0,votes:[],rule:{required:true,nodes:[{source:base.target.name+' · 空间管理员 / 本体管理员',mode:'any',members:[base.target.name+'空间管理员',base.target.name+'本体管理员']}]},sample:true}];
  }
  function requestProjectName(request) {
    return request.projectName || ({insight:'客户洞察项目',experience:'客户体验项目',channel:'渠道协同项目',ai:'智能营销项目'})[request.project] || request.project || '未记录';
  }
  function requestApplicant(request) { return request.applicant || (request.type==='edit'?'未记录（历史申请）':'陈宇'); }
  function currentApplicant() { return window.knoraRolePerspective?.config?.person || window.KnoraKnowledgeFeedback?.currentUser?.() || '陈宇'; }
  function approvalKind(request) { return request.type==='publish'?'ontology':'ontology-edit'; }
  function approvalLabel(request) { return request.type==='publish'?'本体发布':request.type==='edit'?'申请本体管理':'本体资源申请'; }
  function approvalRequests() { return state().requests.filter(r=>r.type!=='publish'||r.rule.required); }
  function editRequestLines(request) {
    return ['申请对象：',...request.models.map(m=>label(m.type)+'「'+m.name+'」 · '+m.api+' · 申请：'+permissionLabel(request.permissions?.[m.id]||'edit')+(request.approvedPermissions?' → 审批授予：'+permissionLabel(request.approvedPermissions[m.id]):'')),
      '申请项目：'+requestProjectName(request),'申请原因：\n'+(request.reason||'未填写'),
      '申请时间：'+request.created,'申请人：'+requestApplicant(request),
      '对象来源项目：'+[...new Set(request.models.map(m=>m.projectName))].join('、'),'审批归属：'+(request.target||request.models[0].target).path+' · 空间管理员或本体管理员'].join('\n');
  }
  function requestLines(request) {
    if(request.type!=='publish')return editRequestLines(request);
    const lines=['发起项目：'+(request.projectName||request.models[0].projectName)];
    request.models.forEach(m=>{
      lines.push((request.spaceOnly?'发布到空间 · V'+m.version:m.status==='草稿'||!m.version?'新增发布':'修改发布')+'：'+label(m.type)+'「'+m.name+'」 · '+m.api);
      if(m.definition){const d=m.definition;if(d.properties)lines.push('模型属性：'+d.properties.map(p=>(p.name||p[0]||'—')+'（'+(p.api||p[1]||'—')+'）').join('、'));if(d.desc)lines.push('模型说明：'+d.desc);}
      else if(m.desc)lines.push('内容说明：'+m.desc);
    });
    lines.push('目标空间：'+request.target.path+'（'+levelLabel(request.target.level)+'）');
    lines.push('发布后按目标空间的项目共享与默认用户授权配置生效。');
    if(request.reason)lines.push('变更说明：\n'+request.reason);
    return lines.join('\n');
  }
  function requestInfo(request) { return '<section class="op-publication-info"><h3>'+approvalLabel(request)+'审批通知</h3><p>'+esc(requestLines(request))+'</p></section>'; }
  function portalItems() {
    return approvalRequests().slice().reverse().flatMap(r=>['review','submitted'].filter(mode=>mode==='review'||requestApplicant(r)===currentApplicant()).map(mode=>({
      id:r.id+(mode==='submitted'?'-submitted':''),requestId:r.id,kind:approvalKind(r),mode,tag:approvalLabel(r),
      title:(r.type!=='publish'?approvalLabel(r):r.spaceOnly?'本体发布到空间':r.models.some(m=>m.version)?'本体修改发布':'本体首次发布')+' · '+r.models.map(m=>m.name).join('、'),
      desc:requestLines(r),source:requestProjectName(r),target:(r.target||r.models[0].target).path,
      applicant:requestApplicant(r),time:r.created,status:r.status==='审批中'?(mode==='review'?'待我审批':'审批中'):['发布中','已发布'].includes(r.status)?'已通过':r.status,
      resources:r.models.map(m=>({id:m.id,name:m.name,type:'本体',format:label(m.type),meta:levelLabel((r.target||m.target).level)}))
    })));

  }
  function markNoticeRead(id) {const data=state(),r=data.requests.find(r=>r.id===id);if(r&&!r.noticeRead){r.noticeRead=true;save(data);}}
  function publicationNotices() {
    const requests=approvalRequests().slice().reverse();
    const mask=modal('本体审批通知',requests.map(r=>'<button class="op-notice-card" data-op-notice="'+esc(r.id)+'"><b>'+approvalLabel(r)+' · '+esc(r.models.map(m=>m.name).join('、'))+' · '+esc(r.status)+'</b><p>'+esc(requestLines(r))+'</p><small>'+esc(r.created)+' · 查看审批详情 →</small></button>').join('')||'<p>暂无本体审批通知</p>','<a class="btn primary" href="portal-mine.html?tab=approval">进入我的审批待办</a><button class="btn" data-op-close>关闭</button>');
  }
  function refreshPublicationNotices() {
    const requests=approvalRequests(),pop=document.getElementById('approvalNotificationPop');
    if(pop){
      let anchor=pop.querySelector('header');
      requests.slice().reverse().forEach(r=>{let link=Array.from(pop.querySelectorAll('[data-op-notice]')).find(n=>n.dataset.opNotice===r.id);if(!link){link=document.createElement('a');link.dataset.opNotice=r.id;link.href='portal-mine.html?tab=approval&approvalKind='+approvalKind(r)+'&ontologyRequest='+encodeURIComponent(r.id);}if(anchor.nextElementSibling!==link)anchor.after(link);anchor=link;link.className='approval-notification-item op-publication-notice'+(r.noticeRead?'':' unread');const html='<i>本</i><span><b>'+approvalLabel(r)+'审批 · '+esc(r.models.map(m=>m.name).join('、'))+'</b><small>'+esc(requestLines(r))+'</small></span><em>'+esc(r.status)+'</em>';if(link.innerHTML!==html)link.innerHTML=html;});
      const unread=pop.querySelectorAll('.approval-notification-item.unread').length;setText(document.querySelector('#approvalNotificationTrigger .badge'),String(unread));setText(pop.querySelector('header small'),unread+' 条未读');
    }
    const bell=document.querySelector('.top-actions button:has(use[href="#bell"])');
    if(bell&&!personal()){bell.dataset.opNotificationTrigger='';bell.setAttribute('aria-label','本体审批通知');setText(bell.querySelector('.badge'),String(requests.filter(r=>!r.noticeRead).length));}
  }

  function ownModels() {
    return MODEL_TYPES.flatMap(type=>(window.KnoraOntologyModelCatalog?.(type)||[]).map((row,index)=>({id:modelId(type,row[1]),type,api:row[1],name:row[0],desc:row[2],ownerProject:project(),projectName:document.getElementById('currentProjectName')?.textContent||project(),ownerPath:projectPath(),target:target(parts(projectPath()).slice(0,2).join('/')),status:row[7]==='草稿'?'草稿':personal()||index===1?'已创建':'已发布',visibility:'public',version:row[7]==='草稿'?0:(type==='entity'&&row[1]==='customer_profile'?3:1)})));
  }
  function catalog() { const data=state(); return seeds().concat(ownModels()).filter(s => !data.models.some(m=>m.id===s.id)).concat(data.models); }
  function grantsFor(model,projectId=project()){return state().grants.filter(g=>g.modelId===model.id&&g.project===projectId)}
  function accessible(model) {
    if(model.ownerProject===project())return true;
    if(personal())return false;
    return model.status==='已发布'&&(grantsFor(model).length>0||(P.within(projectPath(),model.target?.path)&&P.config(model.target.name).visible));
  }
  function canEdit(model){return !!model&&(model.ownerProject===project()||(MODEL_TYPES.includes(model.type)&&accessible(model)&&(grantsFor(model).some(g=>!g.permission||g.permission==='edit')||(P.within(projectPath(),model.target.path)&&P.config(model.target.name).editable))));}
  function currentModel(id) {
    const explicit=params().get('ontologyModel');
    return explicit?catalog().find(m=>m.id===explicit&&accessible(m)):catalog().find(m=>(m.entityKey===id||m.api===id)&&m.ownerProject===project())||catalog().find(m=>(m.entityKey===id||m.api===id)&&accessible(m));
  }
  function canEditId(api) { return canEdit(currentModel(api)); }
  function cardModel(card, type) {
    const api=card.querySelector('.om-api')?.textContent.trim() || card.dataset.graphName || 'model';
    const existing=catalog().find(m=>m.id===card.dataset.opId) || catalog().find(m=>m.api===api&&m.ownerProject===project());
    return existing || {id:modelId(type,api),type,api,name:card.querySelector('h3,b')?.textContent.trim()||api,ownerProject:project(),projectName:document.getElementById('currentProjectName')?.textContent||project(),ownerPath:projectPath(),status:'草稿',target:target(parts(projectPath()).slice(0,2).join('/')),visibility:'public',version:0};
  }
  function notice(text) {
    document.querySelector('.op-toast')?.remove(); const node=document.createElement('div'); node.className='op-toast'; node.textContent=text;document.body.appendChild(node);setTimeout(()=>node.remove(),3200);
  }
  function modal(title, body, footer='') {
    document.querySelector('.op-mask')?.remove();const mask=document.createElement('div');mask.className='op-mask';
    mask.innerHTML='<section class="op-dialog" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><header><div><small>本体管理</small><h2>'+esc(title)+'</h2></div><button data-op-close aria-label="关闭">×</button></header><main>'+body+'</main><footer>'+footer+'</footer></section>';
    mask.addEventListener('click',e=>{if(e.target===mask||e.target.closest('[data-op-close]'))mask.remove();});document.body.appendChild(mask);return mask;
  }
  function definitionOf(model, released) {
    if(released||!model.draft) return model.definition||null;
    return model.draft||model.definition||null;
  }
  function textValue(value) {
    if(value===true) return '是';
    if(value===false||value==null||value==='') return '—';
    return Array.isArray(value)?value.map(textValue).join('、'):String(value);
  }
  function propertyRows(definition,type) {
    const source=type==='relation'?definition?.attributes||[]:definition?.properties||[];
    if(type==='relation') return source.map(p=>({key:p.api||p.name||'',fields:{'属性名称':p.name||'','API 名称':p.api||'','说明':p.desc||'—'}})).filter(p=>p.key);
    return source.map(p=>{
      const rule=p[6]||{},display=p[7]||{},indexes=['精确','全文','语义'].filter(key=>display[key]).join('、');
      if(Array.isArray(p)) return {key:p[1]||p[0]||'',fields:{'属性名称':p[0]||'','API 名称':p[1]||'','属性类型':p[2]||'字符串','业务角色':p[3]||'—','来源表':p[4]||'—','多值':display.multi?'是':'否','索引':indexes||'未设置','属性规则':rule.enabled||rule.maxLength||rule.defaultValue?'已配置':'未配置','说明':display.desc||p[8]||p[9]||'—'}};
      return {key:p.api||p.name||'',fields:{'属性名称':p.name||'','API 名称':p.api||'','属性类型':p.type||'字符串','业务角色':p.role||p.key||'—','来源表':p.table||'—','多值':p.multi?'是':'否','索引':p.index?.enabled||p.index?'已设置':'未设置','属性规则':p.rule?'已配置':'未配置','说明':p.desc||'—'}};
    }).filter(p=>p.key);
  }
  function mappingRows(definition,type) {
    if(type==='entity') return (definition?.fieldMappings||[]).map(m=>({key:m.table+'.'+m.field,fields:{'源表':m.table||'—','源字段':m.field||'—','本体属性':m.property||'—'}}));
    if(type!=='relation') return [];
    const mode=(definition?.mode||'junction')==='direct'?'主外键直连':'中间表';
    const tables=definition?.selectedTables||[];
    const rows=[{key:'relation-mode',fields:{'配置项':'映射方式','当前值':mode}}];
    if(tables.length) rows.push({key:'relation-tables',fields:{'配置项':'数据表','当前值':tables.join('、')}});
    if(mode==='主外键直连') {
      ['subject','object'].forEach(side=>{
        const table=definition?.[side+'Table']||'—',field=definition?.[side+'SourceField']||'—';
        rows.push({key:side+'-direct-key',fields:{'配置项':(side==='subject'?'主体':'客体')+'主键映射','当前值':table+'.'+field}});
      });
      const foreignSide=definition?.foreignSide==='object'?'object':'subject',targetSide=foreignSide==='subject'?'object':'subject';
      rows.push({key:'relation-cross-match',fields:{'配置项':'跨表匹配条件','当前值':(definition?.[foreignSide+'Table']||'—')+'.'+(definition?.foreignKey||'—')+' = '+(definition?.[targetSide+'Table']||'—')+'.'+(definition?.targetKey||'—')}});
    } else {
      tables.forEach(table=>{
        const binding=definition?.bindings?.[table]||{};
        rows.push({key:'binding-'+table+'-subject',fields:{'配置项':'主体引用 · '+table,'当前值':binding.subjectColumn||'—'}});
        rows.push({key:'binding-'+table+'-object',fields:{'配置项':'客体引用 · '+table,'当前值':binding.objectColumn||'—'}});
      });
    }
    (definition?.attributes||[]).forEach(attr=>{
      rows.push({key:'relation-attr-'+(attr.api||attr.name),fields:{'配置项':'属性映射 · '+(attr.name||'—'),'当前值':attr[definition?.mode||'junction']||'—'}});
    });
    return rows;
  }
  function baseRows(model) {
    const current=model.definition,next=model.draft||model.definition;
    return [
      {key:'name',label:'名称',before:current?.name||model.name,after:next?.name||model.name},
      {key:'api',label:'API 名称',before:current?.api||model.api,after:next?.api||model.api},
      {key:'tags',label:'标签',before:current?.tags||'—',after:next?.tags||'—'},
      {key:'desc',label:'业务说明',before:current?.desc||model.desc,after:next?.desc||model.desc}
    ];
  }
  function modelCatalogRow(model) {
    return (window.KnoraOntologyModelCatalog?.(model.type)||[]).find(row=>row[1]===model.api);
  }
  function modelDataVolume(model) {
    return modelCatalogRow(model)?.[4]||'';
  }
  function modelApiName(api) {
    return catalog().find(m=>m.api===api)?.name||api||'—';
  }
  function configLabel(key) {
    return {subject:'主体实体',object:'客体实体',subjectNote:'主体引用说明',objectNote:'客体引用说明',
      combineMode:'多源融合方式',conflictMode:'冲突处理策略',tablePriority:'数据表优先级',nullPolicy:'空值处理策略',
      virtualTables:'虚拟表',relatedRelations:'关联关系',relatedEvents:'关联事件',publishSync:'发布后同步数据'}[key]
      ||key.replace(/([A-Z])/g,' $1').replace(/^./,c=>c.toUpperCase());
  }
  function configValue(value) {
    if(value==null||value==='') return '—';
    if(Array.isArray(value)) return value.length?value.map(textValue).join('、'):'—';
    if(typeof value==='boolean') return value?'开启':'关闭';
    if(typeof value==='object') {
      const values=Object.entries(value).map(([key,item])=>key+'：'+textValue(item));
      return values.length?values.join('；'):'—';
    }
    return textValue(value);
  }
  function definitionContentRows(model,definition) {
    const rows=[],type=model.type;
    const add=(category,key,label,value)=>rows.push({key:category+':'+key,item:category+'：'+label,value:configValue(value)});
    const addFields=(category,source,prefix='')=>Object.entries(source.fields).forEach(([field,value])=>add(category,prefix+field,(source.fields['属性名称']||source.fields['配置项']||source.key)+' · '+field,value));
    baseRows({...model,definition:null,draft:definition}).forEach(row=>add('基础信息',row.key,row.label,row.after));
    if(type==='relation') {
      add('关系结构','subject','主体实体',modelApiName(definition?.subject||model.sourceApi));
      add('关系结构','object','客体实体',modelApiName(definition?.object||model.targetApi));
      add('关系结构','subjectNote','主体引用说明',definition?.subjectNote);
      add('关系结构','objectNote','客体引用说明',definition?.objectNote);
    }
    propertyRows(definition,type).forEach(source=>addFields('属性变更',source,'property:'));
    mappingRows(definition,type).forEach(source=>addFields('映射配置变更',source,'mapping:'));
    if(type==='entity') {
      add('数据映射配置','tables','映射源表',definition?.tables);
      add('数据映射配置','copyTables','属性复制来源表',definition?.copyTables);
      add('数据映射配置','mode','映射模式',definition?.mode);
      add('数据映射配置','publishSync','发布后同步数据',definition?.publishSync);
      add('数据映射配置','combineMode','多源融合方式',definition?.combineMode);
      add('数据映射配置','conflictMode','冲突处理策略',definition?.conflictMode);
      add('数据映射配置','tablePriority','数据表优先级',definition?.tablePriority);
      add('数据映射配置','nullPolicy','空值处理策略',definition?.nullPolicy);
      add('数据映射配置','fusionRules','逐属性融合规则',definition?.fusionRules);
      Object.entries(definition?.virtualTables||{}).forEach(([key,table])=>add('数据映射配置','virtual:'+key,'虚拟表 · '+(table?.cn||key),(table?.name||key)+' · '+configValue(table?.fields?.length)+' 个字段'));
      add('本体关联','relatedRelations','关联关系',definition?.relatedRelations);
      add('本体关联','relatedEvents','关联事件',definition?.relatedEvents);
    }
    if(type==='event') {
      const known=new Set(['name','api','tags','desc','status','created','saved']);
      Object.entries(definition||{}).filter(([key])=>!known.has(key)&&typeof definition[key]!=='function').forEach(([key,value])=>add('事件配置',key,configLabel(key),value));
    }
    return rows;
  }
  function actualDefinitionRows(model) {
    if(!model.draft||!model.version) return [];
    const before=model.definition||{},after=model.draft,rows=[];
    const equal=(a,b)=>JSON.stringify(a??null)===JSON.stringify(b??null);
    const add=(item,value,requiresFlow=true)=>rows.push({item,value,requiresFlow});
    ['name','tags'].forEach(key=>{if(!equal(before[key]??model[key],after[key]))add(key==='name'?'修改名称':'修改标签',configValue(before[key]??model[key])+' → '+configValue(after[key]),false)});
    function attrs(d){return (model.type==='relation'?(d.attributes||[]):d.properties||d.attributes||[]).map(p=>Array.isArray(p)?{id:p.id,name:p[0],api:p[1],type:p[2],multi:!!p[7]?.multi,index:p[7]&&Object.fromEntries(['精确','全文','语义'].map(k=>[k,!!p[7][k]])),rule:p[6],desc:p[7]?.desc||p[8]||p[9]}:{id:p.id,name:p.name,api:p.api,type:p.type,multi:!!p.multi,index:p.index,rule:p.rule,desc:p.desc||p.description})}
    const old=attrs(before),next=attrs(after),used=new Set();
    next.forEach(n=>{const o=old.find(x=>!used.has(x)&&((n.id&&x.id===n.id)||(n.api&&x.api===n.api)))||old.find(x=>!used.has(x)&&x.name===n.name);
      if(!o){add('新增属性','新增“'+n.name+'”属性');return}used.add(o);
      Object.entries({name:'属性名称',api:'属性 API 名称',type:'属性类型',multi:'是否多值',index:'索引',rule:'属性规则',desc:'属性说明/描述'}).forEach(([key,title])=>{if(!equal(o[key],n[key]))add('编辑'+title,'“'+(n.name||n.api)+'”：'+configValue(o[key])+' → '+configValue(n[key]))});
    });
    old.filter(o=>!used.has(o)).forEach(o=>add('删除属性','删除“'+o.name+'”属性'));
    const source=d=>({tables:d.tables||d.selectedTables||[],subjectTable:d.subjectTable,objectTable:d.objectTable,copyTables:d.copyTables});
    const fields=d=>({fieldMappings:d.fieldMappings||[],bindings:d.bindings,subjectSourceField:d.subjectSourceField,objectSourceField:d.objectSourceField,foreignKey:d.foreignKey,targetKey:d.targetKey,mode:d.mode,attributes:(d.attributes||[]).map(p=>({api:p.api,junction:p.junction,direct:p.direct})).filter(p=>p.junction||p.direct)});
    const sourceText=d=>[...(d.tables||d.selectedTables||[]),d.subjectTable,d.objectTable,...(d.copyTables||[])].filter(Boolean).join('、')||'未配置';
    if(!equal(source(before),source(after)))add('源表变更',sourceText(before)+' → '+sourceText(after));
    const mappingText=d=>{const rows=mappingRows(d,model.type==='event'?'entity':model.type);return rows.map(r=>Object.values(r.fields).join(' · ')).join('；')||'未配置'};
    if(!equal(fields(before),fields(after)))add('映射字段变更',mappingText(before)+' → '+mappingText(after));
    return rows;
  }
  function needsNewFlow(model){return !!model.version&&actualDefinitionRows(model).some(row=>row.requiresFlow)}
  function mockDiff(model) {
    if(model.type==='entity') return [
      {item:'属性变更：修改客户等级枚举范围',value:'A / B / C → S / A / B / C',type:'修改',impact:'引用该属性的业务规则、看板筛选和智能体条件需要确认。',work:'业务规则负责人确认枚举含义'},
      {item:'属性变更：添加最近跟进时间属性',value:'日期时间 · 全文、精确、语义索引',type:'新增',impact:'现有查询不受影响，发布后新增属性可被检索。',work:'重建检索索引'},
      {item:'数据映射变更：扩展订单汇总来源',value:'customer_master → customer_master + order_summary',type:'修改',impact:'同步数据时需要合并多源字段，并按融合规则处理冲突。',work:'校验映射结果与数据融合规则'}
    ];
    if(model.type==='relation') return [
      {item:'关系变更：调整客体实体',value:'客户 → 集团客户主体',type:'修改',impact:'原关系实例需要按新端点模型核对主外键。',work:'校验历史关系数据与端点主键'},
      {item:'映射配置变更：扩展关系数据表',value:'customer_master → customer_master、customer_order',type:'修改',impact:'中间表关联字段变化时，数据同步口径会更新。',work:'重跑关系数据映射'},
      {item:'属性变更：添加有效期属性',value:'日期 · 无索引',type:'新增',impact:'不删除既有数据，只扩展关系属性。',work:'确认属性在下游展示中的含义'}
    ];
    return [
      {item:'事件载荷变更：添加触发字段',value:'客户等级 · 枚举',type:'新增',impact:'订阅方需要识别新增事件载荷字段。',work:'通知订阅方更新消费逻辑'},
      {item:'事件载荷变更：扩展变更前后值',value:'仅变更后 → 变更前 + 变更后',type:'修改',impact:'已有消费者可继续读取原字段，新增字段向后兼容。',work:'确认事件样例和权限'}
    ];
  }
  function mockImpact(model) {
    const volume=modelDataVolume(model)||({entity:'128,000',relation:'96,000',event:'24,000'})[model.type]||'待确认';
    if(model.type==='entity') return [
      {type:'实体',kind:'element',name:'产品目录',scope:'通过客户购买产品关系关联当前实体，关联查询受本次变更影响'},
      {type:'关系',kind:'element',name:'客户购买产品',scope:'客户主体与产品目录的关联模型',work:'核对新旧版本映射字段',owner:'数据工程组',risk:'中'},
      {type:'事件',kind:'element',name:'客户等级变更事件',scope:'订阅客户属性变化的消息流程',work:'确认新增枚举值是否触发通知',owner:'业务规则组',risk:'高'},
      {type:'数据',kind:'scope',name:model.name+'业务数据',scope:'当前版本按实体映射承载，发布后需重建索引并核对同步结果。',work:'核对同步批次的写入、失败和回溯记录',owner:'数据工程组',risk:'中',volume},
      {type:'Action',kind:'capability',name:'客户等级变更通知',scope:'使用客户等级作为执行条件',work:'更新执行条件样例并回归测试',owner:'客户运营组',risk:'高'},
      {type:'流程',kind:'capability',name:'高风险客户处置流程',scope:'按客户等级分流处置任务',work:'确认 S 级客户的流程分支',owner:'风控运营组',risk:'中'},
      {type:'智能体',kind:'capability',name:'客户经营分析助手',scope:'语义检索引用客户实体属性',work:'重建语义索引后验证问答',owner:'AI 应用组',risk:'低'},
      {type:'看板',kind:'capability',name:'客户经营工作台',scope:'筛选器、指标卡或列表字段引用实体属性',work:'核对展示字段和筛选口径',owner:'业务分析组',risk:'低'}
    ];
    if(model.type==='relation') return [
      {type:'实体',kind:'element',name:'产品目录',scope:'当前关系的客体实体，关联查询受关系属性及映射变更影响'},
      {type:'关系',kind:'element',name:'客户购买产品（正向）／产品被客户购买（反向）',scope:'同一关系的两个方向，共用关系标识，按一个关系对象统计'},
      {type:'实体',kind:'element',name:'客户主体',scope:'关系两端实体引用当前关系的主键和属性',work:'核对端点主键和唯一性',owner:'本体管理员',risk:'高'},
      {type:'数据',kind:'scope',name:model.name+'关系数据',scope:'端点或映射变化后需重建关系实例并校验数量。',work:'重跑映射并检查数据量',owner:'数据工程组',risk:'中',volume},
      {type:'数据映射',kind:'capability',name:'关系映射流程',scope:'按当前版本重建关系实例表',work:'检查端点主键和转换规则',owner:'数据工程组',risk:'中'},
      {type:'事件',kind:'element',name:'关系变更事件',scope:'端点变化可能影响事件载荷',work:'确认下游事件消费字段',owner:'业务规则组',risk:'中'},
      {type:'智能体',kind:'capability',name:'关联分析能力',scope:'图谱路径与语义检索结果变化',work:'验证典型关联问答',owner:'AI 应用组',risk:'低'}
    ];
    return [
      {type:'Action',kind:'capability',name:'事件触发动作',scope:'按事件载荷触发通知或写入',work:'确认新字段与执行条件',owner:'业务规则组',risk:'中'},
      {type:'流程',kind:'capability',name:'事件驱动流程',scope:'流程节点使用事件作为入口',work:'回归事件到流程的启动链路',owner:'流程管理员',risk:'中'},
      {type:'数据',kind:'scope',name:model.name+'事实数据',scope:'载荷变化会影响新批次事件数据的消费兼容性。',work:'核对新批次数据字段和样例',owner:'数据工程组',risk:'中',volume},
      {type:'订阅用户',kind:'capability',name:'已授权用户',scope:'通知和业务看板可能展示新字段',work:'发布变更说明给订阅方',owner:'空间管理员',risk:'低'}
    ];
  }
  function diffRows(model) {
    const rows=actualDefinitionRows(model);
    if(!rows.length) rows.push({item:'模型定义变更：重复发布确认',value:'当前版本与待发布版本一致',type:'无差异',impact:'未发现结构差异，可作为版本快照发布。',work:'确认发布说明'});
    return rows;
  }
  function actualImpact(model) {
    const all=catalog(),rows=[];
    if(model.type==='entity') {
      const related=all.filter(m=>m.type==='relation'&&(m.sourceApi===model.api||m.targetApi===model.api));
      related.forEach(r=>{const other=all.find(m=>m.type==='entity'&&m.api===(r.sourceApi===model.api?r.targetApi:r.sourceApi));if(other&&!rows.some(x=>x.objectId===other.id))rows.push({objectId:other.id,type:'实体',kind:'element',name:other.name,scope:'通过关系“'+r.name+'”关联当前实体，关联查询受本次变更影响'})});
      all.filter(m=>m.type==='relation'&&(m.sourceApi===model.api||m.targetApi===model.api)).forEach(m=>rows.push({
        type:'关系',kind:'element',name:m.name,scope:'目录中存在端点引用，关系模型会随本次实体版本一起核对。',
        work:'核对关系端点与映射字段',owner:'本体管理员',risk:'中',source:'实际引用'
      }));
    }
    if(model.type==='relation') {
      const source=all.find(m=>m.api===(model.draft?.subject||model.definition?.subject||model.sourceApi)),target=all.find(m=>m.api===(model.draft?.object||model.definition?.object||model.targetApi));
      all.filter(m=>m.type==='relation'&&m.id!==model.id&&((m.sourceApi===source?.api&&m.targetApi===target?.api)||(m.sourceApi===target?.api&&m.targetApi===source?.api))).forEach(m=>rows.push({type:'关系',kind:'element',name:m.name,scope:'与当前关系连接相同的两端实体，属于正向或反向关系。'}));
      [source,target].filter(Boolean).forEach(m=>rows.push({
        type:'实体',kind:'element',name:m.name,scope:'当前关系在目录中引用该实体作为端点。',
        work:'核对主键、唯一性和关联数据',owner:'数据工程组',risk:'中',source:'实际引用'
      }));
    }
    all.filter(m=>m.type==='event'&&JSON.stringify(m.definition||m.draft||'').includes(model.api)).forEach(m=>rows.push({
      type:'事件',kind:'element',name:m.name,scope:'事件定义在目录中引用当前模型的属性或标识。',
      work:'确认事件载荷字段和消费兼容性',owner:'业务规则组',risk:'中',source:'实际引用'
    }));
    return rows;
  }
  function impactRows(model) {
    if(!needsNewFlow(model))return [];
    const rows=actualImpact(model);
    mockImpact(model).forEach(sample=>{if(!rows.some(row=>row.type===sample.type))rows.push({...sample,source:'示例'})});
    const types=['实体','关系','事件','数据','Action','流程','智能体'];
    return rows.filter(row=>types.includes(row.type)).map(row=>row.type==='数据'?{...row,name:model.name+' · 全部实例数据',scope:'受影响实例数据数量：'+(row.volume?row.volume+' 条':'待统计')+'；属性信息、源数据表或映射字段变更，全部实例数据纳入重新处理或验证范围。'}:row);
  }
  function publicationExample(model,scenario='structure') {
    const relation=model.type==='relation',event=model.type==='event',key=relation?'attributes':'properties';
    const names=relation?['合作等级','历史备注','有效期']:event?['事件等级','历史备注','发生时间']:['客户等级','历史备注','最近跟进时间'];
    const table=relation?'customer_product_relation':event?'customer_event':'customer_master';
    const before={name:model.name,api:model.api,tags:['业务模型'],tables:[table],fieldMappings:[{table,field:'grade',property:'grade'}],[key]:[{id:'grade',name:names[0],api:'grade',type:'枚举',rule:{values:['A','B','C']},desc:'业务等级'},{id:'legacy',name:names[1],api:'legacy_note',type:'字符串'}]};
    if(relation){before.mode='junction';before.selectedTables=[table];before.bindings={[table]:{subjectColumn:'customer_id',objectColumn:'product_id'}}}
    const after=JSON.parse(JSON.stringify(before));
    if(scenario==='basic'){after.name=model.name+'（新版）';after.tags=['业务模型','重点运营']}
    else if(scenario==='structure'){after[key][0].rule.values.unshift('S');after[key][0].desc='业务等级，S 为重点关注';after[key].splice(1,1,{id:'followup',name:names[2],api:'effective_time',type:'日期时间'})}
    else if(scenario==='mapping'){after.tables=[table+'_v2'];after.fieldMappings=[{table:table+'_v2',field:'level_code',property:'grade'}];if(relation){after.selectedTables=after.tables;after.bindings={[table+'_v2']:{subjectColumn:'customer_code',objectColumn:'product_code'}}}}
    return {...model,version:scenario==='first'?0:model.version,definition:scenario==='first'?null:before,draft:after};
  }
  function releaseReview(models, exampleScenario, publishOptions={}) {
    const originalModels=models,exampleMode=models.every(m=>MODEL_TYPES.includes(m.type)&&!m.definition&&!m.draft);
    const building=models.every(m=>MODEL_TYPES.includes(m.type));
    const action=modelAction(models);
    if(exampleMode)models=models.map(m=>publicationExample(m,m.version?(exampleScenario==='failure'?'structure':exampleScenario||'structure'):'first'));
    const changes=models.flatMap(m=>actualDefinitionRows(m).map(r=>({...r,modelName:m.name}))),flows=models.filter(needsNewFlow),impacts=[];
    models.flatMap(impactRows).forEach(r=>{if(!impacts.some(x=>x.type===r.type&&x.name===r.name))impacts.push(r)});
    const countImpact=type=>new Set(impacts.filter(r=>r.type===type).map(r=>r.objectId||r.name)).size;
    const parseVolume=value=>{const text=String(value??'').replace(/[,，\s]/g,'').replace(/条$/,'');const match=text.match(/^(\d+(?:\.\d+)?)(k|m|万|亿)?$/i);if(!match)return null;return Math.round(Number(match[1])*({k:1000,m:1000000,'万':10000,'亿':100000000}[String(match[2]||'').toLowerCase()]||1))};
    const volumes=impacts.filter(r=>r.type==='数据').map(r=>parseVolume(r.volume));
    const dataCount=volumes.some(v=>v===null)?'待统计':volumes.reduce((sum,v)=>sum+v,0).toLocaleString('zh-CN');
    const summaryHtml=[['变更项',changes.length],['受影响实体',countImpact('实体')],['受影响关系',countImpact('关系')],['受影响事件',countImpact('事件')],['受影响数据',dataCount]].map(([title,value])=>'<article><b>'+esc(value)+'</b><span>'+title+'</span></article>').join('');
    const cards=models.map(m=>'<article class="op-release-model"><header><b>'+esc(m.name)+'</b><span>'+esc(label(m.type))+'</span><em>'+(m.version?'V'+m.version+' → V'+(m.version+1):'首次发布 · V1')+'</em></header><p>'+(!m.version?'首次发布，不生成新流程':needsNewFlow(m)?'涉及属性或映射变更，生成新流程':'不生成新流程')+'</p></article>').join('');
    const table=changes.length?'<div class="op-release-scroll"><table><thead><tr><th>变更内容项</th><th>内容值</th></tr></thead><tbody>'+changes.map(r=>'<tr><td><b>'+esc(r.item)+'</b>'+(models.length>1?'<small>'+esc(r.modelName)+'</small>':'')+'</td><td>'+esc(r.value)+'</td></tr>').join('')+'</tbody></table></div>':'<p class="op-release-note">'+(models.every(m=>!m.version)?'首次发布，不进行版本差异对比，不生成新流程。':'未发现本次发布范围内的变更，不生成新流程。')+'</p>';
    const impactHtml=flows.length?'<section class="op-release-section"><h3>影响范围</h3><p class="op-release-note">展示受影响的关联实体、正反向关系、关系两端实体及引用该元素的事件、Action、流程和智能体。数据按当前元素全部实例统计，关联对象的数据不重复累计。</p><div class="op-release-scroll"><table><thead><tr><th>影响类型</th><th>影响对象</th></tr></thead><tbody>'+impacts.map(r=>'<tr><td>'+esc(r.type)+'</td><td><b>'+esc(r.name)+'</b>'+(r.type==='数据'?'<small>实例数据数量：'+esc(r.volume?r.volume+' 条':'待统计')+'</small>':'')+'</td></tr>').join('')+'</tbody></table></div></section>':'';
    const mask=modal(building?action+' · 版本差异与影响':'版本差异与影响',(exampleMode&&models.some(m=>m.version)?'<label class="op-field">发布场景<select data-op-example><option value="structure">属性变更</option><option value="mapping">字段与属性映射变更</option>' + (models.length===1&&models[0].type==='entity'?'<option value="failure">属性变更 · 治理流程生成失败（演示）</option>':'') + '</select></label>':'')+'<section class="op-release-summary">'+summaryHtml+'</section><div class="op-release-models">'+cards+'</div><section class="op-release-section"><h3>本次发布变更</h3><p class="op-release-note">名称、标签变更不生成新流程；后续发布新增、删除、编辑属性或调整源表、映射字段时生成新流程。</p>'+table+'</section>'+impactHtml+'<aside class="op-release-warning"><b>是否继续发布？</b><p>'+(flows.length?'本次发布将为 '+flows.length+' 个元素生成新流程，请确认变更内容及影响范围。':'本次发布不生成新流程。')+' 原发布版本保留，数据同步单独执行。</p></aside>','<label class="op-release-confirm"><input type="checkbox" data-op-release-confirm>已确认本次发布内容'+(flows.length?'与影响范围':'')+'</label><button class="btn" data-op-close>返回修改</button><button class="btn primary" data-op-release-continue disabled>继续发布</button>');
    mask.querySelector('.op-dialog').classList.add('op-release-dialog');
    if(building){
      const walker=document.createTreeWalker(mask,NodeFilter.SHOW_TEXT);
      for(let n=walker.nextNode();n;n=walker.nextNode()){
        if(n.parentElement.closest('.op-release-scroll, .op-release-model header b'))continue;
        n.nodeValue=n.nodeValue.replaceAll('首次发布','首次创建').replaceAll('原发布版本','原模型版本').replaceAll('后续发布','后续更新').replaceAll('发布场景','变更场景').replaceAll('本次发布','本次模型构建').replace('是否继续发布？','是否继续'+action+'？').replace('继续发布',action);
      }
      mask.querySelector('.op-release-warning').insertAdjacentHTML('beforeend','<p>在项目中构建存储和索引。'+(personal()?'':'发布到空间需单独操作。')+'</p>');
    }
    const scenarioSelect=mask.querySelector('[data-op-example]');if(scenarioSelect){scenarioSelect.value=exampleScenario||'structure';scenarioSelect.onchange=()=>releaseReview(originalModels,scenarioSelect.value,publishOptions)}
    const check=mask.querySelector('[data-op-release-confirm]'),button=mask.querySelector('[data-op-release-continue]');check.onchange=()=>button.disabled=!check.checked;button.onclick=()=>building?buildModels(originalModels,models,exampleMode&&exampleScenario==="failure"):publish(models,{...publishOptions,releaseConfirmed:true});
  }
  const inSpace=m=>m.status==='已发布';
  const modelAction=models=>models.length&&models.every(m=>m.version)?'更新模型':models.some(m=>m.version)?'创建/更新模型':'创建模型';
  const pendingSpace=m=>state().requests.some(r=>r.type==='publish'&&['审批中','发布中'].includes(r.status)&&r.models.some(x=>x.id===m.id));
  function spaceIssue(m){
    if(!canEdit(m))return '没有编辑权限';
    if(inSpace(m))return '已发布到'+m.target.name+'，无需再次发布';
    if(!m.version)return '请先创建模型';
    if(pendingSpace(m))return '已提交空间发布申请';
    return '';
  }
  function buildModels(originals,reviewed,demoFailure=false,retryOf=null){
    const data=state(),action=modelAction(originals),time=new Date().toLocaleString('zh-CN');
    if(originals.some(m=>!canEdit(m)))return notice('需要模型编辑权限。');
    const models=originals.map((m,i)=>{
      const draft=m.draft,review=reviewed[i],version=(m.version||0)+1;
      const next={...m,name:draft?.name||m.name,api:draft?.api||m.api,desc:draft?.desc??m.desc,
        definition:draft||m.definition,status:inSpace(m)?'已发布':'已创建',version,target:m.target||target(projectPath())};
      delete next.draft;
      const entry={id:'build-'+m.id+'-'+version,retryOf,version:'V'+version,time,status:'发布成功',operator:currentApplicant(),
        target:m.projectName,changes:m.version?actualDefinitionRows(review):[{item:'首次创建',value:next.name}],
        impacts:impactRows(review).map(({type,name,volume})=>({type,name,volume})),props:next.definition?.properties||[],
        steps:['构建存储','构建索引','模型版本生效'].map(title=>({title,time,detail:next.name+' · V'+version}))};
      if(demoFailure && originals.length===1 && m.version){
        const reason='治理流程生成失败，当前模型版本未变。';
        (data.buildHistory??=[]).push({...entry,id:entry.id+'-failed-'+Date.now(),modelId:m.id,
          status:'发布失败',reason,canRetry:true,steps:[{title:'治理流程生成失败',detail:reason,time}]});
        return m;
      }
      (data.buildHistory??=[]).push({...entry,modelId:m.id});
      data.models=data.models.filter(x=>x.id!==m.id);data.models.push(next);
      if(inSpace(m))commitPublished({models:[next],target:m.target,visibility:m.visibility,applicant:currentApplicant(),spaceOnly:true},data);
      return next;
    });
    save(data);
    if(demoFailure){
      document.querySelector('.op-mask')?.remove();
      return notice('治理流程生成失败，当前模型版本未变。可在历史版本中重新发布。');
    }
    if(retryOf)return;
    const mask=modal(action+'成功','<div class="op-names">'+models.map(m=>'<span>'+esc(m.name)+' · V'+m.version+'</span>').join('')+'</div><ol class="op-progress">'+['构建存储','构建索引','模型版本生效'].map(step=>'<li class="done"><b>✓</b>'+step+'<small>已完成</small></li>').join('')+'</ol><p class="op-note">模型已生效，数据同步可单独执行。'+(personal()?'':models.every(inSpace)?'已保留原发布空间。':'未发布到空间的模型可在项目内使用。')+'</p>','<button class="btn primary" data-op-close>完成</button>');
    if(params().get('entityView')==='edit'&&kind()==='entity'){
      mask.querySelectorAll('[data-op-close]').forEach(b=>b.addEventListener('click',()=>{location.href='knowledge-base-management.html?'+new URLSearchParams({project:project(),module:'entity'});}));
    }
  }
  function publishSpace(models,options={}){
    if(personal())return notice('个人项目无需发布到空间。');
    for(const m of models){const issue=spaceIssue(m);if(issue)return notice(m.name+'：'+issue);}
    return publish(models,{...options,spaceOnly:true,releaseConfirmed:true});
  }
  function chainHtml(rule,spaceOnly=false) {
    const finish=spaceOnly?'发布到空间':'构建并发布模型';
    if(!rule.required) return '<div class="op-chain"><span>提交发布</span><i>→</i><span>无需审批</span><i>→</i><span>'+finish+'</span></div>';
    return '<div class="op-chain"><span>提交申请</span>'+rule.nodes.map((n,i)=>'<i>→</i><span><b>'+(i+1)+'. '+esc(n.source)+'</b><small>'+esc(n.members.join('、'))+' · '+(n.mode==='all'?'所有人通过':'任意一人通过')+'</small></span>').join('')+'<i>→</i><span>'+finish+'</span></div>';
  }
  function publish(models, options={}) {
    if(options.spaceOnly) models=models.map(({draft,...model})=>model);
    if(!options.releaseConfirmed)return releaseReview(models, undefined, options);
    if(personal())return notice('个人项目暂不支持提交发布，请切换到企业、业务域或部门项目继续发布。');
    if(!options.spaceOnly)models=models.map(m=>({...m,releaseChanges:actualDefinitionRows(m),releaseImpacts:impactRows(m).map(({type,name,volume})=>({type,name,volume})),generateNewFlow:needsNewFlow(m)}));
    models=models.map(m=>m.draft?Object.assign({},m,{name:m.draft.name,api:m.draft.api||m.api,desc:m.draft.desc,definition:m.draft}):m);
    if(models.some(m=>!canEdit(m)))return notice('请先向对象发布空间的空间管理员或本体管理员申请编辑权限。');
    if(models.some(m=>state().requests.some(r=>r.type==='publish'&&r.models.some(x=>x.id===m.id)&&['审批中','发布中'].includes(r.status))))return notice('所选对象已有审批或发布任务，请查看申请记录。');
    const groups=[];
    models.forEach(m=>{const locked=m.status==='已发布'&&m.target,options=locked?[m.target]:P.allowed(projectPath()),key=locked?m.target.path:'new';let g=groups.find(x=>x.key===key);if(!g){g={key,locked,options,models:[]};groups.push(g)}g.models.push(m)});
    if(groups.some(g=>!g.options.length))return notice('当前项目没有可发布的目标空间，请联系空间管理员配置发布范围。');
    const mask=modal(models.length>1?'批量发布到空间':'发布'+label(models[0].type)+'到空间',groups.map((g,i)=>'<section data-op-group="'+i+'"><div class="op-names">'+g.models.map(m=>'<span>'+esc(m.name)+'</span>').join('')+'</div><label class="op-field">目标空间<select data-op-destination="'+i+'" '+(g.locked?'disabled':'')+'>'+g.options.map((t,n)=>'<option value="'+n+'">'+esc(t.path)+'</option>').join('')+'</select></label><p class="op-note">'+(g.locked?'更新发布保持原目标空间；共建发布不改变来源项目。':'仅列出允许当前项目发布的空间。')+'</p><div data-op-target-preview="'+i+'"></div></section>').join('')+'<p class="op-note">'+(options.spaceOnly?'发布当前已创建的模型版本。发布成功后，由空间管理员或本体管理员授权，不可再次发布到空间。':'模型发布与数据同步独立执行；更新发布期间原版本继续可用。')+'</p><label class="op-field">申请说明<textarea data-op-reason placeholder="填写发布或更新说明"></textarea></label>','<button class="btn" data-op-close>取消</button><button class="btn primary" data-op-submit>提交发布</button>');
    function preview(){groups.forEach((g,i)=>{g.target=g.options[Number(mask.querySelector('[data-op-destination="'+i+'"]').value)];g.rule=config(g.target.name);mask.querySelector('[data-op-target-preview="'+i+'"]').innerHTML=P.summary(g.target)+'<h3>本体管理审批链</h3>'+chainHtml(g.rule,options.spaceOnly)});mask.querySelector('[data-op-submit]').textContent=groups.some(g=>g.rule.required)?'提交审批':options.spaceOnly?'发布到空间':'发布'}
    mask.querySelectorAll('[data-op-destination]').forEach(n=>n.onchange=preview);preview();
    if(options.back){mask.querySelector('header small').textContent='发布设置';const back=document.createElement('button');back.className='btn';back.textContent='上一步';back.dataset.ogpBack='';back.onclick=options.back;mask.querySelector('footer').prepend(back);}
    mask.querySelector('[data-op-submit]').onclick=()=>{if(groups.some(g=>g.rule.required&&!g.rule.nodes.length))return notice('开启审批的目标空间必须配置审批节点。');const data=state();let ids=[];groups.forEach((g,i)=>{const r={spaceOnly:!!options.spaceOnly,demoFailure:!!options.demoFailure,id:'op-'+Date.now()+'-'+i,type:'publish',models:JSON.parse(JSON.stringify(g.models)),target:g.target,visibility:'public',reason:mask.querySelector('[data-op-reason]').value,rule:JSON.parse(JSON.stringify(g.rule)),node:0,votes:[],status:g.rule.required?'审批中':'发布中',project:project(),projectName:document.getElementById('currentProjectName')?.textContent||project(),applicant:currentApplicant(),created:new Date().toLocaleString('zh-CN'),started:g.rule.required?null:Date.now()};data.requests.push(r);ids.push(r.id)});save(data);showRequest(ids[0],{readOnly:true});notice('发布已提交，可在“我提交的”中查看需要审批的发布记录。')};
  }
  function capabilityModel(card,type){type=P.type(type);const found=state().models.find(m=>m.api===(card.dataset.agentRun||card.querySelector('.om-api')?.textContent.trim())&&m.ownerProject===project());const model=found||{id:modelId(type,card.dataset.agentRun||card.querySelector('.om-api')?.textContent.trim()||card.dataset.agentName),type,api:card.dataset.agentRun||card.querySelector('.om-api')?.textContent.trim()||'agent',name:card.dataset.agentName||card.querySelector('h3,header b')?.textContent.trim(),ownerProject:project(),projectName:document.getElementById('currentProjectName')?.textContent.trim()||project(),ownerPath:projectPath(),status:'草稿',version:0};return model;}
  function publishCard(card,type){publish([capabilityModel(card,type)]);}
  function publishBuilder(builder) {
    const api=builder.api,existing=currentModel(params().get('entityId')||api);
    const model=existing || {id:modelId('entity',params().get('entityId')||api),ownerProject:project(),projectName:document.getElementById('currentProjectName')?.textContent||project(),ownerPath:projectPath(),version:0};
    publish([Object.assign({},model,{type:'entity',api,entityKey:params().get('entityId')||api,name:builder.name,status:model.status||'草稿',definition:existing?.definition||null,draft:JSON.parse(JSON.stringify(builder))})]);
  }
  function saveDraft(builder) {
    const data=state(),api=builder.api,id=params().get('entityId')||api;
    const existing=currentModel(id)||data.models.find(m=>m.id===modelId('entity',id));
    if(existing&&!canEdit(existing))return;
    const m=existing?.version ? Object.assign({},existing,{draft:JSON.parse(JSON.stringify(builder))}) : Object.assign({},existing||{id:modelId('entity',id),type:'entity',ownerProject:project(),projectName:document.getElementById('currentProjectName')?.textContent||project(),ownerPath:projectPath(),version:0,status:'草稿',target:target(projectPath()),visibility:'public'}, {api,entityKey:id,name:builder.name,definition:JSON.parse(JSON.stringify(builder))});
    data.models=data.models.filter(x=>x.id!==m.id);data.models.push(m);save(data);
  }
  function commitPublished(request,data) {
    let portal=read('knora:publishedProjectResources',[]);
    request.models.forEach(input=>{
      const latest=request.spaceOnly&&data.models.find(m=>m.id===input.id);
      const model={...(latest||input),status:'已发布',visibility:request.visibility,target:request.target,version:request.spaceOnly?(latest||input).version:(input.version||0)+1};
      if(!request.spaceOnly)delete model.draft;
      data.models=data.models.filter(m=>m.id!==model.id);data.models.push(model);
      const record={id:'ontology-model-'+model.id,category:model.type==='agent'?'agent':'ontology',type:model.type,kind:label(model.type),name:model.name,api:model.api,project:model.projectName,source:model.projectName,owner:input.creator||request.applicant||'陈宇',creator:input.creator||request.applicant||'陈宇',defaultUserScope:P.config(model.target.name)[model.type==='agent'?'agentUse':'ontologyUse'],space:model.target.name,spacePath:model.target.path,status:'已发布',updated:new Date().toLocaleDateString('zh-CN'),desc:levelLabel(model.target.level)+' · 按空间配置共享',attributes:(model.definition?.properties||model.definition?.attributes||[]).map(p=>Array.isArray(p)?p.slice(0,4):[p.name,p.api,p.type,p.role]),metrics:['来源项目：'+model.projectName,levelLabel(model.target.level),'v'+model.version]};
      const prior=portal.find(p=>p.id===record.id);if(prior){record.creator=prior.creator||prior.owner;record.defaultUserScope=prior.defaultUserScope;}P.auth(record,model.target.name);portal=portal.filter(p=>p.id!==record.id);portal.push(record);
    });
    localStorage.setItem('knora:publishedProjectResources',JSON.stringify(portal));
  }
  function tick() {
    const data=state();let changed=false;
    data.requests.forEach(r=>{if(r.status==='发布中'&&Date.now()-r.started>=4500){r.finished=new Date().toLocaleString('zh-CN');if(r.demoFailure){r.status='发布失败';r.failureReason='治理流程生成失败，流程服务连接超时。原版本继续生效。'}else{r.status='已发布';commitPublished(r,data);}changed=true;}});
    if(changed)save(data);
  }
  function showRequest(id, options={}) {
    tick();const request=state().requests.find(r=>r.id===id);if(!request)return;
    const publishing=request.type==='publish',waiting=request.status==='审批中'&&!options.readOnly;
    let body='<div class="op-request-summary"><b>'+esc(request.models.map(m=>m.name).join('、'))+'</b><strong>'+esc(request.status)+'</strong><p>'+esc(request.created)+' · '+esc((request.target||request.models[0].target).path+' · 空间管理员 / 本体管理员')+'</p></div>';
    if(request.spaceOnly)body+=requestInfo(request)+chainHtml(request.rule,true);
    else if(publishing)body+=requestInfo(request)+chainHtml(request.rule)+'<p class="op-note">'+request.models.map(m=>esc(m.name)+'：'+(m.generateNewFlow?'本次发布生成新流程':'本次发布不生成新流程')).join('<br>')+'</p>';
    else body+=requestInfo(request)+'<p class="op-note">审批人可调整本次授予的操作类型。调整不撤销项目已有权限；已具有可见/引用权时，再授予可见/引用不会改变现有权限。</p>'+request.models.map(m=>'<div class="osp-application-row"><span>'+esc(m.name)+'<small>申请：'+permissionLabel(request.permissions?.[m.id]||'edit')+'</small></span>'+(waiting?P.choices(m,request.approvedPermissions?.[m.id]||request.permissions?.[m.id]||'edit','data-op-approved-permission'):'<b>'+permissionLabel(request.approvedPermissions?.[m.id]||request.permissions?.[m.id]||'edit')+'</b>')+'</div>').join('');
    if(waiting){const node=request.rule.nodes[request.node];body+='<section class="op-review"><h3>当前审批节点 '+(request.node+1)+' · '+esc(node.source)+'</h3><p>'+(node.mode==='all'?'全部审批人通过后进入下一节点':'任意一位审批人通过后进入下一节点')+'</p><label>审批身份（原型演示）<select data-op-voter>'+node.members.filter(m=>!request.votes.includes(m)).map(m=>'<option>'+esc(m)+'</option>').join('')+'</select></label><label class="op-field">审批意见<textarea data-op-opinion placeholder="驳回时请填写原因"></textarea></label></section>';}
    if(request.spaceOnly&&['发布中','已发布'].includes(request.status)){
      body+='<p class="op-note">'+(request.status==='发布中'?'正在发布到空间，关闭窗口后任务继续执行。':'发布成功。请由空间管理员或本体管理员在「'+esc(request.target.name)+'」中授权。')+'</p>';
    }else if(request.status==='发布中'||request.status==='已发布'){
      const phase=request.status==='已发布'?3:Math.min(2,Math.floor((Date.now()-request.started)/1500));
      body+='<ol class="op-progress">'+['构建存储','构建索引','发布模型版本'].map((s,i)=>'<li class="'+(i<phase?'done':i===phase?'active':'')+'"><b>'+(i<phase?'✓':i+1)+'</b>'+s+'<small>'+(i<phase?'已完成':i===phase?'进行中':'等待中')+'</small></li>').join('')+'</ol><p class="op-note">'+(request.status==='已发布'?'发布成功，可在目标空间查看模型资源。数据同步请在实体的数据映射或同步数据入口单独执行。':'审批已完成，正在发布；关闭窗口后任务继续执行。')+'</p>';
    }
    if(request.failureReason)body+='<p class="op-note">'+esc(request.failureReason)+' 请在历史版本的发布记录中重新发布。</p>';
    if(request.rejection)body+='<p class="op-note">驳回原因：'+esc(request.rejection)+'</p>';
    const mask=modal(publishing?(waiting?'本体发布审批':'本体发布进度'):approvalLabel(request)+'审批',body,'<span>审批与发布状态自动保存</span><button class="btn" data-op-close>关闭</button>'+(waiting?'<button class="btn" data-op-reject>驳回（演示）</button><button class="btn primary" data-op-approve>通过（演示）</button>':''));
    mask.dataset.requestId=id;mask.dataset.readOnly=options.readOnly?'true':'false';
    if(waiting){mask.querySelector('[data-op-approve]').onclick=()=>decide(id,true,mask);mask.querySelector('[data-op-reject]').onclick=()=>decide(id,false,mask);}
  }
  function decide(id,yes,mask) {
    const data=state(),r=data.requests.find(r=>r.id===id);if(!r||r.status!=='审批中')return;
    const opinion=mask.querySelector('[data-op-opinion]').value.trim();
    if(!yes&&!opinion)return notice('请填写驳回原因。');
    if(r.type!=='publish'){r.approvedPermissions={};mask.querySelectorAll('[data-op-approved-permission]').forEach(s=>r.approvedPermissions[s.dataset.opApprovedPermission]=s.value);}
    if(!yes){r.status='已驳回';r.finished=new Date().toLocaleString('zh-CN');r.rejection=opinion;}
    else {const node=r.rule.nodes[r.node];r.votes.push(mask.querySelector('[data-op-voter]').value);if(node.mode!=='all'||node.members.every(m=>r.votes.includes(m))){r.node++;r.votes=[];}if(r.node>=r.rule.nodes.length){if(r.type!=='publish'){r.status='已通过';r.models.forEach(model=>{const permission=P.fact(model.type)?(r.approvedPermissions?.[model.id]||r.permissions?.[model.id]||'view'):'view';let grant=data.grants.find(g=>g.modelId===model.id&&g.project===r.project);if(!grant)data.grants.push({modelId:model.id,project:r.project,permission});else if(permission==='edit')grant.permission='edit';if(!data.models.some(m=>m.id===model.id)&&!seeds().some(m=>m.id===model.id))data.models.push(model);});}else{r.status='发布中';r.started=Date.now();}}}
    save(data);showRequest(id);
  }
  const permissionLabel=value=>value==='edit'?'编辑':'可见/引用';
  function managementRule(dest){const rule=config(dest.name),members=[dest.name+'空间管理员',...rule.nodes.flatMap(n=>n.members||[])];return {required:true,nodes:[{source:dest.name+' · 空间管理员 / 本体管理员',mode:'any',members:[...new Set(members)]}]}}
  function requestResources(models,permissions,reason,context={}){const data=state(),groups=[];models.forEach(m=>{m.type=P.type(m.type);m.target=m.target||target(m.space||projectPath());m.ownerProject=m.ownerProject||'shared-'+m.target.name;m.projectName=m.projectName||m.target.name+'本体建设项目';m.api=m.api||m.id;m.status='已发布';let g=groups.find(x=>x.target.path===m.target.path);if(!g){g={target:m.target,models:[]};groups.push(g)}g.models.push(m)});const ids=[];groups.forEach((g,i)=>{const r={id:'op-resource-'+Date.now()+'-'+i,type:context.edit?'edit':'resource',models:g.models,permissions:Object.fromEntries(g.models.map(m=>[m.id,P.fact(m.type)?permissions[m.id]||'view':'view'])),target:g.target,project:context.project||project(),projectName:context.projectName||document.getElementById('currentProjectName')?.textContent.trim()||project(),applicant:currentApplicant(),reason,created:new Date().toLocaleString('zh-CN'),status:'审批中',node:0,votes:[],rule:managementRule(g.target)};data.requests.push(r);ids.push(r.id)});save(data);return ids;}
  function requestEdit(model) {
    const pending=state().requests.find(r=>r.type!=='publish'&&r.models.some(m=>m.id===model.id)&&r.project===project()&&r.status==='审批中');if(pending)return showRequest(pending.id,{readOnly:true});
    const mask=modal('申请编辑 · '+model.name,'<section class="op-target"><div><small>审批人：发布空间的空间管理员或本体管理员</small><h3>'+esc(model.target.path)+'</h3></div></section><p class="op-note">审批通过后可编辑模型、维护数据映射、同步数据并发起发布。来源项目和发布归属保持不变。</p><label class="op-field">申请原因<textarea placeholder="请说明需要修改的内容"></textarea></label>','<button class="btn" data-op-close>取消</button><button class="btn primary" data-op-submit>提交申请</button>');
    mask.querySelector('[data-op-submit]').onclick=()=>{const reason=mask.querySelector('textarea').value.trim();if(!reason)return notice('请填写申请原因。');const ids=requestResources([model],{[model.id]:'edit'},reason,{edit:true});showRequest(ids[0],{readOnly:true});notice('申请已提交给发布空间管理员，可在“我提交的”中查看。')};
  }
  function requests(space) {
    const rows=state().requests.filter(r=>!space||normalize(r.target?.name)===normalize(space));
    const mask=modal('发布与编辑申请','<div class="op-request-list">'+(rows.length?rows.slice().reverse().map(r=>'<button data-op-request="'+esc(r.id)+'"><span><b>'+esc(r.models.map(m=>m.name).join('、'))+'</b><small>'+esc(approvalLabel(r))+' · '+esc(r.created)+'</small></span><em>'+esc(r.status)+'</em></button>').join(''):'<p>暂无申请记录</p>')+'</div>','<button class="btn" data-op-close>关闭</button>');
    mask.querySelectorAll('[data-op-request]').forEach(b=>b.onclick=()=>showRequest(b.dataset.opRequest,{readOnly:true}));
  }
  function detail(model) { return openEditor(model, !canEdit(model)); }
  function openEditor(model,readOnly=false) {
    if(!canEdit(model)&&!readOnly)return requestEdit(model);
    if(model.type==='relation'&&window.KnoraRelationConfig)return window.KnoraRelationConfig.openModel(model,{readOnly});
    if(model.type!=='entity')return editSimple(model,readOnly);
    const entityId=model.entityKey||model.api,key='knora:entity-builder:v2:'+project()+':'+(model.ownerProject===project()?entityId:model.id);
    if(!readOnly&&!localStorage.getItem(key)&&model.definition)localStorage.setItem(key,JSON.stringify(model.definition));
    location.href='knowledge-base-management.html?project='+encodeURIComponent(project())+'&module=entity&entityView=edit&entityScope='+(model.ownerProject===project()?'created':'shared')+'&entityId='+encodeURIComponent(entityId)+'&entityName='+encodeURIComponent(model.name)+'&ontologyModel='+encodeURIComponent(model.id);
  }
  function editSimple(model,readOnly=false) {
    const mask=modal((readOnly?'查看':'编辑')+label(model.type),' <label class="op-field">名称<input data-op-name value="'+esc(model.draft?.name||model.name)+'"></label><label class="op-field">说明<textarea>'+esc(model.draft?.desc||model.desc||'')+'</textarea></label>','<button class="btn" data-op-close>取消</button><button class="btn primary" data-op-save>保存草稿</button>');
    if(readOnly){mask.querySelector('.op-dialog').classList.add('osp-readonly');mask.querySelectorAll('input,textarea,[data-op-save]').forEach(el=>el.disabled=true);return;}
    mask.querySelector('[data-op-save]').onclick=()=>{const data=state(),draft={name:mask.querySelector('input').value.trim(),api:model.api,desc:mask.querySelector('textarea').value};if(!draft.name)return notice('请填写名称。');const copy=model.version?Object.assign({},model,{draft}):Object.assign({},model,draft);data.models=data.models.filter(m=>m.id!==copy.id);data.models.push(copy);save(data);mask.remove();};
  }
  function saveModelConfiguration(model,definition){
    if(!canEdit(model))return false;
    const data=state(),copy=model.version?Object.assign({},model,{draft:definition}):Object.assign({},model,{name:definition.name,api:definition.api,desc:definition.desc,definition});
    data.models=data.models.filter(m=>m.id!==copy.id);data.models.push(copy);save(data);return true;
  }
  // Third approval category, reusing the drawer's visual components and leaving its original two categories intact.
  function bindApproval(mask,space) {
    if(mask.dataset.opApproval)return;mask.dataset.opApproval='1';
    const modes=mask.querySelector('.spm-approval-modes'),chain=mask.querySelector('.spm-chain');if(!modes||!chain)return;
    const draft=JSON.parse(JSON.stringify(config(space)));
    let active=false;
    const button=document.createElement('button');button.dataset.approvalMode='ontology';button.innerHTML='<i>◇</i><span><b>本体发布</b><small>实体、关系、事件模型发布到此空间时是否审批；默认无需审批</small></span><em class="spm-switch '+(draft.required?'on':'')+'"></em>';modes.appendChild(button);
    // Use the same chain board and node dialog as the two existing approval categories.
    mask.addEventListener('click',e=>{
      const mode=e.target.closest('[data-approval-mode]');
      if(mode){
        active=mode===button;
        if(!active)return;
        e.stopImmediatePropagation();
        modes.querySelectorAll('[data-approval-mode]').forEach(b=>b.classList.toggle('active',b===button));
        chain.querySelector('#spmChainTitle').textContent='本体发布 · 审批链';
        if(e.target.closest('.spm-switch'))draft.required=!draft.required;
        button.querySelector('.spm-switch').classList.toggle('on',draft.required);
        return;
      }
      if(active&&e.target.closest('#spmApprovalSave')){
        e.stopImmediatePropagation();
        if(draft.required&&!draft.nodes.length)draft.nodes=[{source:'本空间管理员',mode:'any',members:[space+'管理员']}];
        const configs=read(CONFIG,{});configs[normalize(space)]=draft;localStorage.setItem(CONFIG,JSON.stringify(configs));
        notice('本体发布审批机制已保存');
      }
    },true);
  }
  function sharedCard(model) {
    const card=document.createElement('article');card.className='om-card shared-project-card';card.dataset.projectOrigin='shared';card.dataset.entityScope='shared';card.dataset.opId=model.id;
    if(model.type==='entity')card.dataset.entityOpen=model.name;
    card.innerHTML='<div class="om-card-top"><span class="om-icon '+model.type+'">◇</span><span class="om-status">已发布</span></div><h3>'+esc(model.name)+'</h3><div class="om-api">'+esc(model.api)+'</div><div class="om-linkline"><span>来源：'+esc(model.projectName)+'</span></div><div class="om-tags"><span class="om-tag">公开 · 自动可用</span></div><div class="om-card-actions"><button class="om-mini" data-op-detail>查看与使用</button><button class="om-mini" data-op-request-edit>申请编辑</button></div>';return card;
  }
  function setText(node,value){if(node&&node.textContent!==value)node.textContent=value;}
  let scheduled=false;
  function schedule(){if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;decorate();});}
  function decorateCapabilities(page){
    if(!['action','flow'].includes(kind()))return;
    const grid=page.querySelector('.om-grid');if(!grid)return;
    grid.querySelectorAll('.shared-project-card:not([data-op-capability])').forEach(n=>n.remove());
    const models=catalog().filter(m=>m.type===kind()&&m.ownerProject!==project()&&accessible(m));
    grid.querySelectorAll('[data-op-capability]').forEach(n=>{if(!models.some(m=>m.id===n.dataset.opCapability))n.remove()});
    models.forEach(m=>{if(Array.from(grid.children).some(n=>n.dataset.opCapability===m.id))return;const card=document.createElement('article');card.className='om-card shared-project-card';card.dataset.projectOrigin='shared';card.dataset.opCapability=m.id;card.innerHTML='<div class="om-card-top"><span class="om-status">已发布</span></div><h3>'+esc(m.name)+'</h3><div class="om-api">'+esc(m.api)+'</div><p>来源：'+esc(m.projectName)+' · '+levelLabel(m.target.level)+'</p><div class="om-card-actions"><button data-op-capability-view>查看与引用</button></div>';grid.appendChild(card)});
    grid.querySelectorAll('[data-op-capability] .om-batch-card-check').forEach(n=>n.disabled=true);
  }
  // Project grants are scoped to the source project's members and stored separately from space grants.
  function projectAuthorization(model){
    if(!projectAdmin()||model.ownerProject!==project()||inSpace(model))return;
    const members=[
      ['chenyu','陈宇','客户运营部'],['wangchen','王晨','客户运营部'],['zhangmin','张敏','客户运营部'],
      ['zhaoning','赵宁','市场营销部'],['lixin','李欣','数据平台部'],['luoyan','罗燕','客户运营部'],['sunlei','孙磊','市场营销部']
    ];
    if(project()==='experience')members.push(['liuxin','刘欣','客户运营部'],['yangfan','杨帆','数据平台部']);
    const fields=propertyRows(model.draft||model.definition,model.type).map(row=>[row.fields['属性名称'],row.key]);
    if(!fields.length){
      if(model.type==='relation')fields.push(['起点实体 ID','source_id'],['终点实体 ID','target_id'],['生效时间','effective_time'],['关联说明','description']);
      else if(model.type==='event')fields.push(['事件编号','event_id'],['发生时间','event_time'],['关联对象','object_id'],['事件说明','description']);
      else fields.push([model.name+'编号','id'],[model.name+'名称','name'],['状态','status'],['创建时间','created_at']);
    }
    const key='knora:project-model-grants:'+model.id;
    let grants=read(key,[]),editing=null;
    const mask=modal('授权'+label(model.type)+' · '+esc(model.name),
      '<p class="op-note">'+esc(model.projectName)+' · 仅限本项目成员。发布到空间后，授权由空间管理员或本体管理员管理。</p>'+
      '<nav class="op-grant-tabs"><button data-view>查看已授权信息</button><button data-add>新增授权</button></nav><div data-grant-pane></div>');
    mask.querySelector('.op-dialog').classList.add('op-project-grant');
    const pane=mask.querySelector('[data-grant-pane]'),footer=mask.querySelector('footer'),view=mask.querySelector('[data-view]'),add=mask.querySelector('[data-add]');
    function active(tab){view.classList.toggle('active',tab===view);add.classList.toggle('active',tab===add);add.textContent=editing?'编辑授权':'新增授权';}
    function valid(){
      const latest=catalog().find(m=>m.id===model.id);
      if(projectAdmin()&&!inSpace(latest||model)&&model.ownerProject===project())return true;
      mask.remove();notice('当前对象已不支持项目内授权。');return false;
    }
    function overview(){
      editing=null;pane.onchange=null;active(view);
      pane.innerHTML='<input class="op-member-search" placeholder="搜索被授权对象" type="search"><table><thead><tr>'+['被授权对象','授权人','对象类型','权限','授权范围','有效期','授权状态','操作'].map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody></tbody></table>';
      footer.innerHTML='<button class="btn" data-op-close>关闭</button>';
      const search=pane.querySelector('input'),today=new Date().toLocaleDateString('sv-SE');
      function rows(){
        pane.querySelector('tbody').innerHTML=grants.filter(g=>(g.account+g.name).includes(search.value.trim())).map(g=>{
          const state=g.end&&today>g.end?'已过期':g.start&&today<g.start?'未生效':'授权中';
          const list=g.fields||fields.map(f=>f[0]);
          return '<tr><td>'+esc(g.name)+'</td><td>'+esc(g.by)+'</td><td>用户</td><td>查看</td><td><details><summary>'+(g.fields?list.length+' 个属性':'全部属性')+'</summary>'+esc(list.join('、'))+'</details></td><td>'+(g.start?esc(g.start+' 至 '+g.end):'长期有效')+'</td><td>'+state+'</td><td><button data-edit="'+esc(g.account)+'">编辑</button><button data-revoke="'+esc(g.account)+'">取消授权</button></td></tr>';
        }).join('')||'<tr><td colspan="8">暂无符合条件的授权记录</td></tr>';
      }
      search.oninput=rows;rows();
      pane.onclick=e=>{
        if(e.target.dataset.edit)form(grants.find(g=>g.account===e.target.dataset.edit));
        if(e.target.dataset.revoke&&valid()){
          grants=grants.filter(g=>g.account!==e.target.dataset.revoke);localStorage.setItem(key,JSON.stringify(grants));rows();
        }
      };
    }
    function form(grant){
      editing=grant;active(add);pane.onclick=null;
      pane.innerHTML=`<div class="op-grant-grid"><section><h3>授权对象 · 项目成员</h3>
        ${grant?'<b>'+esc(grant.name)+'</b> · '+esc(grant.account):`<div class="op-grant-filter"><select aria-label="所属部门"><option value="">全部部门</option>${[...new Set(members.map(m=>m[2]))].map(d=>'<option>'+esc(d)+'</option>').join('')}</select><input type="search" placeholder="工号/姓名"><button class="btn" data-reset>重置</button></div>
        <table><thead><tr><th><input type="checkbox" data-select-all aria-label="全选当前项目成员"></th><th>工号</th><th>姓名</th><th>所属部门</th></tr></thead><tbody>${members.map(([id,name,dept])=>'<tr><td><input type="checkbox" data-member value="'+esc(id)+'" aria-label="'+esc(name)+'"></td><td>'+esc(id)+'</td><td>'+esc(name)+'</td><td>'+esc(dept)+'</td></tr>').join('')}</tbody></table>`}
        </section><section><h3>授权范围</h3><div class="op-options"><label><input type="radio" name="opRange" value="all" ${grant?.fields?'':'checked'}>全部属性<small>查看整个对象</small></label><label><input type="radio" name="opRange" value="some" ${grant?.fields?'checked':''}>指定属性<small>仅查看勾选的属性</small></label></div>
        <div class="op-grant-fields">${fields.map(([name,api])=>'<label><input type="checkbox" data-field value="'+esc(name)+'" '+(grant?.fields?.includes(name)?'checked':'')+'>'+esc(name)+' <small>'+esc(api)+'</small></label>').join('')}</div>
        <h3>权限类型 · 查看</h3><h3>授权期限</h3><div class="op-grant-filter"><input type="date" aria-label="开始日期" value="${esc(grant?.start)}">至<input type="date" aria-label="结束日期" value="${esc(grant?.end)}"></div><small>不填表示长期有效</small>
        <label class="op-field">说明<textarea placeholder="请输入授权说明">${esc(grant?.note)}</textarea></label></section></div>`;
      footer.innerHTML='<span></span><button class="btn" data-cancel>取消</button><button class="btn primary" data-submit>'+(grant?'保存':'确认授权')+'</button>';
      footer.querySelector('[data-cancel]').onclick=()=>grant?overview():mask.remove();
      const all=pane.querySelector('[data-select-all]'),selected=()=>[...pane.querySelectorAll('[data-member]:checked')].map(b=>b.value);
      function sync(){
        const some=pane.querySelector('[name=opRange]:checked').value==='some';
        pane.querySelector('.op-grant-fields').hidden=!some;
        if(all){
          const visible=[...pane.querySelectorAll('tr:not([hidden]) [data-member]')];
          all.checked=!!visible.length&&visible.every(b=>b.checked);all.indeterminate=!all.checked&&visible.some(b=>b.checked);
        }
        const count=grant?1:selected().length;
        footer.querySelector('span').textContent='已选择 '+count+' 个授权对象';
        footer.querySelector('[data-submit]').disabled=!count||(some&&!pane.querySelector('[data-field]:checked'));
      }
      if(all){
        const dept=pane.querySelector('select'),q=pane.querySelector('[type=search]');
        function filter(){pane.querySelectorAll('tbody tr').forEach(row=>row.hidden=(dept.value&&row.cells[3].textContent!==dept.value)||!(row.cells[1].textContent+row.cells[2].textContent).includes(q.value.trim()));sync();}
        dept.onchange=q.oninput=filter;
        pane.querySelector('[data-reset]').onclick=()=>{dept.value=q.value='';filter();};
        all.onchange=()=>pane.querySelectorAll('tr:not([hidden]) [data-member]').forEach(b=>b.checked=all.checked);
      }
      pane.onchange=sync;sync();
      footer.querySelector('[data-submit]').onclick=()=>{
        if(!valid())return;
        const [start,end]=[...pane.querySelectorAll('[type=date]')].map(el=>el.value);
        if(!!start!==!!end||start>end)return notice('请填写完整有效期，或全部留空表示长期有效。');
        const ids=grant?[grant.account]:selected();
        const attrs=pane.querySelector('[name=opRange]:checked').value==='all'?null:[...pane.querySelectorAll('[data-field]:checked')].map(el=>el.value);
        const records=members.filter(m=>ids.includes(m[0])).map(([account,name])=>({account,name,start,end,by:currentApplicant(),fields:attrs,note:pane.querySelector('textarea').value}));
        grants=grants.filter(g=>!ids.includes(g.account)).concat(records);localStorage.setItem(key,JSON.stringify(grants));overview();notice('项目成员授权已保存。');
      };
    }
    view.onclick=overview;add.onclick=()=>form(editing);form(null);
  }
  const projectRoles=new Map();
  function projectAdmin(){
    const name=document.getElementById('currentProjectName')?.textContent.trim();
    if(name&&name===document.getElementById('projectInfoName')?.textContent.trim())projectRoles.set(project(),document.getElementById('projectInfoRole')?.textContent.trim());
    return !personal()&&projectRoles.get(project())==='项目管理员';
  }
  function modelButtons(card,m,pending){
    const actions=card.querySelector('.om-card-actions');
    if(!actions)return;
    const editable=canEdit(m),shared=m.ownerProject!==project();
    let build=actions.querySelector('[data-oac-entity-publish],[data-op-build]');
    let space=actions.querySelector('[data-oac-space-publish]');
    let grant=Array.from(actions.querySelectorAll('button')).find(b=>b.textContent.trim()==='授权');
    const button=(key,title,anchor)=>{
      const b=document.createElement('button');b.className=m.type==='entity'?'oac-btn':'om-mini';b.dataset[key]='';b.textContent=title;actions.insertBefore(b,anchor||actions.querySelector('[data-oac-more]'));return b;
    };
    if(!build)build=button('opBuild',modelAction([m]),grant||space||Array.from(actions.children).find(b=>b.textContent==='更多'));
    setText(build,modelAction([m]));build.hidden=!editable;
    if(!space&&!personal()&&!inSpace(m)&&card.hasAttribute('data-oac-publishable'))space=button('oacSpacePublish','发布到空间');
    if(space){
      if(space.previousElementSibling!==build)build.after(space);
      space.hidden=personal()||inSpace(m)||shared||!editable;
      space.disabled=!m.version||!!pending;
      space.title=!m.version?'请先创建模型':pending?'已提交空间发布申请':'选择空间并查看审批链';
    }
    const showGrant=projectAdmin()&&!inSpace(m)&&!shared;
    if(showGrant&&!grant)grant=button('opGrant','授权');
    if(grant){grant.dataset.opGrant='';grant.hidden=!showGrant;if(space&&space.nextElementSibling!==grant)space.after(grant);}
    if(m.type!=='entity'&&shared)actions.querySelectorAll('button').forEach(b=>{if(b.textContent.trim()==='编辑')b.hidden=true;});
    const mark=card.querySelector('.op-card-meta');
    if(mark){
      const scope=inSpace(m)?'已发布到空间 · '+m.target.name:'未发布到空间';
      mark.dataset.space=String(inSpace(m));
      mark.title=scope+(inSpace(m)?'（'+m.target.path+'） · '+levelLabel(m.target.level)+' · 由空间管理员或本体管理员授权':'');
      setText(mark,scope+' · '+(editable?'✎ 可编辑':'🔒 仅可使用')+(pending?' · '+pending.status:''));
    }
  }
  function batchModels(page){
    return Array.from(page.querySelectorAll('.om-batch-card-check:checked:not(:disabled)')).map(b=>b.closest('.om-card')).filter(c=>!c.hidden&&c.style.display!=='none'&&!c.classList.contains('op-level-hidden')).map(c=>cardModel(c,kind()));
  }
  function decorateBatch(page){
    const space=page.querySelector('[data-batch-publish]');if(!space)return;
    if(!page.querySelector('[data-op-batch-build]'))space.insertAdjacentHTML('beforebegin','<button class="btn" data-op-batch-build>创建模型</button>');
    const selected=batchModels(page);
    setText(page.querySelector('[data-op-batch-build]'),modelAction(selected));
    space.hidden=personal();
    space.disabled=selected.some(m=>!!spaceIssue(m));
    space.title=space.disabled?'仅可选择已创建模型、尚未发布到空间且未提交审批的对象':'';
  }
  function appendProjectModels(grid){
    state().models.filter(m=>m.ownerProject===project()&&m.type===kind()).forEach(m=>{
      if(Array.from(grid.children).some(c=>c.dataset.opId===m.id||modelId(kind(),c.querySelector('.om-api')?.textContent)===m.id||c.querySelector('.om-api')?.textContent===m.api))return;
      const card=sharedCard(m);
      card.classList.remove('shared-project-card');
      card.dataset.projectOrigin='created';card.dataset.entityScope='created';
      card.querySelector('[data-op-request-edit]').remove();
      setText(card.querySelector('[data-op-detail]'),'编辑');
      setText(card.querySelector('.om-tag'),'本项目构建');
      grid.appendChild(card);
    });
  }
  function decorate() {
    const page=document.getElementById('ontologyModulePage');
    if(document.body.dataset.page==='mine'&&!document.querySelector('[data-op-open-requests]')){const host=document.getElementById('content');if(host){const button=document.createElement('button');button.className='btn op-mine-entry';button.dataset.opOpenRequests='';button.textContent='本体发布与资源审批';host.prepend(button);}}
    refreshPublicationNotices();if(!page)return;
    if(personal()) {
      if(MODEL_TYPES.includes(kind())){
        const personalGrid=page.querySelector('.om-grid');
        if(personalGrid)appendProjectModels(personalGrid);
        page.querySelectorAll('.om-grid>.om-card:not(.om-create)').forEach(card=>{
          if(card.dataset.projectOrigin!=='shared'){
            const m=cardModel(card,kind());modelButtons(card,m);
            if(!card.querySelector('.om-status.eb-building')&&kind()!=='entity')setText(card.querySelector('.om-status'),m.version?'已创建':'草稿');
          }
        });
        decorateBatch(page);addMapping(page);
      }
      return;
    }
    decorateCapabilities(page);
    if(MODEL_TYPES.includes(kind())&&page.querySelector('.om-grid')) {
      const grid=page.querySelector('.om-grid');
      grid.querySelectorAll('.shared-project-card:not([data-op-id])').forEach(c=>c.remove());
      const shared=catalog().filter(m=>m.type===kind()&&m.ownerProject!==project()&&accessible(m));
      grid.querySelectorAll('.shared-project-card[data-op-id][data-project-origin="shared"]').forEach(card=>{if(!shared.some(m=>m.id===card.dataset.opId))card.remove();});
      shared.forEach(m=>{if(!Array.from(grid.children).some(c=>c.dataset.opId===m.id))grid.appendChild(sharedCard(m));});
      appendProjectModels(grid);
      const tabs=page.querySelectorAll('[data-project-group]');['全部','本项目构建','其他项目分享'].forEach((t,i)=>setText(tabs[i],t));
      const toolbar=page.querySelector('.om-toolbar');
      if(toolbar&&!toolbar.querySelector('[data-op-level]'))toolbar.insertAdjacentHTML('beforeend','<select class="select" aria-label="本体层级" data-unified-tags="1" data-op-level><option value="all">全部本体层级</option><option value="enterprise">企业级本体</option><option value="domain">业务域级本体</option><option value="department">部门级本体</option><option value="draft">项目未发布本体</option></select><button class="btn" data-op-open-requests>发布与编辑申请</button>');
      page.querySelectorAll('.om-grid>.om-card:not(.om-create)').forEach(card=>{
        const m=cardModel(card,kind());card.dataset.opId=m.id;
        const saved=state().models.find(x=>x.id===m.id);if(saved){setText(card.querySelector('h3'),saved.name);setText(card.querySelector('.om-api'),saved.api);if(kind()==='entity')card.dataset.entityOpen=saved.name;}
        const pending=state().requests.find(r=>r.type==='publish'&&r.models.some(x=>x.id===m.id)&&['审批中','发布中'].includes(r.status));
        let badge=card.querySelector('.op-card-meta');if(!badge){badge=document.createElement('div');badge.className='op-card-meta';card.querySelector('.om-api').after(badge);}
        const level=inSpace(m)?m.target.level:'draft';
        card.dataset.opOntologyLevel=level;
        setText(card.querySelector('.om-status'),m.draft?'待更新':m.version?'已创建':'草稿');
        card.querySelector('.om-status')?.classList.toggle('draft',!m.version);
        const levelFilter=toolbar.querySelector('[data-op-level]').value;
        card.classList.toggle('op-level-hidden',levelFilter!=='all'&&levelFilter!==level);
        const sharedCard=card.dataset.projectOrigin==='shared';
        if(sharedCard){
          setText(card.querySelector('.om-tag'),'已发布 · 按有效权限共享');
          const actions=card.querySelector('.om-card-actions');
          card.querySelectorAll('[data-oac-entity-delete]').forEach(b=>{b.disabled=true;b.hidden=true});
          if(actions&&!actions.querySelector('[data-op-request-edit]'))actions.insertAdjacentHTML('beforeend','<button class="oac-btn" data-op-request-edit>申请编辑</button>');
          card.querySelectorAll('[data-oac-entity-publish],[data-oac-space-publish],.om-batch-card-check').forEach(b=>{b.disabled=!canEdit(m);});
          card.querySelectorAll('[data-oac-entity-publish],[data-oac-more]').forEach(b=>b.hidden=!canEdit(m));
          setText(card.querySelector('[data-op-request-edit]'),canEdit(m)?'编辑对象':'申请编辑');setText(card.querySelector('[data-entity-edit]'),'查看');
        }
        const sync=card.querySelector('.entity-data-state span');
        if(sync){
          if(!card.dataset.opSyncLabel)card.dataset.opSyncLabel=sync.textContent==='已发布'?'待同步':sync.textContent;
          if(!m.version||sync.textContent==='已发布'||sync.textContent==='未同步'){
            card.dataset.opSyncLabel=m.version?'待同步':'未同步';setText(sync,card.dataset.opSyncLabel);
          }
        }
        modelButtons(card,m,pending);
      });
      decorateBatch(page);
      addMapping(page);
      setText(page.querySelector('.om-pager>span'),'共 '+grid.querySelectorAll('.om-card:not(.om-create)').length+' 条');
    }
    const graph=page.querySelector('#projectSemanticGraph');if(graph)decorateGraph(graph);
    const builder=page.querySelector('[data-eb-mounted]');
    if(builder&&params().get('entityScope')==='shared'&&!canEditId(params().get('entityId'))){builder.classList.add('osp-readonly');builder.querySelectorAll('input,select,textarea,button:not([data-entity-back-list]):not([data-eb-step]):not([data-eb-next]):not([data-eb-prev])').forEach(el=>el.disabled=true);if(!builder.querySelector('.op-readonly'))builder.insertAdjacentHTML('afterbegin','<p class="op-note op-readonly">🔒 仅可查看配置详情；修改、数据映射、同步与发布需先获得编辑权限。</p>');}
  }
  function addMapping(page){if(kind()!=='entity')return;page.querySelectorAll('.om-card[data-entity-open] .om-card-actions').forEach(actions=>{if(!actions.querySelector('[data-op-mapping]'))actions.insertAdjacentHTML('afterbegin','<button class="oac-btn" data-op-mapping>数据映射</button>');if(!personal()){const readonly=!canEdit(cardModel(actions.closest('.om-card'),'entity'));actions.closest('.om-card').querySelectorAll('[data-op-mapping],[data-eb-rerun]').forEach(b=>b.disabled=readonly);}});}
  function decorateGraph(graph) {
    const toolbar=graph.querySelector('.semantic-toolbar'),canvas=graph.querySelector('.semantic-canvas');
    if(!toolbar.querySelector('[data-op-origin]'))toolbar.insertAdjacentHTML('afterbegin','<select class="select" aria-label="构建来源" data-op-origin><option value="all">全部构建来源</option><option value="created">本项目构建</option><option value="shared">其他项目构建</option></select><select class="select" aria-label="本体层级" data-op-graph-level><option value="all">全部本体层级</option><option value="enterprise">企业级本体</option><option value="domain">业务域级本体</option><option value="department">部门级本体</option><option value="draft">本项目未发布本体</option></select>');
    const destination=target(parts(projectPath()).slice(0,2).join('/'));
    const domainOption=toolbar.querySelector('[data-op-graph-level] [value="domain"]');
    setText(domainOption,destination.level==='domain'?'业务域级 · '+destination.name:'业务域级本体');domainOption.disabled=destination.level!=='domain';
    const typeSelect=graph.querySelector('#projectSemanticGraphType');
    if(!typeSelect.querySelector('[value="event"]'))typeSelect.insertAdjacentHTML('beforeend','<option value="event">事件</option>');
    // A project sees enterprise ontologies, its own domain and its own unpublished models.
    const models=catalog().filter(m=>MODEL_TYPES.includes(m.type)).filter(accessible);
    canvas.querySelectorAll('.semantic-node:not(.op-extra-node)').forEach(n=>{if(!n.dataset.opId){const row=(window.KnoraOntologyModelCatalog?.(n.dataset.graphType)||[]).find(row=>row[0]===n.dataset.graphName);if(row)n.dataset.opId=modelId(n.dataset.graphType,row[1]);}});
    canvas.querySelectorAll('.op-extra-node').forEach(n=>{if(!models.some(m=>m.id===n.dataset.opId))n.remove();});
    models.forEach(m=>{if(Array.from(canvas.querySelectorAll('.semantic-node')).some(n=>n.dataset.opId===m.id))return;const node=document.createElement('article');node.className='semantic-node op-extra-node';node.dataset.opId=m.id;node.dataset.graphType=m.type;node.innerHTML='<i>'+esc(m.type==='relation'?'关':m.type==='event'?'事':'实')+'</i><b></b>';canvas.appendChild(node);});
    canvas.classList.add('op-unified-canvas');
    const origin=toolbar.querySelector('[data-op-origin]').value,level=toolbar.querySelector('[data-op-graph-level]').value,type=typeSelect.value;
    const query=graph.querySelector('#projectSemanticGraphSearch').value.trim().toLowerCase(),tag=graph.querySelector('#projectSemanticGraphTag').value;
    const nodes=Array.from(canvas.querySelectorAll('.semantic-node'));
    nodes.forEach(node=>{
      const m=models.find(m=>m.id===node.dataset.opId);if(!m){node.classList.add('op-level-hidden');return;}
      node._opModel=m;node.dataset.graphName=m.name;
      if(!node.dataset.graphTags)node.dataset.graphTags=m.target.name+' '+(m.target.name==='市场营销域'?'客户经营 营销管理':m.target.name==='服务运营域'?'服务管理':m.target.name==='创新业务空间'?'客户经营':'供应链');
      setText(node.querySelector('b'),m.name);node.classList.toggle('op-shared-node',m.ownerProject!==project());
      const source=m.ownerProject===project()?'created':'shared',l=inSpace(m)?m.target.level:'draft';node.dataset.opOntologyLevel=l;
      node.classList.remove('is-filtered');node.classList.toggle('op-level-hidden',(origin!=='all'&&origin!==source)||(level!=='all'&&level!==l)||(type!=='all'&&type!==m.type)||(query&&!m.name.toLowerCase().includes(query))||(tag!=='all'&&!node.dataset.graphTags.includes(tag)));
      let badge=node.querySelector('.op-graph-meta');if(!badge){badge=document.createElement('small');badge.className='op-graph-meta';node.appendChild(badge);}
      setText(badge,(canEdit(m)?'✎':'🔒')+' '+levelLabel(l));node.title=(canEdit(m)?'可编辑':'仅可使用')+' · '+m.projectName+' · '+(inSpace(m)?m.target.name:'未发布到空间')+' · '+m.status;
    });
    const visible=nodes.filter(n=>!n.classList.contains('op-level-hidden'));
    const pairs={'客户购买产品':['客户主体','产品目录'],'工单关联客户':['服务工单','客户主体'],'客户参与活动':['客户主体','营销活动'],'活动使用渠道':['营销活动','渠道伙伴'],'伙伴经营区域':['渠道伙伴','经营区域'],'产品归属目录':['产品目录','经营区域']};
    const links=[];
    visible.filter(n=>n._opModel.type==='relation').forEach(r=>{const m=r._opModel,ends=m.sourceApi?[m.sourceApi,m.targetApi]:pairs[m.name];if(!ends)return;const find=key=>visible.find(n=>n._opModel.ownerProject===m.ownerProject&&(n._opModel.api===key||n._opModel.name===key));const a=find(ends[0]),b=find(ends[1]);if(a&&b)links.push([visible.indexOf(a),visible.indexOf(r)],[visible.indexOf(r),visible.indexOf(b)]);});
    const width=canvas.clientWidth,height=Math.max(650,Math.ceil(visible.length/Math.max(3,Math.floor(width/175)))*120+140);
    canvas.style.height=height+'px';canvas.style.minHeight=height+'px';
    const signature=width+':'+height+':'+visible.map(n=>n.dataset.opId).join(',')+JSON.stringify(links);
    if(canvas._opLayoutKey!==signature){canvas._opLayoutKey=signature;canvas._opLayout=layoutNetwork(visible,links,width,height);}
    visible.forEach((n,i)=>{n.style.left=(canvas._opLayout[i].x-n.offsetWidth/2)+'px';n.style.top=(canvas._opLayout[i].y-n.offsetHeight/2)+'px';});
    let svg=canvas.querySelector('.op-network-edges');if(!svg){svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.classList.add('op-network-edges');svg.setAttribute('aria-hidden','true');canvas.appendChild(svg);}svg.setAttribute('viewBox','0 0 '+width+' '+height);
    const paths=links.map(([a,b])=>{const p=canvas._opLayout[a],q=canvas._opLayout[b],dx=q.x-p.x,dy=q.y-p.y,scale=Math.min(Math.abs(dx)>0?74/Math.abs(dx):1,Math.abs(dy)>0?28/Math.abs(dy):1,.42);const x1=p.x+dx*scale,y1=p.y+dy*scale,x2=q.x-dx*scale,y2=q.y-dy*scale;return '<path d="M'+x1+' '+y1+' Q'+((x1+x2)/2-dy*.06)+' '+((y1+y2)/2+dx*.06)+' '+x2+' '+y2+'"/>';});
    const html='<defs><marker id="opNetworkArrow" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto"><path d="M0 0 L6 3 L0 6 Z" fill="#9bafca"/></marker></defs><g fill="none" stroke="#9bafca" stroke-width="1.4" marker-end="url(#opNetworkArrow)">'+paths.join('')+'</g>';if(svg._opMarkup!==html){svg._opMarkup=html;svg.innerHTML=html;}
    canvas.dataset.opSummary=visible.length+' 个本体对象 · 紫：企业级 · 蓝：业务域级 · 绿：部门级 · 橙：未发布 · ✎ 可编辑 · 🔒 仅可使用';
  }
  function layoutNetwork(nodes,links,width,height) {
    // A single network layout; publication level never determines a spatial section.
    const points=nodes.map((n,i)=>{const angle=i*2.3999632297,radius=Math.sqrt((i+.5)/Math.max(1,nodes.length));return {x:width/2+Math.cos(angle)*radius*(width/2-100),y:height/2+Math.sin(angle)*radius*(height/2-90)};});
    for(let step=0;step<200;step++){
      const force=points.map(p=>({x:(width/2-p.x)*.005,y:(height/2-p.y)*.005}));
      for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){let dx=points[i].x-points[j].x,dy=points[i].y-points[j].y;if(!dx&&!dy)dx=1;const d=Math.max(30,Math.hypot(dx,dy)),strength=4200/(d*d);force[i].x+=dx/d*strength;force[i].y+=dy/d*strength;force[j].x-=dx/d*strength;force[j].y-=dy/d*strength;}
      links.forEach(([i,j])=>{const dx=points[j].x-points[i].x,dy=points[j].y-points[i].y,d=Math.max(1,Math.hypot(dx,dy)),f=(d-185)*.025;force[i].x+=dx/d*f;force[i].y+=dy/d*f;force[j].x-=dx/d*f;force[j].y-=dy/d*f;});
      points.forEach((p,i)=>{p.x=Math.max(90,Math.min(width-90,p.x+Math.max(-8,Math.min(8,force[i].x))));p.y=Math.max(85,Math.min(height-90,p.y+Math.max(-8,Math.min(8,force[i].y))));});
      for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++){const a=points[i],b=points[j],dx=a.x-b.x,dy=a.y-b.y,ox=170-Math.abs(dx),oy=94-Math.abs(dy);if(ox>0&&oy>0){if(ox<oy){const f=(Math.sign(dx)||1)*ox*.52;a.x+=f;b.x-=f;}else{const f=(Math.sign(dy)||1)*oy*.52;a.y+=f;b.y-=f;}}}
    }
    return points.map(p=>({x:Math.round(Math.max(86,Math.min(width-86,p.x))),y:Math.round(Math.max(85,Math.min(height-85,p.y)))}));
  }

  function selectEntity(card) {
    const model=catalog().find(m=>m.id===card.dataset.opId);
    const u=new URL(location.href);u.searchParams.set('entityId',model?.entityKey||card.querySelector('.om-api').textContent.trim());u.searchParams.set('entityName',card.querySelector('h3').textContent.trim());if(model)u.searchParams.set('ontologyModel',model.id);else u.searchParams.delete('ontologyModel');history.replaceState(null,'',u);
    u.searchParams.set('entityScope',card.dataset.projectOrigin==='shared'?'shared':'created');history.replaceState(null,'',u);
  }
  window.addEventListener('click',e=>{
    if(e.target.closest('#ontologyModulePage button:disabled,.osp-readonly :disabled')){e.preventDefault();e.stopImmediatePropagation();return;}
    const notification=e.target.closest('[data-op-notice]');if(notification){e.preventDefault();e.stopImmediatePropagation();markNoticeRead(notification.dataset.opNotice);return showRequest(notification.dataset.opNotice,{readOnly:!location.pathname.includes('portal-mine')});}
    const bell=e.target.closest('[data-op-notification-trigger]');if(bell){e.preventDefault();e.stopImmediatePropagation();return publicationNotices();}
    const chain=e.target.closest('.ontology-object-actions .approval-chain-button');
    if(chain){const row=chain.closest('article'),resource=row?.querySelector('[data-ontology-detail]')?.dataset.ontologyDetail;const request=state().requests.slice().reverse().find(r=>r.type==='publish'&&r.status==='已发布'&&r.models.some(m=>'ontology-model-'+m.id===resource));if(request){e.preventDefault();e.stopImmediatePropagation();return showRequest(request.id);}}
    if(e.target.closest('[data-op-open-requests]')){e.preventDefault();e.stopImmediatePropagation();return requests();}
    const page=e.target.closest('#ontologyModulePage');if(!page)return;
    const card=e.target.closest('.om-card:not(.om-create)');
    if(card?.dataset.opCapability){e.preventDefault();e.stopImmediatePropagation();const m=catalog().find(m=>m.id===card.dataset.opCapability);return modal('查看与引用 · '+m.name,'<p>来源项目：'+esc(m.projectName)+'</p><p>发布空间：'+esc(m.target.path)+'</p><p>项目已获可见/引用权限，可在构建流程或智能体时引用；不能编辑、删除或重新发布其他项目的'+label(m.type)+'。用户执行权限须单独判断。</p>','<button class="btn" data-op-close>关闭</button>');}
    if(e.target.closest('[data-op-mapping]')){e.preventDefault();e.stopImmediatePropagation();if(!personal()&&!canEdit(cardModel(card,'entity')))return detail(cardModel(card,'entity'));return window.KnoraEntityBuilder.openMapping(card);}
    if(card&&kind()==='entity'&&(e.target.closest('[data-entity-edit],[data-eb-rerun],[data-eb-progress]')||!e.target.closest('button,input'))){selectEntity(card);if(e.target.closest('[data-eb-rerun],[data-eb-progress]'))window.KnoraEntityBuilder.select(card);}
    if(e.target.closest('[data-eb-save],[data-eb-save-return]')&&page.querySelector('.eb-stepper'))saveDraft(window.KnoraEntityBuilder.state());
    if(e.target.closest('[data-project-graph-action="发布"]')&&window.KnoraGraphBatchPublication){e.preventDefault();e.stopImmediatePropagation();return window.KnoraGraphBatchPublication.open();}
    if(MODEL_TYPES.includes(kind())){
      const batch=e.target.closest('[data-op-batch-build],[data-batch-publish]');
      if(batch){
        e.preventDefault();e.stopImmediatePropagation();
        const models=batchModels(page);
        if(!models.length)return notice('请先选择可编辑的对象。');
        return batch.matches('[data-batch-publish]')?publishSpace(models):publish(models);
      }
      if(card&&e.target.closest('[data-op-build],[data-oac-entity-publish],[data-oac-space-publish],[data-op-grant]')){
        e.preventDefault();e.stopImmediatePropagation();
        const model=cardModel(card,kind());
        if(e.target.closest('[data-op-grant]'))return projectAuthorization(model);
        return e.target.closest('[data-oac-space-publish]')?publishSpace([model]):publish([model]);
      }
    }
    if(personal()){
      if(card&&e.target.closest('[data-op-detail]')){e.preventDefault();e.stopImmediatePropagation();return detail(cardModel(card,kind()));}
      return;
    }
    const capabilityCard=e.target.closest('.om-card,.agent-app-card');const capabilityPublish=e.target.closest('[data-oac-space-publish]');if(capabilityCard&&capabilityPublish&&!MODEL_TYPES.includes(P.type(capabilityPublish.dataset.oacSpacePublish))){e.preventDefault();e.stopImmediatePropagation();return publishCard(capabilityCard,capabilityPublish.dataset.oacSpacePublish);}
    if(card&&MODEL_TYPES.includes(kind())){
      const m=cardModel(card,kind());
      if(m.ownerProject!==project()&&e.target.closest('[data-oac-entity-delete]')){e.preventDefault();e.stopImmediatePropagation();return notice('仅来源项目可删除对象。');}
      if(e.target.closest('[data-op-request-edit]')){e.preventDefault();e.stopImmediatePropagation();return canEdit(m)?openEditor(m):requestEdit(m);}
      if(kind()==='event'&&e.target.closest('button')?.textContent.trim()==='编辑'){e.preventDefault();e.stopImmediatePropagation();return detail(m);}
      if(m.ownerProject!==project()&&e.target.closest('[data-entity-edit]')){e.preventDefault();e.stopImmediatePropagation();return detail(m);}
      if(e.target.closest('[data-op-detail]')||(m.ownerProject!==project()&&!canEdit(m)&&!e.target.closest('button,input,[data-project-group]'))){e.preventDefault();e.stopImmediatePropagation();return detail(m);}
    }
    if(e.target.closest('[data-batch-publish]')&&['action','flow'].includes(kind())){e.preventDefault();e.stopImmediatePropagation();const models=Array.from(page.querySelectorAll('.om-batch-card-check:checked:not(:disabled)')).map(box=>box.closest('.om-card')).filter(card=>!card.hidden&&card.style.display!=='none'&&!card.classList.contains('op-level-hidden')).map(card=>MODEL_TYPES.includes(kind())?cardModel(card,kind()):capabilityModel(card,kind()));if(models.length)return publish(models);}
    const graphNode=e.target.closest('.semantic-node');if(graphNode?._opModel){e.preventDefault();e.stopImmediatePropagation();return detail(graphNode._opModel);}
    if(e.target.closest('[data-project-graph-action="发布"]')){e.preventDefault();e.stopImmediatePropagation();const models=Array.from(page.querySelectorAll('.semantic-node')).filter(n=>n._opModel&&canEdit(n._opModel)&&!n.classList.contains('op-level-hidden')&&!n.classList.contains('is-filtered')).map(n=>n._opModel);if(models.length)return publish(models);}
  },true);
  window.addEventListener('change',e=>{if(e.target.matches('.om-batch-card-check,[data-op-level],[data-op-origin],[data-op-graph-level]')||e.target.closest('#projectSemanticGraph .semantic-toolbar'))schedule();});
  window.addEventListener('input',e=>{if(e.target.closest('#projectSemanticGraph .semantic-toolbar'))schedule();});
  window.addEventListener('storage',schedule);
  function retryPublication(card,id) {
    const model=cardModel(card,'entity'),data=state();
    const failedBuild=data.buildHistory?.filter(r=>r.modelId===model.id).at(-1);
    if(failedBuild?.id===id&&failedBuild.canRetry&&failedBuild.version==='V'+(Number(model.version)+1)){
      if(!canEdit(model)||model.draft)return false;
      buildModels([model],[publicationExample(model,'structure')],false,id);
      return true;
    }
    const attempts=data.requests.filter(r=>r.type==='publish'&&r.project===project()&&r.models.some(m=>m.id===model.id));
    const prev=attempts.at(-1);
    if(!prev||!prev.models[0].generateNewFlow||prev.id!==id||!['失败','发布失败'].includes(prev.status)||!canEdit(model)||personal()||prev.models.length!==1||prev.models[0].version!==model.version) return false;
    const started=Date.now();
    const retry={...prev,id:'op-'+started+'-retry',retryOf:id,applicant:currentApplicant(),created:new Date(started).toLocaleString('zh-CN'),started,status:'发布中',demoFailure:false};
    delete retry.finished;
    delete retry.failureReason;
    delete retry.error;
    data.requests.push(retry);
    save(data);
    return true;
  }
  function publicationHistory(card) {
    const model=cardModel(card,'entity');
    const data=state();
    const builds=(data.buildHistory||[]).filter(r=>r.modelId===model.id).reverse();
    const legacy=data.requests.filter(r=>r.type==='publish' && !r.spaceOnly && r.project===project())
      .flatMap(r=>r.models.filter(m=>m.id===model.id).map(m=>{
        const version='V'+(Number(m.version||0)+1);
        const status=r.status==='已发布'?'发布成功':r.status==='失败'?'发布失败':r.status;
        const time=r.finished||r.created, reason=r.rejection||r.error||r.failureReason||'';
        const steps=[{time:r.created,title:r.retryOf?'重新发布':'提交发布申请',detail:r.retryOf?'沿用 '+version+' 的配置，原记录 '+r.retryOf:r.reason||m.name}];
        if(r.started)steps.push({time:new Date(r.started).toLocaleString('zh-CN'),title:'开始发布',detail:r.rule?.required?'审批通过':'无需审批'});
        if(m.generateNewFlow&&r.finished&&status==='发布成功')steps.push({time,title:'生成治理流程',detail:'治理流程生成完成'});
        if(r.finished||!['审批中','发布中'].includes(status))steps.push({time,title:status,detail:reason||(status==='发布成功'?m.name+' 已切换至 '+version:status)});
        return {id:r.id,retryOf:r.retryOf,canRetry:!!m.generateNewFlow&&!personal()&&canEdit(model)&&r.models.length===1&&m.version===model.version,version,status,time,operator:r.applicant,target:r.target?.path,reason,steps,
          impacts:m.releaseImpacts,changes:m.releaseChanges?.length?m.releaseChanges:!m.version?[{item:'首次发布',value:m.name}]:[],
          props:m.definition?.properties||[]};
      })).reverse();
    return builds.concat(legacy);
  }
  window.KnoraOntologyPublication={state,save,openEditor,retryPublication,publishSpace,spaceIssue,modelAction,publicationHistory,saveModelConfiguration,portalItems,showRequest,requestResources,publishCard,publish,catalog,canEdit,projectPath,project,personal,bindApproval,publishBuilder,saveDraft,canEditId,target,accessible,config,currentModel,modelForCard:(card,type='entity')=>cardModel(card,type)};
  const observer=new MutationObserver(schedule);observer.observe(document.getElementById('ontologyModulePage')||document.getElementById('content')||document.body,{childList:true,subtree:true});
  setInterval(()=>{tick();const mask=document.querySelector('.op-mask[data-request-id]');if(mask){const r=state().requests.find(r=>r.id===mask.dataset.requestId);if(r&&(r.status==='发布中'||(r.status==='发布失败'&&!mask.textContent.includes('发布失败'))||(r.status==='已发布'&&!mask.textContent.includes('发布成功'))))showRequest(r.id,{readOnly:mask.dataset.readOnly==='true'});}},1000);
  // Support the drawer opened before this deferred script ran.
  document.querySelectorAll('.spm-mask').forEach(mask=>{const title=mask.querySelector('.spm-drawer h2');if(title)bindApproval(mask,title.textContent);});
  window.addEventListener('resize',schedule);
  window.addEventListener('knora:ontology-publication-updated',schedule);
  schedule();
  window.dispatchEvent(new Event('knora:ontology-publication-updated'));
})();
