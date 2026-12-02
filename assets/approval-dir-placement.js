/* 审批详情 · 存放目录（资源发布至部门）
 * 需求 C：向部门放资源时，审批人可调整文件落位的目录。
 * 纯静态原型，无后端依赖；目录树与同名文件均为演示数据。
 */
(function () {
  'use strict';

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  var MAX_DEPTH = 5;

  var DEPARTMENTS = {
    '效率工程': {
      name: '效率工程',
      children: [
        { name: '标准作业', children: [] },
        { name: '技术文档', children: [{ name: '2026', children: [] }] },
        { name: '培训材料', children: [] },
        { name: '机密资料', writable: false, reason: '无写入权限', children: [] }
      ]
    }
  };

  /* 已存在文件：键为「部门/子目录...」，根目录即部门名 */
  var EXISTING_FILES = {
    '效率工程/技术文档': ['本体 MCP 接入说明.md', '技术文档编写规范.md'],
    '效率工程/标准作业': ['标准作业模板.docx']
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function ensure(item) {
    if (item.__dirState) return item.__dirState;
    var department = (item.directory && item.directory.department) || item.target || '效率工程';
    var base = DEPARTMENTS[department] || DEPARTMENTS['效率工程'];
    item.__dirState = {
      department: department,
      path: ((item.directory && item.directory.path) || []).slice(),
      requested: ((item.requestedDirectory && item.requestedDirectory.path) || []).slice(),
      tree: clone(base),
      files: clone(EXISTING_FILES)
    };
    return item.__dirState;
  }

  function resolve(state, path) {
    var node = state.tree;
    for (var i = 0; i < path.length; i++) {
      var next = null;
      (node.children || []).forEach(function (child) {
        if (child.name === path[i]) next = child;
      });
      if (!next) return null;
      node = next;
    }
    return node;
  }

  function pathText(dir) {
    if (!dir) return '';
    var parts = (dir.path || []).slice();
    return (dir.department || '') + ' / ' + (parts.length ? parts.join(' / ') : '根目录');
  }

  function selectedResources(item) {
    var scope = item.reviewScope;
    if (!scope || !scope.selected) return item.resources.slice();
    return item.resources.filter(function (resource) {
      return scope.selected.has(resource.id);
    });
  }

  function uniqueName(name, existing) {
    if (existing.indexOf(name) < 0) return name;
    var dot = name.lastIndexOf('.');
    var base = dot > 0 ? name.slice(0, dot) : name;
    var ext = dot > 0 ? name.slice(dot) : '';
    var n = 1;
    while (existing.indexOf(base + '(' + n + ')' + ext) >= 0) n++;
    return base + '(' + n + ')' + ext;
  }

  function conflicts(item, state) {
    var key = [state.department].concat(state.path).join('/');
    var existing = (state.files[key] || []).slice();
    var rows = [];
    selectedResources(item).forEach(function (resource) {
      var finalName = uniqueName(resource.name, existing);
      existing.push(finalName);
      if (finalName !== resource.name) {
        rows.push({
          name: resource.name,
          finalName: finalName,
          kind: resource.type === '文件夹' ? '文件夹' : '文档'
        });
      }
    });
    return rows;
  }

  function readOnlyReason(item) {
    var mode = item.dirDemoMode;
    if (mode === 'specified' || mode === 'concurrent') return mode;
    if (mode === 'editable') return '';
    if (item.approverIdentity === 'specified') return 'specified';
    var chain = item.chain || [];
    for (var i = 0; i < chain.length; i++) {
      if (chain[i].mode === '同时审批' && (chain[i].status === '待我审批' || chain[i].status === '审批中')) {
        return 'concurrent';
      }
    }
    return '';
  }

  function checksHtml(item, state) {
    var node = resolve(state, state.path);
    var writable = node ? node.writable !== false : false;
    var html = '<span class="ok">✓ 目录存在</span>';
    html += writable
      ? '<span class="ok">✓ 你有写入权限</span>'
      : '<span class="warn">⚠ 当前目录无写入权限</span>';
    var rows = conflicts(item, state);
    if (rows.length) {
      html += '<span class="warn">⚠ 该目录下已有同名' + esc(rows[0].kind) + ' ' + rows.length +
        ' 份，通过后将重命名为 ' + esc(rows.map(function (row) { return row.finalName; }).join('、')) + '</span>';
    }
    return html;
  }

  function historyHtml(item) {
    var list = item.directoryHistory || [];
    if (!list.length) return '';
    var last = list[list.length - 1];
    var rows = list.map(function (entry) {
      return '<li><b>' + esc(entry.by) + '</b><span>' + esc(entry.at) + '</span><em>' +
        esc(pathText(entry.from)) + ' → ' + esc(pathText(entry.to)) + '</em></li>';
    }).join('');
    return '<details class="approval-dir-history"><summary><span>⌄</span>' +
      esc(last.role || '上级审批人') + '「' + esc(last.by) + '」已调整为 ' + esc(pathText(last.to)) +
      '</summary><ol>' + rows + '</ol></details>';
  }

  function section(item) {
    var state = ensure(item);
    var reason = readOnlyReason(item);
    var changed = state.path.join('/') !== state.requested.join('/');
    var button = reason
      ? '<button type="button" class="approval-dir-edit" disabled>🔒 修改目录</button>'
      : '<button type="button" class="approval-dir-edit" data-approval-dir-open="' + esc(item.id) + '">修改目录</button>';
    var readonly = reason
      ? '<p class="approval-dir-readonly">🔒 存放目录不可修改 — ' + (reason === 'specified'
        ? '你以「指定成员」身份审批，无目标部门写入权限'
        : '本节点多人同时审批，无法并行调整目录') + '</p>'
      : '';
    return '<section class="approval-dir-card" data-approval-dir="' + esc(item.id) + '">' +
      '<div class="approval-dir-card-head"><div><h3>存放目录</h3><p>审批通过后，申请资料将按此目录落位</p></div>' + button + '</div>' +
      '<div class="approval-dir-path"><i>📁</i><b>' + esc(pathText(state)) + '</b>' +
      (changed ? '<em>已调整</em>' : '') + '</div>' +
      '<div class="approval-dir-checks">' + checksHtml(item, state) + '</div>' +
      readonly + historyHtml(item) +
      '</section>';
  }

  var currentDrawer = null;

  function drawerKey(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeDrawer();
    }
  }

  function closeDrawer() {
    if (!currentDrawer) return;
    var ui = currentDrawer;
    currentDrawer = null;
    document.removeEventListener('keydown', drawerKey);
    ui.mask.classList.remove('show');
    setTimeout(function () { ui.mask.remove(); }, 180);
  }

  function openDrawer(item, onChange) {
    closeDrawer();
    var state = ensure(item);
    var ui = {
      item: item,
      state: state,
      onChange: onChange,
      draft: { department: state.department, path: state.path.slice() },
      query: '',
      expanded: {},
      newFor: null,
      newForPath: [],
      formValue: '',
      formError: ''
    };
    ui.expanded[''] = true;
    state.path.forEach(function (_, index) {
      ui.expanded[state.path.slice(0, index + 1).join('/')] = true;
    });

    var mask = document.createElement('div');
    mask.className = 'approval-dir-drawer-mask';
    mask.innerHTML = '<aside class="approval-dir-drawer" role="dialog" aria-modal="true" aria-label="选择存放目录">' +
      '<header><div><span>资源发布至部门</span><h2>选择存放目录</h2></div>' +
      '<button type="button" class="approval-dir-close" data-dir-close aria-label="关闭">×</button></header>' +
      '<div class="approval-dir-target"><span>目标部门</span><b>' + esc(state.department) + '</b><em>不可切换</em></div>' +
      '<label class="approval-dir-search"><span>⌕</span><input type="search" placeholder="搜索目录" data-dir-search autocomplete="off"></label>' +
      '<div class="approval-dir-tree" data-dir-tree></div>' +
      '<footer><span>已选：<b data-dir-selected></b></span><div>' +
      '<button type="button" data-dir-cancel>取消</button>' +
      '<button type="button" class="primary" data-dir-confirm>确认</button></div></footer>' +
      '</aside>';
    document.body.appendChild(mask);
    ui.mask = mask;
    currentDrawer = ui;

    renderDrawer(ui);
    requestAnimationFrame(function () { mask.classList.add('show'); });

    mask.addEventListener('click', function (event) { handleDrawerClick(ui, event); });
    mask.addEventListener('keydown', function (event) {
      if (event.key === 'Enter' && event.target.closest('.approval-dir-new-form')) {
        event.preventDefault();
        createChild(ui);
      }
    });
    var input = mask.querySelector('[data-dir-search]');
    input.addEventListener('input', function () {
      ui.query = this.value;
      renderTree(ui);
    });
    document.addEventListener('keydown', drawerKey);
  }

  function handleDrawerClick(ui, event) {
    var target = event.target;
    if (target === ui.mask || target.closest('[data-dir-close]') || target.closest('[data-dir-cancel]')) {
      closeDrawer();
      return;
    }
    if (target.closest('[data-dir-confirm]')) {
      applyDraft(ui);
      return;
    }
    var toggle = target.closest('[data-dir-toggle]');
    if (toggle) {
      var key = toggle.getAttribute('data-dir-toggle');
      ui.expanded[key] = !ui.expanded[key];
      renderTree(ui);
      return;
    }
    var label = target.closest('[data-dir-select]');
    if (label) {
      ui.draft.path = JSON.parse(label.getAttribute('data-dir-select'));
      ui.newFor = null;
      ui.newForPath = [];
      ui.formError = '';
      ui.formValue = '';
      renderTree(ui);
      return;
    }
    var newButton = target.closest('[data-dir-new]');
    if (newButton) {
      ui.newFor = newButton.getAttribute('data-dir-new');
      ui.newForPath = ui.newFor ? ui.newFor.split('/') : [];
      ui.formValue = '';
      ui.formError = '';
      renderTree(ui);
      var field = ui.mask.querySelector('.approval-dir-new-form input');
      if (field) field.focus();
      return;
    }
    if (target.closest('[data-dir-new-cancel]')) {
      ui.newFor = null;
      ui.newForPath = [];
      ui.formValue = '';
      ui.formError = '';
      renderTree(ui);
      return;
    }
    if (target.closest('[data-dir-new-create]')) {
      createChild(ui);
    }
  }

  function createChild(ui) {
    var field = ui.mask.querySelector('.approval-dir-new-form input');
    var name = field ? field.value.trim() : ui.formValue;
    ui.formValue = name;
    if (!name) {
      ui.formError = '请输入目录名称';
      renderTree(ui);
      return;
    }
    if (name.indexOf('/') >= 0) {
      ui.formError = '目录名称不能包含 /';
      renderTree(ui);
      return;
    }
    var parentPath = (ui.newForPath || []).slice();
    var parent = resolve(ui.state, parentPath);
    if (!parent) return;
    parent.children = parent.children || [];
    if (parent.children.some(function (child) { return child.name === name; })) {
      ui.formError = '同级目录下已存在同名目录';
      renderTree(ui);
      return;
    }
    parent.children.push({ name: name, children: [] });
    var childPath = parentPath.concat(name);
    var key = [ui.state.department].concat(childPath).join('/');
    if (!ui.state.files[key]) ui.state.files[key] = [];
    ui.expanded[parentPath.join('/')] = true;
    ui.draft.path = childPath;
    ui.newFor = null;
    ui.newForPath = [];
    ui.formValue = '';
    ui.formError = '';
    renderTree(ui);
  }

  function applyDraft(ui) {
    var node = resolve(ui.state, ui.draft.path);
    if (!node || node.writable === false) return;
    var changed = ui.state.path.join('/') !== ui.draft.path.join('/');
    ui.state.path = ui.draft.path.slice();
    ui.item.directory = { department: ui.state.department, path: ui.state.path.slice() };
    closeDrawer();
    if (changed && ui.onChange) ui.onChange();
  }

  function renderDrawer(ui) {
    renderTree(ui);
  }

  function renderTree(ui) {
    var host = ui.mask.querySelector('[data-dir-tree]');
    var query = ui.query.trim();
    host.innerHTML = treeHtml(ui, query) || '<p class="approval-dir-empty">没有匹配的目录</p>';
    var selected = ui.mask.querySelector('[data-dir-selected]');
    if (selected) selected.textContent = pathText(ui.draft);
  }

  function treeHtml(ui, query) {
    return nodeHtml(ui, ui.state.tree, [], 1, query);
  }

  function nodeHtml(ui, node, path, level, query) {
    var key = path.join('/');
    var children = node.children || [];
    var selfMatch = !query || node.name.indexOf(query) >= 0;
    var childHtml = '';
    var childMatch = false;
    children.forEach(function (child) {
      var html = nodeHtml(ui, child, path.concat(child.name), level + 1, query);
      if (html) {
        childMatch = true;
        childHtml += html;
      }
    });
    if (query && !selfMatch && !childMatch) return '';

    var expanded = query ? true : !!ui.expanded[key];
    var selected = ui.draft.path.join('/') === key;
    var locked = node.writable === false;
    var isRoot = path.length === 0;
    var rowClass = 'approval-dir-node-row' + (selected ? ' selected' : '') + (locked ? ' locked' : '');
    var indent = (level - 1) * 15;
    var toggle = children.length
      ? '<button type="button" class="approval-dir-toggle" data-dir-toggle="' + esc(key) + '" aria-label="' + (expanded ? '收起' : '展开') + '">' + (expanded ? '▾' : '▸') + '</button>'
      : '<span class="approval-dir-toggle-placeholder"></span>';
    var label = locked
      ? '<span class="approval-dir-label is-locked"><span>🔒 ' + esc(node.name) + '</span><small>' + esc(node.reason || '无写入权限') + '</small></span>'
      : '<button type="button" class="approval-dir-label" data-dir-select="' + esc(JSON.stringify(path)) + '"><span>📁 ' + esc(node.name) + '</span>' + (isRoot ? '<small>根目录</small>' : '') + '</button>';
    var newButton = '';
    if (!query) {
      if (locked) {
        newButton = '';
      } else if (level >= MAX_DEPTH) {
        newButton = '<em class="approval-dir-limit">已达 5 级上限</em>';
      } else {
        newButton = '<button type="button" class="approval-dir-new" data-dir-new="' + esc(key) + '">＋ 新建子目录</button>';
      }
    }
    var form = ui.newFor === key
      ? '<div class="approval-dir-new-form"><input type="text" value="' + esc(ui.formValue) + '" placeholder="输入目录名称" autocomplete="off">' +
        '<button type="button" data-dir-new-create>确定</button><button type="button" data-dir-new-cancel>取消</button>' +
        (ui.formError ? '<em>' + esc(ui.formError) + '</em>' : '') + '</div>'
      : '';
    var open = expanded || ui.newFor === key;
    return '<div class="approval-dir-node" data-key="' + esc(key) + '">' +
      '<div class="' + rowClass + '" style="padding-left:' + (6 + indent) + 'px">' + toggle + label + newButton + '</div>' +
      form +
      (open ? '<div class="approval-dir-children">' + childHtml + '</div>' : '') +
      '</div>';
  }

  function confirmApprove(item, onConfirm) {
    var state = ensure(item);
    var resources = selectedResources(item);
    var folders = resources.length > 0 && resources.every(function (resource) { return resource.type === '文件夹'; });
    var mask = document.createElement('div');
    mask.className = 'approval-dir-confirm-mask';
    mask.innerHTML = '<section class="approval-dir-confirm" role="dialog" aria-modal="true">' +
      '<header><h2>确认通过</h2></header>' +
      '<main>将通过 ' + resources.length + ' ' + (folders ? '个文件夹' : '份文档') + '，存放到：' +
      '<b>' + esc(pathText(state)) + '</b>' +
      '<p>（申请人原选择：' + esc(pathText({ department: state.department, path: state.requested })) + '）</p></main>' +
      '<footer><button type="button" data-dir-confirm-cancel>取消</button>' +
      '<button type="button" class="primary" data-dir-confirm-ok>确认通过</button></footer>' +
      '</section>';
    document.body.appendChild(mask);
    function close() { mask.remove(); }
    mask.querySelector('[data-dir-confirm-cancel]').onclick = close;
    mask.querySelector('[data-dir-confirm-ok]').onclick = function () {
      close();
      if (onConfirm) onConfirm();
    };
    mask.onclick = function (event) { if (event.target === mask) close(); };
  }

  window.KnoraApprovalDir = {
    section: section,
    openDrawer: openDrawer,
    confirmApprove: confirmApprove,
    pathText: pathText,
    mode: function (item) { return readOnlyReason(item) || 'editable'; },
    isChanged: function (item) {
      var state = ensure(item);
      return state.path.join('/') !== state.requested.join('/') ||
        state.department !== ((item.requestedDirectory && item.requestedDirectory.department) || state.department);
    }
  };
})();