(function (global) {
  "use strict";

  /* Knora 统一左侧导航（平铺 + 灰色分类标题，无折叠）
     - 顶部：品牌
     - 全局入口：首页 / 工作台 / 资源 / 项目 / 标签 / 运营（不受项目约束，页面顶部无固定栏）
     - 项目制入口：数据与知识、本体构建、本体建模、业务逻辑、业务行为、本体洞察
       （进入后页面顶部出现固定栏，含项目切换）
     - 底部：用户与通知
     本体管理页内二级入口为 button.ontology-module（页内切换）；其余页面为链接。 */

  var script = document.currentScript;
  if (script && script.src) {
    var cssHref = script.src.replace(/unified-nav\.js(\?.*)?$/, "unified-nav.css$1");
    if (!document.querySelector('link[href="' + cssHref + '"]')) {
      var link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = cssHref;
      document.head.appendChild(link);
    }
  }

  var KB_PAGE = "knowledge-base-management.html";
  var SCROLL_KEY = "knora:nav-scroll";

  var ICONS = {
    home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    database: '<ellipse cx="12" cy="5" rx="8" ry="3"/><path d="M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5"/><path d="M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    tag: '<path d="M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.2"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',
    network: '<circle cx="6" cy="12" r="2.6"/><circle cx="18" cy="5.5" r="2.6"/><circle cx="18" cy="18.5" r="2.6"/><path d="m8.3 10.8 7.4-4M8.3 13.2l7.4 4"/>',
    chart: '<path d="M3 3v18h18"/><path d="M8 17v-5M13 17V8M18 17v-8"/>',
    spark: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18"/>',
    book: '<path d="M4 4.5A2.5 2.5 0 0 1 6.5 2H20v17H6.5A2.5 2.5 0 0 0 4 21.5z"/><path d="M4 21.5V4.5M8 7h8"/>',
    build: '<path d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z"/><path d="M4 7.4l8 4.6 8-4.6M12 12v9.2"/>',
    graph: '<circle cx="12" cy="12" r="2.6"/><circle cx="5" cy="5.5" r="2"/><circle cx="19" cy="5.5" r="2"/><circle cx="12" cy="20" r="2"/><path d="m6.6 6.8 3.4 3.4M17.4 6.8l-3.4 3.4M12 14.6V18"/>',
    weave: '<circle cx="5" cy="6" r="2"/><circle cx="5" cy="18" r="2"/><circle cx="19" cy="12" r="2"/><path d="M7 6h3a4 4 0 0 1 4 4v.5M7 18h3a4 4 0 0 0 4-4v-.5M14 12h3"/>',
    layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 12.5 9 5 9-5"/><path d="m3 17 9 5 9-5"/>',
    logic: '<circle cx="6" cy="5" r="2"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="12" r="2"/><path d="M6 7v10"/><path d="M6 12h6a4 4 0 0 1 4 0"/>',
    rule: '<path d="M12 3 4.5 6v5.5c0 4.5 3 8 7.5 9.5 4.5-1.5 7.5-5 7.5-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
    action: '<path d="M13 2.5 4.5 13.5H11l-1 8 8.5-11H12z"/>',
    tool: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"/>',
    insight: '<path d="M3 3v18h18"/><path d="m7 15 4-4.5 3 3L20 7"/><path d="M16 7h4v4"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 8 3 8H3s3-1 3-8"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>',
    funnel: '<path d="M3 4h18l-7 8.5V18l-4 3v-8.5z"/>',
    plug: '<path d="M9 2v5M15 2v5"/><path d="M6 7h12v4a6 6 0 0 1-12 0z"/><path d="M12 17v5"/>',
    star: '<path d="m12 3 2.7 5.6 6.3.8-4.6 4.3 1.2 6.1L12 17l-5.6 2.8 1.2-6.1L3 9.4l6.3-.8z"/>',
    medal: '<circle cx="12" cy="8" r="5"/><path d="m9 12-1.8 9 4.8-3 4.8 3-1.8-9"/>',
    layout: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/>',
  };
  function svg(name) {
    return (
      '<svg class="un-ico" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">' +
      (ICONS[name] || "") +
      "</svg>"
    );
  }

  /* 全局入口（不受项目约束） */
  var globalItems = [
    { page: "home", label: "首页", icon: "home", href: "portal-home.html" },
    { page: "mine", label: "工作台", icon: "user", href: "portal-mine.html" },
    { page: "resources", label: "资源", icon: "database", href: "portal-resources.html" },
    { page: "projects", label: "项目", icon: "folder", href: "portal-projects.html" },
    { page: "tags", label: "标签", icon: "tag", href: "portal-tags.html" },
    { app: "operations", label: "运营", icon: "chart", href: "operations-dashboard.html" },
  ];

  /* 项目制入口。hidden:true 的分组暂不展示，保留定义便于恢复。
     module：本体管理页内的模块 key；href：独立页面。 */
  var projectGroups = [
    {
      title: "业务知识",
      items: [
        { module: "knowledge", label: "知识库", icon: "book" },
      ],
    },
    {
      title: "本体建模",
      items: [
        { module: "aigo", label: "自动建模", icon: "spark" },
        { module: "graph", label: "业务本体", icon: "network", group: ["graph", "entity", "relation", "event"] },
        { module: "kextract", label: "文档抽取", icon: "funnel" },
      ],
    },
    {
      title: "业务逻辑",
      items: [
        { module: "flow", label: "业务流程", icon: "logic" },
        { module: "rule", label: "业务规则", icon: "rule" },
      ],
    },
    {
      title: "业务行为",
      items: [
        { module: "action", label: "业务行动", icon: "action" },
        { module: "reasoning", label: "智能体", icon: "graph" },
        { module: "tool", label: "平台工具", icon: "tool" },
        { module: "mcp", label: "MCP", icon: "plug" },
        { module: "skill", label: "Skill", icon: "medal" },
      ],
    },
    {
      title: "智能应用",
      hidden: true,
      items: [
        { module: "skill", label: "技能", icon: "star" },
        { module: "reasoning", label: "智能体", icon: "graph" },
        { module: "ui", label: "用户界面", icon: "layout" },
      ],
    },
    {
      title: "本体洞察",
      items: [
        { app: "entity", label: "实体看板", icon: "grid", href: "entity-dashboard.html" },
        { app: "graph", label: "知识推演", icon: "insight", href: "graph-analysis.html" },
      ],
    },
    {
      title: "经纶",
      hidden: true,
      items: [{ app: "jinglun", label: "经纶", icon: "weave", href: "jinglun.html?view=project-overview" }],
    },
  ];

  function row(item, o) {
    var active = o.active;
    var inner =
      '<span class="nav-icon">' +
      svg(item.icon) +
      "</span><span><b>" +
      item.label +
      "</b></span>" +
      (item.badge ? "<em>" + item.badge + "</em>" : "");
    var attrs =
      ' title="' +
      item.label +
      '"' +
      (active ? ' aria-current="page"' : "") +
      (o.dataApp ? ' data-app="' + o.dataApp + '"' : "");
    if (o.button) {
      return (
        '<button type="button" class="nav-link ontology-module' +
        (active ? " active" : "") +
        '" data-module="' +
        item.module +
        '"' +
        (item.group ? ' data-group="' + item.group.join(" ") + '"' : "") +
        attrs +
        ">" +
        inner +
        "</button>"
      );
    }
    return (
      '<a class="nav-link' +
      (active ? " active" : "") +
      '" href="' +
      o.href +
      '"' +
      attrs +
      ">" +
      inner +
      "</a>"
    );
  }

  /* ctx: { app, page, module, asButton } */
  function html(ctx) {
    ctx = ctx || {};
    var app = ctx.app || "portal";
    var onKb = !!ctx.asButton;

    var top = globalItems
      .map(function (item) {
        var active = item.app ? app === item.app : app === "portal" && ctx.page === item.page;
        return row(item, { active: active, href: item.href, dataApp: item.app });
      })
      .join("");

    var groups = projectGroups
      .filter(function (g) {
        return !g.hidden;
      })
      .map(function (g) {
        return (
          '<div class="un-group"><div class="un-cap">' +
          g.title +
          "</div>" +
          g.items
            .map(function (item) {
              if (item.module === "kextract") {
                const project = new URLSearchParams(location.search).get("project") || "personal";
                return row(item, { href: "jinglun.html?view=project-extraction&project=" + encodeURIComponent(project) });
              }
              if (item.module) {
                var cm = ctx.module || (onKb ? "aigo" : "");
                var current = app === "ontology" && (item.group ? item.group.indexOf(cm) > -1 : cm === item.module);
                return row(item, {
                  active: current,
                  button: onKb,
                  href: KB_PAGE + "?module=" + item.module,
                  dataApp: "ontology",
                });
              }
              return row(item, { active: app === item.app, href: item.href, dataApp: item.app });
            })
            .join("") +
          "</div>"
        );
      })
      .join("");

    return (
      '<div class="un-pinned"><div class="un-brand"><span class="un-logo">K</span><strong>Mevo Ontology</strong></div>' +
      '<div class="un-group un-global">' +
      top +
      "</div>" +
      '<div class="un-divider"></div></div>' +
      groups
    );
  }

  /* 静态用户与通知（本体管理页使用；其余页面由 blueprint.js 挂入带菜单的版本） */
  function staticDock() {
    return (
      '<div class="un-dock un-dock-static"><a class="profile profile-trigger" href="portal-mine.html" title="陈宇"><span class="avatar">陈</span><span><b>陈宇</b><small>平台管理员</small></span></a>' +
      '<div class="approval-notification-wrap"><a class="top-btn" href="portal-mine.html" aria-label="审批通知">' +
      svg("bell") +
      '<span class="badge">3</span></a></div></div>'
    );
  }

  function bind(host) {
    if (!host || host.__unBound) return;
    host.__unBound = true;
    host.addEventListener("click", function (e) {
      if (e.target.closest("a.nav-link")) {
        try {
          sessionStorage.setItem(SCROLL_KEY, String(host.scrollTop));
        } catch (err) {}
      }
    });
    host.addEventListener(
      "scroll",
      function () {
        try {
          sessionStorage.setItem(SCROLL_KEY, String(host.scrollTop));
        } catch (e) {}
      },
      { passive: true },
    );
    function restore() {
      try {
        var saved = Number(sessionStorage.getItem(SCROLL_KEY));
        if (saved > 0) host.scrollTop = saved;
      } catch (e) {}
      var cur = host.querySelector(".nav-link.active");
      if (!cur) return;
      var hr = host.getBoundingClientRect(),
        cr = cur.getBoundingClientRect();
      if (hr.height && (cr.bottom > hr.bottom - 120 || cr.top < hr.top + 8)) {
        host.scrollTop += cr.top - hr.top - hr.height / 3;
      }
    }
    function dockToggle() {
      var dock = host.querySelector(".un-dock");
      var t = host.querySelector("#sidebarCollapseToggle, .ontology-sidebar-toggle");
      if (dock && t && t.parentNode !== dock) dock.appendChild(t);
    }
    dockToggle();
    new MutationObserver(dockToggle).observe(host, { childList: true });
    requestAnimationFrame(restore);
    window.addEventListener("load", restore);
  }

  /* 渲染到已有容器（本体管理页的 .ontology-side） */
  function renderInto(host, ctx) {
    if (!host) return;
    host.classList.add("unified-nav");
    host.innerHTML = html(ctx) + staticDock();
    bind(host);
  }

  global.KnoraUnifiedNav = {
    html: html,
    bind: bind,
    renderInto: renderInto,
    projectApps: ["ontology", "jinglun", "entity", "graph"],
  };
})(window);


(function(){
 'use strict';
 const stateKey='knora:notification-drawer:v1';
 const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 let states={},messages=[],active=null,filter='inbox',previousFocus=null,previousOverflow='';
 try{states=JSON.parse(localStorage.getItem(stateKey)||'{}')}catch{}
 function collect(){
  const list=[];
  document.querySelectorAll('#approvalNotificationPop .approval-notification-item').forEach((el,i)=>{
   list.push({id:'existing-'+(el.dataset.kfNotice||el.getAttribute('href')||i),title:el.querySelector('b')?.textContent||'系统通知',body:el.querySelector('small')?.textContent||el.textContent,time:el.querySelector('em')?.textContent||'',href:el.getAttribute('href')});
  });
  const prefix='knora:1012a:unstructured-tasks:v1:';
  for(let i=0;i<localStorage.length;i++){
   const key=localStorage.key(i);if(!key.startsWith(prefix))continue;
   try{
    const tasks=JSON.parse(localStorage.getItem(key)||'[]');
    for(const task of tasks)for(const n of task.updateNotifications||[]){
     const batch=task.batches?.[n.index],directory=n.source==='directory';
     list.unshift({id:key+':'+task.id+':'+n.index+':'+(n.completed?'completed':'started'),title:n.completed?'抽取完成，待校对':directory?'目录更新已触发抽取':'文档更新已触发抽取',time:n.time,body:'任务：'+task.name+'\n更新来源：'+(batch?.updateResource||(directory?'目录':'文档'))+'\n运行批次：第 '+(n.index+1)+' 批\n运行状态：'+(batch?.status||'待执行')+'\n请查看抽取结果并完成人工校对。',href:'jinglun.html?view=project-extraction&project='+encodeURIComponent(key.slice(prefix.length))+'&task='+encodeURIComponent(task.id)});
    }
   }catch{}
  }
  list.unshift(...(window.ActionRollback?.notifications()||[]));
  if(!list.length)list.push({id:'demo-resource-share',title:'资源分享已生效',time:'演示消息',body:'采购管理办法.pdf 已分享至采购项目，可在项目资源中查看。'});
  return list.filter((m,i)=>list.findIndex(x=>x.id===m.id)===i);
 }
 function save(){localStorage.setItem(stateKey,JSON.stringify(states));const count=messages.filter(m=>!states[m.id]?.read&&!states[m.id]?.deleted).length;document.querySelectorAll('.approval-notification-wrap .badge').forEach(b=>b.textContent=count)}
 function close(){document.getElementById('knora-notice-mask')?.remove();document.body.style.overflow=previousOverflow;previousFocus?.focus()}
 function render(){
  const mask=document.getElementById('knora-notice-mask');if(!mask)return;
  const current=messages.find(m=>m.id===active);
  const shown=messages.filter(m=>filter==='favorite'?states[m.id]?.favorite&&!states[m.id]?.deleted:!states[m.id]?.deleted);
  mask.innerHTML='<section class="knora-notice-drawer" role="dialog" aria-modal="true" aria-label="消息通知"><header><b>消息通知</b><span></span><button data-notice-all>全部已读</button><button data-notice-close aria-label="关闭消息通知">×</button></header>'+(current?'<div class="knora-notice-detail"><button data-notice-back>← 返回通知列表</button><h2>'+escape(current.title)+'</h2><small>系统 · '+escape(current.time)+'</small><p>'+escape(current.body)+'</p>'+(current.href?'<a href="'+escape(current.href)+'">查看相关内容 ↗</a>':'')+'</div>':'<nav><button data-notice-filter="inbox" aria-selected="'+(filter==='inbox')+'">收件箱（'+messages.filter(m=>!states[m.id]?.deleted).length+'）</button><button data-notice-filter="favorite" aria-selected="'+(filter==='favorite')+'">收藏</button></nav><div class="knora-notice-list">'+shown.map(m=>'<article><button class="knora-notice-item" data-notice-open="'+escape(m.id)+'"><small><i class="'+(!states[m.id]?.read?'unread':'')+'">系</i> 系统 <time>'+escape(m.time)+'</time></small><strong>'+escape(m.title)+'</strong><p>'+escape(m.body.split('\n')[0])+'</p></button><div class="knora-notice-actions"><button data-notice-star="'+escape(m.id)+'" aria-label="收藏通知">'+(states[m.id]?.favorite?'★':'☆')+'</button><button data-notice-delete="'+escape(m.id)+'" aria-label="删除通知">删除</button></div></article>').join('')+(shown.length?'':'<p class="knora-notice-empty">暂无消息</p>')+'</div>')+'</section>';
 }
 document.addEventListener('click',event=>{
  const trigger=event.target.closest('#approvalNotificationTrigger,.approval-notification-wrap > .top-btn');
  if(trigger){
   event.preventDefault();event.stopImmediatePropagation();
   if(document.getElementById('knora-notice-mask'))return;
   previousFocus=trigger;previousOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
   messages=collect();active=null;filter='inbox';
   const mask=document.createElement('div');mask.id='knora-notice-mask';document.body.append(mask);render();mask.querySelector('[data-notice-close]').focus();return;
  }
  const mask=document.getElementById('knora-notice-mask');if(!mask||!mask.contains(event.target))return;
  const b=event.target.closest('button');
  if(event.target===mask||b?.hasAttribute('data-notice-close')){close();return}
  if(!b)return;
  if(b.hasAttribute('data-notice-all'))messages.forEach(m=>states[m.id]={...states[m.id],read:true});
  if(b.dataset.noticeOpen){active=b.dataset.noticeOpen;states[active]={...states[active],read:true}}
  if(b.hasAttribute('data-notice-back'))active=null;
  if(b.dataset.noticeFilter)filter=b.dataset.noticeFilter;
  if(b.dataset.noticeStar){const id=b.dataset.noticeStar;states[id]={...states[id],favorite:!states[id]?.favorite}}
  if(b.dataset.noticeDelete){const id=b.dataset.noticeDelete;states[id]={...states[id],deleted:true}}
  save();render();
 },true);
 document.addEventListener('keydown',e=>{
  const mask=document.getElementById('knora-notice-mask');if(!mask)return;
  if(e.key==='Escape'){e.stopImmediatePropagation();close()}
  if(e.key==='Tab'){const els=[...mask.querySelectorAll('button,a[href]')],first=els[0],last=els.at(-1);if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}
 },true);
 const style=document.createElement('style');
 style.textContent='#knora-notice-mask{position:fixed;inset:0;z-index:2147483647;background:#17254270;backdrop-filter:blur(3px);display:flex;justify-content:flex-end}.knora-notice-drawer{width:min(530px,100vw);height:100%;background:#fff;color:#152c4e;display:flex;flex-direction:column;box-shadow:-8px 0 30px #13254120;font-size:14px}.knora-notice-drawer header{display:flex;align-items:center;gap:16px;padding:20px;border-bottom:1px solid #e4e8f1}.knora-notice-drawer header span{flex:1}.knora-notice-drawer button{border:0;background:transparent;color:#0967ff;cursor:pointer;font:inherit}.knora-notice-drawer nav{display:flex;gap:24px;padding:0 20px;border-bottom:1px solid #e4e8f1}.knora-notice-drawer nav button{padding:14px 0;color:#64758e;border-bottom:2px solid transparent}.knora-notice-drawer nav button[aria-selected=true]{color:#0967ff;border-bottom-color:#0967ff}.knora-notice-list{overflow:auto;flex:1;padding:0 20px}.knora-notice-list article{padding:16px 12px;border-bottom:1px solid #eef1f6}.knora-notice-list article:hover{background:#f6f8fc}.knora-notice-drawer .knora-notice-item{display:block;width:100%;text-align:left;color:inherit;padding:0}.knora-notice-item small{display:flex;align-items:center;color:#8a98ae;font-size:12px;gap:6px}.knora-notice-item time{margin-left:auto}.knora-notice-item i{position:relative;padding:5px;background:#e7f1ff;border-radius:6px;color:#0967ff;font-style:normal}.knora-notice-item i.unread:after{content:"";position:absolute;right:-2px;top:-2px;width:7px;height:7px;background:#ed354d;border-radius:50%}.knora-notice-item strong{display:block;margin:12px 0}.knora-notice-item p{color:#8a98ae;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin:0}.knora-notice-actions{display:flex;justify-content:flex-end;gap:12px;margin-top:8px}.knora-notice-detail{padding:24px;overflow:auto}.knora-notice-detail h2{font-size:20px;margin-top:24px}.knora-notice-detail small{color:#8a98ae}.knora-notice-detail p{white-space:pre-wrap;line-height:1.9;margin:24px 0}.knora-notice-empty{text-align:center;padding:50px;color:#8999ae}';
 document.head.append(style);
})();

(function(){
 const q=new URLSearchParams(location.search),name=q.get('qualityObject');if(!name)return;
 const banner=document.createElement('section');
 banner.style.cssText='position:fixed;bottom:24px;right:24px;z-index:10000;background:white;border:1px solid #b8cff2;border-radius:10px;padding:20px;max-width:440px;box-shadow:0 8px 30px #18345822';
 const title=document.createElement('b');title.textContent='质量问题定位 · '+name;
 const position=document.createElement('p');position.textContent='配置位置：'+(q.get('qualityPosition')||'基本信息');
 const advice=document.createElement('p');advice.textContent=q.get('qualityAdvice')||'';
 const close=document.createElement('button');close.textContent='关闭';close.onclick=()=>banner.remove();
 banner.append(title,position,advice,close);
 const mount=()=>document.body.append(banner);
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
