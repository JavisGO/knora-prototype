(function(){
  'use strict';
  var DIALOG='.mine-share-modal:not(.pr2-public-auth-modal),.pr2-public-auth-modal,.data-auth-dialog,.multi-auth-dialog';
  var VIEW='[data-share-pane="view"],[data-public-auth-main-pane="view"],[data-ontology-auth-pane="view"],[data-data-auth-main-pane="view"],[data-agent-auth-pane="view"],[data-multi-auth-pane="view"]';
  var ROW='.mine-auth-row,.pr2-auth-overview-row,.data-auth-overview-row,.multi-auth-overview-row';
  function plain(node){return node?node.textContent.replace(/\s+/g,' ').trim():''}
  function value(cell){return plain(cell)}
  function sourceType(dialog){if(dialog.matches('.mine-share-modal:not(.pr2-public-auth-modal)'))return 'personal';if(dialog.matches('.pr2-public-auth-modal'))return 'document';if(dialog.matches('.multi-auth-dialog'))return 'generic';return 'structured'}
  function resourceName(dialog,source,type){
    if(dialog.dataset.authResourceName)return dialog.dataset.authResourceName;
    if(type==='personal'){var doc=source.querySelector('.mine-auth-row>span:first-child b');return plain(doc)||'当前文件'}
    var subtitle=dialog.querySelector(':scope>header p');if(subtitle)return plain(subtitle).split(' · ')[0];
    var generic=dialog.querySelector('.pr2-multi-form>p>b');return plain(generic)||'当前资源';
  }
  function resourceLabel(dialog,type){
    if(type==='personal'||type==='document')return '文件名称';
    var title=plain(dialog.querySelector(':scope>header h2'));
    if(/数据库/.test(title))return '数据库名称';
    if(/数据表/.test(title))return '表名称';
    if(/实体/.test(title))return '实体名称';
    if(/关系/.test(title))return '关系名称';
    if(/事件/.test(title))return '事件名称';
    if(/流程/.test(title))return '流程名称';
    if(/智能体/.test(title))return '智能体名称';
    if(/Action|行为/.test(title))return 'Action名称';
    var kind=plain(dialog.querySelector('.pr2-multi-form>p>small')).split(' · ')[0];
    return kind?kind+'名称':'资源名称';
  }
  function readRows(source,type,resource){return Array.from(source.querySelectorAll(ROW)).map(function(row){
    var cells=Array.from(row.children),mine=type==='personal',grantee=mine?value(cells[1]):plain(cells[0]&&cells[0].querySelector('b'))||value(cells[0]);
    var objectType=mine?'用户':value(cells[1]),permission=value(cells[mine?2:2]),period=value(cells[mine?3:(cells.length>=5?4:3)]);
    var scope=!mine&&cells.length>=5?value(cells[3]):'',org=!mine?plain(cells[0]&&cells[0].querySelector('small')):'';
    return {source:row,resource:mine?plain(cells[0]&&cells[0].querySelector('b'))||resource:resource,grantee:grantee,granter:row.dataset.grantor||'陈宇',objectType:objectType,permission:permission,period:period,scope:scope,org:org};
  })}
  function cell(textValue,className){var el=document.createElement('span');if(className)el.className=className;el.textContent=textValue||'—';return el}
  // Entity, relation and event grant management; other resource views stay unchanged.
  function renderOntology(dialog,output,resource){
    var api=window.KnoraOntologyAuthV4,expanded=new Set(),filterValue='all',query='';
    function esc(v){return String(v==null?'':v).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
    function attributes(g){return (resource.attributes||[]).filter(function(a){return g.range!=='指定属性'||(g.fields||[]).includes(a[0])})}
    function dates(g){var parts=(g.period||'').split(' 至 ');return parts.length===2?parts:['','']}
    function status(g){var d=dates(g),now=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Shanghai'});return d[0]&&now<d[0]?'待生效':d[1]&&now>d[1]?'已过期':'授权中'}
    function list(){
      var grants=api.grants(resource),rows=grants.filter(function(g){return (filterValue==='all'||g.objectType===filterValue)&&(!query||(g.name+' '+g.org).toLowerCase().includes(query.toLowerCase()))});
      output.innerHTML='<div class="oa-resource">授权资源 <b>1 个资源</b><span>'+esc(resource.name)+'</span></div><div class="oa-tools"><select data-oa-filter aria-label="筛选授权对象类型">'+[['all','全部对象'],['用户','用户'],['角色','角色'],['全体用户','全体用户']].map(function(o){return '<option value="'+o[0]+'" '+(filterValue===o[0]?'selected':'')+'>'+o[1]+'</option>'}).join('')+'</select><input data-oa-search placeholder="搜索被授权对象" aria-label="搜索被授权对象" value="'+esc(query)+'"><span>共 '+grants.length+' 条授权</span></div><div class="oa-table-scroll"><table class="oa-table"><thead><tr>'+['','被授权对象','授权人','对象类型','权限','授权范围','有效期','授权状态','操作'].map(function(h){return '<th>'+h+'</th>'}).join('')+'</tr></thead><tbody>'+rows.map(function(g){var attrs=attributes(g),open=expanded.has(g.id),st=status(g);return '<tr data-oa-row="'+esc(g.id)+'"><td><button data-oa-expand="'+esc(g.id)+'" aria-label="展开授权属性" aria-expanded="'+open+'">'+(open?'⊖':'⊕')+'</button></td><td>'+esc(g.name)+'</td><td>'+esc(g.grantor||'陈宇')+'</td><td>'+esc(g.objectType)+'</td><td><em class="oa-badge">查看</em></td><td><button data-oa-expand="'+esc(g.id)+'">'+(g.range==='指定属性'?attrs.length+' 个属性':'全部属性')+' <small>（可展开查看）</small></button></td><td>'+esc(g.period||'长期有效')+'</td><td><em class="oa-badge '+(st==='授权中'?'':'muted')+'">'+st+'</em></td><td class="oa-actions"><button data-oa-edit="'+esc(g.id)+'">编辑</button><button class="danger" data-oa-revoke="'+esc(g.id)+'">取消授权</button></td></tr>'+(open?'<tr class="oa-expanded"><td colspan="9">'+attrs.map(function(a){return '<span class="oa-chip '+(a[3]==='是'?'primary-key':'')+'" title="'+esc(a[1])+' · '+esc(a[2])+'">'+esc(a[0])+(a[3]==='是'?' · 主键':'')+'</span>'}).join('')+'</td></tr>':'')}).join('')+(rows.length?'':'<tr><td colspan="9" class="oa-empty">暂无符合条件的授权记录</td></tr>')+'</tbody></table></div>';
      output.querySelector('[data-oa-filter]').onchange=function(e){filterValue=e.target.value;list()};
      output.querySelector('[data-oa-search]').oninput=function(e){query=e.target.value;var pos=e.target.selectionStart;list();var input=output.querySelector('[data-oa-search]');input.focus();input.setSelectionRange(pos,pos)};
      output.querySelectorAll('[data-oa-expand]').forEach(function(b){b.onclick=function(){var id=b.dataset.oaExpand;if(expanded.has(id))expanded.delete(id);else expanded.add(id);list()}});
      output.querySelectorAll('[data-oa-edit]').forEach(function(b){b.onclick=function(){edit(grants.find(function(g){return g.id===b.dataset.oaEdit}))}});
      output.querySelectorAll('[data-oa-revoke]').forEach(function(b){b.onclick=function(){var index=grants.findIndex(function(g){return g.id===b.dataset.oaRevoke}),g=grants[index];if(!g||!confirm('确定取消“'+g.name+'”对“'+resource.name+'”的此项授权？'))return;grants.splice(index,1);if(g.objectType==='全体用户'){resource.ontologyVisibility={mode:'specified',start:'',end:''};var specified=dialog.querySelector('[name=ontologyVisibility][value=specified]');if(specified){specified.checked=true;specified.dispatchEvent(new Event('change',{bubbles:true}))}}window.KnoraSpacePolicy?.saveAuth(resource);list()}});
    }
    function edit(grant){
      var d=dates(grant),all=grant.objectType==='全体用户',keys=api.primaryKeys(resource),picked=new Set(keys.concat(attributes(grant).map(function(a){return a[0]}))),refresh=null;
      /* 属性勾选列表、属性权限模板栏（卡片头右侧）与「新增授权」共用同一组件；主键始终强制包含 */
      output.innerHTML='<div class="oa-edit-heading"><h3>编辑授权</h3><button data-oa-cancel>返回已授权列表</button></div><div class="oa-resource">授权资源 <b>1 个资源</b><span>'+esc(resource.name)+'</span></div><div class="oa-edit-grid"><section class="oa-card"><h3>授权对象</h3><div class="oa-target"><b>'+esc(grant.name)+'</b><p>'+esc(grant.objectType)+'</p><small>'+esc(grant.org)+'</small></div></section><section class="oa-card oat-scope" data-oat-scope><header class="oat-card-head"><h3>授权范围</h3>'+(all?'':'<div class="oat-tpl-bar" data-oat-tpl-bar></div>')+'</header><div class="oa-edit-body">'+(all?'<p>全体用户可查看对象全部属性数据</p>':'<div class="oa-range"><label><input type="radio" name="oa-range" value="全部属性" '+(grant.range!=='指定属性'?'checked':'')+'><span><b>全部属性</b><small>可查看当前本体的全部属性</small></span></label><label><input type="radio" name="oa-range" value="指定属性" '+(grant.range==='指定属性'?'checked':'')+'><span><b>指定属性</b><small>仅可查看勾选的属性</small></span></label></div><div data-oa-fields>'+api.fieldListHtml(resource,'data-oa-field',function(name){return picked.has(name)})+'</div>')+'<div class="oat-meta"><div class="oat-meta-row"><b>有效期</b><small>不填表示长期有效</small></div>'+api.periodHtml('data-oa-start','data-oa-end',d[0],d[1],'授权开始日期','授权结束日期')+'</div><p class="oa-error" role="alert"></p></div></section></div><footer class="oa-edit-footer"><span>授权对象：'+esc(grant.name)+'</span><button data-oa-cancel>取消</button><button class="primary" data-oa-save>保存</button></footer>';
      /* 保存内容 = 当时的具体勾选（快照），与是否套用过模板无关 */
      function chosen(){return Array.from(output.querySelectorAll('[data-oa-field]:checked')).map(function(c){return c.value}).concat(keys).filter(function(name,index,list){return list.indexOf(name)===index})}
      function sync(){if(all)return;var specific=output.querySelector('[name=oa-range]:checked').value==='指定属性',fields=output.querySelector('[data-oa-fields]');if(fields.hidden===specific)fields.hidden=!specific;refresh()}
      output.querySelectorAll('[name=oa-range]').forEach(function(r){r.onchange=sync});
      if(!all){refresh=api.bindFieldList(output.querySelector('[data-oa-fields]'));api.bindDatePlaceholders(output)}
      output.querySelectorAll('[data-oa-cancel]').forEach(function(b){b.onclick=list});
      output.querySelector('[data-oa-save]').onclick=function(){var range=all?'对象全部数据（行权限仍生效）':output.querySelector('[name=oa-range]:checked').value,start=output.querySelector('[data-oa-start]').value,end=output.querySelector('[data-oa-end]').value,error=output.querySelector('.oa-error');if(range==='指定属性'&&!chosen().length){error.textContent='请至少选择一个授权属性';return}if((start&&!end)||(!start&&end)||(start&&end&&start>end)){error.textContent='请填写完整有效期，或全部留空表示长期有效';return}grant.range=range;grant.fields=range==='指定属性'?chosen():[];grant.period=start?start+' 至 '+end:'长期有效';if(all){resource.ontologyVisibility={mode:'all',start:start,end:end};dialog.querySelector('[data-ontology-all-start]').value=start;dialog.querySelector('[data-ontology-all-end]').value=end}window.KnoraSpacePolicy?.saveAuth(resource);expanded.add(grant.id);list()};
      /* 属性权限模板：与「新增授权」同一挂载方式 */
      if(!all&&window.KnoraAttrTemplates)window.KnoraAttrTemplates.mount({item:resource,host:output.querySelector('[data-oat-tpl-bar]'),scope:output.querySelector('[data-oat-scope]'),getFields:chosen,setFields:function(names){output.querySelectorAll('[data-oa-field]').forEach(function(c){var on=names.indexOf(c.value)>-1;if(c.checked!==on)c.checked=on});refresh()},getRange:function(){return output.querySelector('[name=oa-range]:checked').value},setRange:function(value){var radio=output.querySelector('[name=oa-range][value="'+value+'"]');if(radio&&!radio.checked){radio.checked=true;sync()}}});
      sync();
    }
    list();
  }

  function render(dialog){
    var pane=dialog.querySelector(VIEW);if(!pane)return;
    var source=pane.querySelector('.auth-unified-source'),output=pane.querySelector('.auth-unified-output');if(!source||!output)return;
    var ontologyId=dialog.dataset.ontologyResourceId,ontology=ontologyId&&window.KnoraOntologyAuthV4&&window.KnoraOntologyAuthV4.items().find(function(r){return r.id===ontologyId});if(ontology&&['entity','relation','event'].includes(ontology.type)){renderOntology(dialog,output,ontology);return;}
    var type=sourceType(dialog),resource=resourceName(dialog,source,type),label=resourceLabel(dialog,type),rows=readRows(source,type,resource);
    output.replaceChildren();
    var tools=document.createElement('div');tools.className='auth-unified-tools';
    var filter=document.createElement('select');filter.setAttribute('aria-label','筛选授权对象类型');[['all','全部对象'],['用户','用户'],['角色','角色']].forEach(function(pair){var option=document.createElement('option');option.value=pair[0];option.textContent=pair[1];filter.appendChild(option)});
    var searchWrap=document.createElement('label');searchWrap.className='auth-unified-search';var search=document.createElement('input');search.placeholder='搜索被授权对象';search.setAttribute('aria-label','搜索被授权对象');var icon=document.createElement('span');icon.textContent='⌕';searchWrap.append(search,icon);tools.append(filter,searchWrap);output.appendChild(tools);
    var table=document.createElement('div');table.className='auth-unified-table';var head=document.createElement('div');head.className='auth-unified-grid auth-unified-head';[label,'被授权对象','授权人','对象类型','权限','有效期','操作'].forEach(function(h){var b=document.createElement('b');b.textContent=h;head.appendChild(b)});table.appendChild(head);
    var list=document.createElement('div');list.className='auth-unified-list';table.appendChild(list);output.appendChild(table);
    var records=[];
    rows.forEach(function(record){var wrapper=document.createElement('div');wrapper.className='auth-unified-record';var grid=document.createElement('div');grid.className='auth-unified-grid auth-unified-row';
      grid.append(cell(record.resource,'auth-unified-resource'),cell(record.grantee,'auth-unified-grantee'),cell(record.granter),cell(record.objectType),cell(record.permission,'auth-unified-permission'),cell(record.period));
      var action=document.createElement('span');action.className='auth-unified-action';var button=document.createElement('button');button.type='button';button.textContent='详情';action.appendChild(button);grid.appendChild(action);wrapper.appendChild(grid);
      var detail=document.createElement('div');detail.className='auth-unified-detail';detail.hidden=true;var info=document.createElement('span');info.textContent='授权对象：'+record.grantee+(record.org?' · '+record.org:'')+'　授权人：'+record.granter+(record.scope?'　授权范围：'+record.scope:'');detail.appendChild(info);
      record.source.querySelectorAll('button').forEach(function(original){var proxy=document.createElement('button');proxy.type='button';proxy.textContent=plain(original);proxy.addEventListener('click',function(){original.click()});detail.appendChild(proxy)});
      button.addEventListener('click',function(){detail.hidden=!detail.hidden;button.textContent=detail.hidden?'详情':'收起'});wrapper.appendChild(detail);list.appendChild(wrapper);records.push({node:wrapper,data:record})
    });
    var empty=document.createElement('div');empty.className='auth-unified-empty';empty.innerHTML='<span aria-hidden="true">▱</span><p>暂无授权记录</p>';list.appendChild(empty);
    function update(){var chosen=filter.value,word=search.value.trim().toLowerCase(),visible=0;records.forEach(function(entry){var match=(chosen==='all'||entry.data.objectType===chosen)&&(!word||entry.data.grantee.toLowerCase().includes(word));entry.node.hidden=!match;if(match)visible++});empty.hidden=visible>0}
    filter.addEventListener('change',update);search.addEventListener('input',update);update();
  }
  function setup(dialog){if(dialog.dataset.authUnifiedDone)return;var pane=dialog.querySelector(VIEW);if(!pane)return;dialog.dataset.authUnifiedDone='1';dialog.classList.add('auth-unified-dialog');pane.classList.add('auth-unified-pane');var source=document.createElement('div');source.className='auth-unified-source';while(pane.firstChild)source.appendChild(pane.firstChild);var output=document.createElement('div');output.className='auth-unified-output';pane.append(source,output);render(dialog)}
  function scan(root){if(root.nodeType!==1&&root.nodeType!==9)return;if(root.matches&&root.matches(DIALOG))setup(root);if(root.querySelectorAll)root.querySelectorAll(DIALOG).forEach(setup)}
  function start(){scan(document);new MutationObserver(function(mutations){mutations.forEach(function(m){var target=m.target.nodeType===1?m.target:m.target.parentElement;if(target&&target.closest&&target.closest('.auth-unified-output'))return;if(target&&target.closest){var source=target.closest('.auth-unified-source');if(source){var dialog=source.closest(DIALOG);if(dialog)render(dialog);return}}m.addedNodes.forEach(scan)})}).observe(document.body,{childList:true,subtree:true})}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();
