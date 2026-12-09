'use strict';
function bindBusinessGraphViews(root) {
  const nav = root.querySelector('.semantic-view-switch');
  const toolbar = root.querySelector('.semantic-toolbar');
  const canvas = root.querySelector('.semantic-canvas');
  const overview = document.createElement('section');
  const structure = document.createElement('section');
  overview.className = 'bg-overview';
  structure.className = 'bg-structure';
  const entities = Array.from(canvas.querySelectorAll('[data-graph-type="entity"]'), n => n.dataset.graphName);
  const relations = Array.from(canvas.querySelectorAll('[data-graph-type="relation"]'), n => n.dataset.graphName);
  const layers = [
    ['应用层', ['应用 (2)','Agent (1)'], 3, '#585ab0'],
    ['逻辑层', ['Logic (1)','Tool (34)','Skill (0)'], 35, '#199674'],
    ['行为层', ['Action (1)'], 1, '#df8b35'],
    ['语义层', ['Entity ('+entities.length+')','Relation ('+relations.length+')','Event (1)'], entities.length+relations.length+1, '#1a62cf']
  ];
  const legend = document.createElement('div');
  legend.className = 'bg-legend';
  const planes = document.createElement('div');
  planes.className = 'bg-planes';
  layers.forEach(([name, labels, count, color]) => {
    const group = document.createElement('section');
    group.innerHTML = '<strong>'+name+'</strong>'+labels.map(label=>'<small>'+label+'</small>').join('');
    legend.append(group);
    const plane = document.createElement('div');
    plane.className = 'bg-plane';
    plane.style.setProperty('--dot-color', color);
    for(let i=0;i<count;i++){
      const point=document.createElement('i');
      point.style.left=(count===1?50:14+(i*23)%72)+'%';
      point.style.top=(count===1?50:18+(i*13)%64)+'%';
      plane.append(point);
    }
    planes.append(plane);
  });
  overview.append(legend,planes);
  structure.innerHTML='<header><h3>业务结构图</h3><small>事实 · 事理 · 行动</small></header>';
  const groups=[['事实层',entities.concat(relations,['工单状态变更'])],['事理层',['客户风险分析']],['行动层',['更新客户状态']]];
  groups.forEach(([label,items])=>{
    const section=document.createElement('section'),title=document.createElement('strong'),nodes=document.createElement('div');
    title.textContent=label;
    items.forEach(name=>{const node=document.createElement('span');node.textContent=name;nodes.append(node)});
    section.append(title,nodes);structure.append(section);
  });
  root.append(overview,structure);
  function show(view,update){
    const buttons=Array.from(nav.querySelectorAll('[data-graph-view]'));
    if(!buttons.some(b=>b.dataset.graphView===view))view='global';
    buttons.forEach(b=>{const selected=b.dataset.graphView===view;b.classList.toggle('active',selected);b.setAttribute('aria-pressed',String(selected))});
    toolbar.hidden=canvas.hidden=view!=='semantic';
    overview.hidden=view!=='global';structure.hidden=view!=='structure';
    if(update){const url=new URL(location.href);url.searchParams.set('graphView',view);history.replaceState(null,'',url)}
  }
  nav.addEventListener('click',e=>{const b=e.target.closest('[data-graph-view]');if(b)show(b.dataset.graphView,true)});
  show(new URLSearchParams(location.search).get('graphView'),false);
}
document.addEventListener('click',e=>{
  const link=e.target.closest('#documentExtractionEntry');
  if(link){const target=new URL(link.href);target.searchParams.set('project',new URLSearchParams(location.search).get('project')||'personal');link.href=target.href}
});
