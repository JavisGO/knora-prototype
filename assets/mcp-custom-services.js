(function(){'use strict';const page=document.getElementById('ontologyModulePage');if(!page)return;let host;const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const entry = new URLSearchParams(location.search);
let serviceView = true;
let currentService = entry.get('service') ? 'agent:' + entry.get('service') : null;
const project = new URLSearchParams(location.search).get('project') || 'personal';
const publishPrefix = 'knora:mcp-publish:v1:' + project + ':';
const externalKey = 'knora:external-mcp:v1:' + project;

function serviceList(box, query) {
  const services = JSON.parse(localStorage.getItem(externalKey) || '[]');
  const demoTools = [
    {name:'add', description:'计算两个数的和', inputs:[['a','数值'],['b','数值']]},
    {name:'echo', description:'返回传入的文本', inputs:[['message','文本']]},
    {name:'fail', description:'返回工具错误或协议错误', inputs:[['mode','文本']]}
  ];
  const cards = [{id:'demo',name:'SondaHub MCP', description:'外部服务示例 · 展示 3 个工具', url:'https://api.sondahub.com/mcp',tools:demoTools},
    ...services.map((service,index) => ({...service,id:'external:'+index,url:service.url || service.description,tools:[]}))];
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(publishPrefix)) continue;
    let record;
    try { record = JSON.parse(localStorage.getItem(key)); } catch { continue; }
    const config = record?.published?.config;
    if (!config) continue;
    const agent = key.slice(publishPrefix.length);
    cards.push({id:'agent:'+agent,name:config.name,description:config.description,platform:true,
      agent:record.published.agentName || agent,enabled:record.enabled,version:record.version,time:record.published.time,
      tools:[{name:config.identifier,description:config.description,inputs:[['question','文本 · 必填']],outputs:[['answer','文本 · 必填']]}]});
  }
  const active = cards.find(card => card.id === currentService);
  if (active) { serviceDetail(box,active,query); return; }
  box.innerHTML = '<div class="ct-grid"><button class="ct-create" data-add-service>＋<br>添加 MCP 服务</button>' +
    cards.filter(card => card.name.includes(query)).map(card =>
      '<article class="ct-card"><h3>'+esc(card.name)+'</h3>'+sourceBadge(card)+'<p>'+esc(card.description)+
      '</p><footer>工具数量 '+card.tools.length+' <button data-service="'+esc(card.id)+'">查看详情</button></footer></article>').join('')+'</div>';
  box.querySelectorAll('[data-service]').forEach(button => button.onclick = () => {
    currentService = button.dataset.service;
    host.querySelector('#ct-search').value = '';
    content();
  });
  box.querySelector('[data-add-service]').onclick = () => {
    const dialog = document.createElement('dialog');
    dialog.className = 'ct-service-dialog';
    dialog.innerHTML = '<form><h3>添加 MCP 服务</h3><label>服务名称<input name="name" required></label><label>服务地址<input name="url" type="url" required placeholder="https://"></label><footer><button type="button">取消</button><button>添加</button></footer></form>';
    document.body.append(dialog);
    dialog.onclose = () => dialog.remove();
    dialog.querySelector('[type=button]').onclick = () => dialog.close();
    dialog.querySelector('form').onsubmit = event => {
      event.preventDefault();
      const fields = event.target.elements;
      if (!fields.name.value.trim()) { fields.name.focus(); return; }
      const latest = JSON.parse(localStorage.getItem(externalKey) || '[]');
      latest.push({name:fields.name.value.trim(), description:fields.url.value.trim()});
      localStorage.setItem(externalKey, JSON.stringify(latest));
      dialog.close();
      content();
    };
    dialog.showModal();
  };
}
function sourceBadge(card) {
  return card.platform ? '<span class="ct-source platform">平台服务</span>' : '<span class="ct-source external">外部服务</span>';
}
function serviceDetail(box,card,query) {
  const info = card.platform
    ? [['来源智能体',card.agent],['发布版本','V'+card.version],['服务状态',card.enabled?'启用':'停用'],['请求头','app-token、app-user（平台自动携带）']]
    : [['SSE端点URL',card.url],['请求头','—'],['HTTP超时时间（秒）','—'],['SSE读取超时时间（秒）','—']];
  const rows = card.tools.filter(tool => tool.name.includes(query));
  box.innerHTML = '<div class="ct-detail"><aside><button data-service-back>← 返回服务列表</button><h2>'+esc(card.name)+'</h2>'+sourceBadge(card)+
    '<p>'+esc(card.description)+'</p><p>工具数量 <b>'+card.tools.length+'</b></p><dl class="ct-service-info">'+
    info.map(([label,value])=>'<dt>'+label+'</dt><dd>'+esc(value)+'</dd>').join('')+'</dl></aside><section><div class="ct-toolbar"><b>工具列表</b></div>'+
    '<div class="ct-table"><table><thead><tr><th>工具名称</th><th>工具描述</th><th>更新时间</th><th>操作</th></tr></thead><tbody>'+
    rows.map((tool,index)=>'<tr><td>'+esc(tool.name)+'</td><td>'+esc(tool.description)+'</td><td>'+esc(card.time || '—')+'</td><td><button data-tool-info="'+index+'">详情</button></td></tr>').join('')+
    '</tbody></table></div><p class="ct-count">'+(rows.length?'共 '+rows.length+' 条':'暂无匹配工具')+'</p></section></div>';
  box.querySelector('[data-service-back]').onclick = () => {currentService=null;host.querySelector('#ct-search').value='';content();};
  box.querySelectorAll('[data-tool-info]').forEach(button=>button.onclick=()=>toolInfo(rows[Number(button.dataset.toolInfo)]));
}
function toolInfo(tool) {
  const dialog=document.createElement('dialog');
  dialog.className='ct-service-dialog';
  const params=(title,items)=>'<h4>'+title+'</h4><dl class="ct-service-info">'+items.map(([name,type])=>'<dt>'+esc(name)+'</dt><dd>'+esc(type)+'</dd>').join('')+'</dl>';
  dialog.innerHTML='<h3>'+esc(tool.name)+'</h3><p>'+esc(tool.description)+'</p><p>关联工作流数量　0</p>'+
    params('输入参数',tool.inputs)+params('输出参数',tool.outputs || [['mcp_resp_content','数组'],['mcp_resp_text','文本'],['mcp_resp_structured_content','数组']])+'<footer><button>关闭</button></footer>';
  document.body.append(dialog);
  dialog.onclose=()=>dialog.remove();
  dialog.querySelector('button').onclick=()=>dialog.close();
  dialog.showModal();
}
window.addEventListener('storage', event => {
  if (serviceView && host.querySelector('#ct-content') &&
      (event.key === externalKey || event.key?.startsWith(publishPrefix))) content();
});

function content(){if(host&&host.isConnected)serviceList(host.querySelector('#ct-content'),host.querySelector('#ct-search').value)}
function mount(){const section=page.querySelector('#tool-section-custom-mcp');if(!section||section.querySelector('[data-service-host]'))return;host=document.createElement('div');host.className='ct-page';host.dataset.serviceHost='1';host.innerHTML='<nav><b>MCP 服务</b><input id="ct-search" placeholder="搜索服务或工具"></nav><div id="ct-content"></div>';section.prepend(host);host.querySelector('#ct-search').oninput=content;content();if(entry.get('tab')==='custom'||entry.get('service'))page.querySelector('[data-tool-tab="1"]')?.click();}
new MutationObserver(mount).observe(page,{childList:true,subtree:true});mount();})();