(function () {
  'use strict';
  if (document.getElementById('keyScopeDialog')) return;
  var stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('key-scope-management.css', document.currentScript.src).href;
  document.head.appendChild(stylesheet);

  function installEntries() {
  var dock = document.querySelector('.un-dock-static');
  if (dock && !dock.querySelector('.key-scope-profile-menu')) {
    var profile = dock.querySelector('.profile');
    if (profile) {
      var menu = document.createElement('section');
      menu.className = 'key-scope-profile-menu';
      menu.hidden = true;
      menu.innerHTML = '<b>通用配置</b><a href="portal-mine.html">个人资料</a>';
      dock.appendChild(menu);
      profile.setAttribute('aria-expanded', 'false');
      profile.addEventListener('click', function (event) {
        event.preventDefault();
        event.stopPropagation();
        menu.hidden = !menu.hidden;
        profile.setAttribute('aria-expanded', String(!menu.hidden));
      });
      document.addEventListener('click', function (event) {
        if (!dock.contains(event.target)) { menu.hidden = true; profile.setAttribute('aria-expanded', 'false'); }
      });
    }
  }
  document.querySelectorAll('.profile-common-block, .workbench-account-section, .key-scope-profile-menu').forEach(function (menu) {
    if (menu.querySelector('[data-key-scope-open]')) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.dataset.keyScopeOpen = '';
    button.innerHTML = '<i class="profile-menu-icon">钥</i><span><b>设置密钥</b><small>用户级与企业级密钥管理</small></span><em>›</em>';
    menu.appendChild(button);
    button.addEventListener('click', function (event) {
      event.stopPropagation();
      document.querySelectorAll('#profileMenu, .workbench-tenant-profile').forEach(function (item) { item.classList.remove('open'); });
      document.querySelectorAll('.key-scope-profile-menu').forEach(function (item) { item.hidden = true; });
      document.querySelectorAll('.un-dock-static .profile').forEach(function (item) { item.setAttribute('aria-expanded', 'false'); });
      var profile = document.getElementById('profileTrigger');
      if (profile) profile.setAttribute('aria-expanded', 'false');
      render('user');
      dialog.showModal();
    });
  });
  }

  var dialog = document.createElement('dialog');
  dialog.id = 'keyScopeDialog';
  dialog.className = 'key-scope-dialog';
  dialog.setAttribute('aria-labelledby', 'keyScopeTitle');
  document.body.appendChild(dialog);
  function render(scope) {
    var enterprise = scope === 'enterprise';
    var name = enterprise ? '企业级密钥' : '用户级密钥';
    var description = enterprise ? '用于构建企业级应用，按传入的用户名校验该用户权限。' : '用于接入 MCP 等外部服务，按当前用户的权限进行鉴权。';
    var keyName = enterprise ? '企业应用接入' : '个人 MCP 服务';
    dialog.innerHTML = '<header><h2 id="keyScopeTitle">密钥管理</h2><button type="button" data-key-close aria-label="关闭密钥管理">×</button></header>' +
      '<div class="key-scope-tabs" role="tablist" aria-label="密钥类型">' +
      '<button type="button" role="tab" id="keyUserTab" aria-controls="keyScopePanel" aria-selected="' + !enterprise + '" data-key-tab="user">用户级密钥</button>' +
      '<button type="button" role="tab" id="keyEnterpriseTab" aria-controls="keyScopePanel" aria-selected="' + enterprise + '" data-key-tab="enterprise">企业级密钥</button></div>' +
      '<section id="keyScopePanel" role="tabpanel" aria-labelledby="' + (enterprise ? 'keyEnterpriseTab' : 'keyUserTab') + '">' +
      '<div class="key-scope-note"><span aria-hidden="true">ⓘ</span><p>' + description + '</p></div>' +
      '<div class="key-scope-toolbar"><div><h3>' + name + '</h3><p>仅展示本人创建的' + name + '</p></div><button type="button" class="key-scope-primary" data-key-static>＋ 创建密钥</button></div>' +
      '<div class="key-scope-filters"><label>授权类型：<select aria-label="授权类型"><option>全部</option></select></label><label>密钥描述：<input aria-label="密钥描述" readonly></label><button type="button" data-key-static>重置</button></div>' +
      '<div class="key-scope-table"><table><thead><tr><th>APP ID</th><th>密钥描述</th><th>Tokens</th><th>创建日期</th><th>到期日期</th><th>授权数量</th><th>操作</th></tr></thead><tbody>' +
      '<tr><td>demo-' + (enterprise ? 'enterprise' : 'user') + '-001</td><td>' + keyName + '</td><td><code>token-••••••••demo</code></td><td>2026-12-11</td><td>—</td><td>全部</td><td><button type="button" data-key-static>编辑</button><button type="button" data-key-static>复制密钥</button><button type="button" class="key-scope-danger" data-key-static>删除</button></td></tr>' +
      '</tbody></table></div><div class="key-scope-count">共 1 条</div></section>';
  }
  dialog.addEventListener('click', function (event) {
    event.stopPropagation();
    var tab = event.target.closest('[data-key-tab]');
    if (tab) {
      var scope = tab.dataset.keyTab;
      render(scope);
      dialog.querySelector('[data-key-tab="' + scope + '"]').focus();
    }
    if (event.target.closest('[data-key-close]')) dialog.close();
    // Key creation, copying and deletion are intentionally static prototype controls.
  });
  dialog.addEventListener('close', function () {
    var profile = document.getElementById('profileTrigger') || document.querySelector('.un-dock-static .profile, .workbench-tenant-profile');
    if (profile) profile.focus();
  });
  installEntries();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', installEntries);
})();
