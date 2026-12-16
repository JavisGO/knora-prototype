(function(){
  'use strict';
  const P=window.KnoraOntologyPublication;
  if(!P)return;
  const labels={entity:'实体',relation:'关系',event:'事件'};
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function modal(title,body,footer){
    document.querySelector('.op-mask')?.remove();
    const mask=document.createElement('div');mask.className='op-mask ogp-mask';
    mask.innerHTML='<section class="op-dialog" role="dialog" aria-modal="true" aria-label="'+esc(title)+'"><header><div><small>语义图谱 · 批量发布</small><h2>'+esc(title)+'</h2></div><button data-close aria-label="关闭">×</button></header><main>'+body+'</main><footer>'+footer+'</footer></section>';
    mask.addEventListener('click',e=>{if(e.target===mask||e.target.closest('[data-close]'))mask.remove();});document.body.append(mask);return mask;
  }
  function open(){
    const graphNodes=[...document.querySelectorAll('#projectSemanticGraph .semantic-node')];
    const models=P.catalog().filter(m=>labels[m.type]&&(P.personal()?m.ownerProject===P.project():P.accessible(m)));
    const seen=new Set();const rows=models.filter(m=>!seen.has(m.id)&&seen.add(m.id)).map(m=>{
      const node=graphNodes.find(n=>n._opModel?.id===m.id||n.dataset.graphName===m.name);
      return {...m,tags:(node?.dataset.graphTags||m.tags||'').toString().split(/[ ,，]+/).filter(Boolean)};
    });
    const chosen=new Set();let query='',tag='';const collapsed=new Set();
    function picker(){
      const tags=[...new Set(rows.flatMap(m=>m.tags))];
      const mask=modal('批量发布','<p class="op-note">'+(P.personal()?'选择需要创建或更新模型的实体、关系、事件。':'可批量创建或更新模型。仅已创建且尚未发布到空间的对象可发布到空间。')+'</p><div class="ogp-filters"><input data-search placeholder="搜索实体、关系、事件" value="'+esc(query)+'"><select data-tag><option value="">全部标签</option>'+tags.map(t=>'<option '+(t===tag?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></div><div class="ogp-tree"></div><p class="ogp-error" role="alert"></p>','<span data-count></span><button class="btn" data-close>取消</button><button class="btn" data-graph>发布到图分析</button><button class="btn" data-space '+(P.personal()?'hidden':'')+'>发布到空间</button><button class="btn primary" data-publish>创建模型</button>');
      const editable=m=>P.personal()||P.canEdit(m);
      const filtered=()=>rows.filter(m=>(!query||(m.name+' '+m.api).toLowerCase().includes(query.toLowerCase()))&&(!tag||m.tags.includes(tag)));
      function sync(){
        mask.querySelector('[data-count]').textContent='已选择 '+chosen.size+' 项';
        mask.querySelectorAll('[data-publish],[data-graph]').forEach(b=>b.disabled=!chosen.size);
        const selection=rows.filter(m=>chosen.has(m.id));
        mask.querySelector('[data-publish]').textContent=P.modelAction(selection);
        const invalid=selection.find(m=>P.spaceIssue(m));
        mask.querySelector('[data-space]').disabled=!selection.length||!!invalid;
        mask.querySelector('[data-space]').title=invalid?P.spaceIssue(invalid):'';
        mask.querySelectorAll('[data-group],[data-all]').forEach(c=>{const list=filtered().filter(m=>editable(m)&&(!c.dataset.group||m.type===c.dataset.group));const n=list.filter(m=>chosen.has(m.id)).length;c.checked=!!list.length&&n===list.length;c.indeterminate=n>0&&n<list.length;c.disabled=!list.length;});
      }
      function draw(){
        const list=filtered();mask.querySelector('.ogp-tree').innerHTML='<label class="ogp-all"><input type="checkbox" data-all> 全选</label>'+Object.entries(labels).map(([type,name])=>{
          const group=list.filter(m=>m.type===type);return '<section><div class="ogp-group"><button data-toggle="'+type+'" aria-label="展开或收起'+name+'">'+(collapsed.has(type)?'▸':'▾')+'</button><label><input type="checkbox" data-group="'+type+'"> '+name+' <small>('+group.length+')</small></label></div><div '+(collapsed.has(type)?'hidden':'')+'>'+group.map(m=>'<label class="ogp-row"><input type="checkbox" data-model="'+esc(m.id)+'" '+(chosen.has(m.id)?'checked ':'')+(!editable(m)?'disabled':'')+'><span>'+esc(m.name)+'<small>'+esc(m.api)+'</small></span><em>'+(!editable(m)?'无编辑权限':esc(m.status==='已发布'?'已发布到 '+m.target.name:m.version?'已创建 · 未发布到空间':'草稿'))+'</em></label>').join('')+(!group.length?'<p class="ogp-empty">暂无匹配的'+name+'</p>':'')+'</div></section>';
        }).join('');sync();
      }
      mask.querySelector('[data-search]').oninput=e=>{query=e.target.value.trim();draw();};
      mask.querySelector('[data-tag]').onchange=e=>{tag=e.target.value;draw();};
      mask.querySelector('.ogp-tree').onchange=e=>{const c=e.target;if(c.dataset.model){if(c.checked)chosen.add(c.dataset.model);else chosen.delete(c.dataset.model);}else filtered().filter(m=>editable(m)&&(!c.dataset.group||m.type===c.dataset.group)).forEach(m=>c.checked?chosen.add(m.id):chosen.delete(m.id));draw();};
      mask.querySelector('.ogp-tree').onclick=e=>{const b=e.target.closest('[data-toggle]');if(b){const t=b.dataset.toggle;collapsed.has(t)?collapsed.delete(t):collapsed.add(t);draw();}};
      const selected=()=>rows.filter(m=>chosen.has(m.id));
      mask.querySelector('[data-publish]').onclick=()=>{
        if(!chosen.size)return;
        P.publish(selected(),{back:picker});
      };
      mask.querySelector('[data-space]').onclick=()=>P.publishSpace(selected(),{back:picker});
      mask.querySelector('[data-graph]').onclick=()=>graphMode(selected(),picker);
      mask.onkeydown=e=>{if(e.ctrlKey&&e.key==='Enter'){e.preventDefault();mask.querySelector('[data-publish]').click();}};
      draw();
    }
    picker();
  }
  function graphMode(models,back){
    const mask=modal('发布到图分析','<div class="op-names">'+models.map(m=>'<span>'+esc(m.name)+'</span>').join('')+'</div><p class="op-note">选择发布内容，完成后可前往图库分析组件。</p><label class="ogp-mode"><input type="radio" name="ogp-mode" value="model" checked><span><b>只发布模型</b><small>在图库中创建所选实体、关系、事件的模型，不同步数据。</small></span></label><label class="ogp-mode"><input type="radio" name="ogp-mode" value="data"><span><b>发布模型 + 数据</b><small>在图库中创建所选模型，并同步对应数据，用于后续图分析。</small></span></label>','<button class="btn" data-back>上一步</button><button class="btn" data-close>取消</button><button class="btn primary" data-confirm>确认发布到图分析</button>');
    mask.querySelector('[data-back]').onclick=back;
    mask.querySelector('[data-confirm]').onclick=()=>run(models,mask.querySelector('input:checked').value,true);
  }
  function run(models,mode,graph){
    const mask=modal(graph?'正在发布到图分析':'正在发布模型','<div class="ogp-progress" role="status"><span>◌</span><h3>正在创建模型…</h3><p>本次发布 '+models.length+' 个对象</p></div>','<button class="btn" disabled>发布中…</button>');
    mask.querySelector('[data-close]').disabled=true;
    const progress=mask.querySelector('.ogp-progress h3');
    if(graph&&mode==='data')setTimeout(()=>{progress.textContent='模型已创建，正在同步数据…';},750);
    setTimeout(()=>{
      const record={project:P.project(),models:models.map(m=>({id:m.id,type:m.type,name:m.name,api:m.api})),mode,created:new Date().toISOString(),status:'已完成'};
      // Static prototype only: demonstrate model creation/data sync without external requests.
      try{localStorage.setItem((graph?'knora:graph-publication:':'knora:personal-model-publication:')+P.project(),JSON.stringify(record));}catch(_){}
      if(!mask.isConnected)return;
      const url='graph-analysis.html?'+new URLSearchParams({project:P.project(),source:'ontology',mode}).toString();
      modal(graph?'已发布到图分析':'模型发布成功','<div class="ogp-progress"><span class="ogp-success">✓</span><h3>'+(graph?(mode==='data'?'图库模型创建及数据同步已完成':'图库模型创建已完成'):'所选模型已发布')+'</h3><p>'+esc(models.map(m=>m.name).join('、'))+'</p><p class="op-note">'+(graph?(mode==='data'?'可前往图库分析组件，使用本次发布的模型与数据进行分析。':'本次仅发布模型，未同步数据。可前往图库分析组件查看模型。'):'本次仅发布模型，不执行数据同步。')+'</p></div>','<button class="btn" data-close>关闭</button>'+(graph?'<a class="btn primary" data-graph-link href="'+esc(url)+'">前往图库分析组件 →</a>':''));
    },graph&&mode==='data'?1800:1000);
  }
  window.KnoraGraphBatchPublication={open};
})();
