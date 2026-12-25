/* ==================== 属性权限模板（本体对象授权 · 原型模块） ====================
 * 挂在「实体 / 关系 / 事件」授权弹窗里出现「授权范围」的两处，位于「授权范围」卡片头部右侧：
 *   1）指定用户 → 新增授权：portal-resources-multitype.js 的 openOntologyAuthorization
 *   2）查看已授权信息 → 编辑：resource-authorization-overview.js 的 renderOntology().edit()
 * 两处都通过 KnoraAttrTemplates.mount({ item, host, scope, getFields, setFields, getRange, setRange }) 接入，
 * 本模块只读写「当前勾选的属性」，不直接改授权记录。
 * 规则：
 * - 模板只保存属性名列表，按本体对象 id 存 localStorage：同一对象跨空间共享，换对象不混用。
 * - 卡片头右侧只有两个按钮：
 *   「选用模板」打开左右分栏的模板弹窗：左栏是当前对象的模板名称列表（点名称切换，可新建、重命名、删除），
 *   右栏是当前对象的全部属性复选框，随左侧选中的模板回显勾选；改了勾选点「保存修改」才写进模板。
 *   点「应用此模板」= 主弹窗切到「指定属性」并勾选该模板的属性。未套用时按钮显示「选用模板」，套用后显示「模板：名称」；
 *   之后手动增减属性或切回「全部属性」，按钮回到「选用模板」，模板本身不变。
 *   「存为模板」把当前勾选存为新模板：名称必填、同对象下不重名、最多 50 字；主键始终强制包含。
 * - 弹窗里保存、新建、重命名、删除只改模板本身，主弹窗的勾选不动。
 * - 快照解耦：确认授权 / 保存时写进授权记录的是当时的具体属性列表，之后改模板、删模板都不影响已授权用户。
 * 只作用于 portal-resources.html；行为 / 流程 / 智能体没有属性范围，不挂载。
 */
(function () {
  'use strict';
  if (document.body.dataset.app !== 'portal' || document.body.dataset.page !== 'resources') return;

  var STORE = 'knora:ontology-attr-templates:v1';
  var NAME_MAX = 50;
  var SPECIFIC = '指定属性';
  var PICKER = '选用模板';
  var CARET = '<svg class="oat-tpl-caret" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 6l4 4 4-4"/></svg>';
  var BLANK_ICON = '<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="6" y="8" width="36" height="32" rx="5"/><path d="M20 8v32M26 18h10M26 26h7"/></svg>';
  var PLUS_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9"/></svg>';
  var CHECK_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';
  var X_ICON = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>';

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  /* 与页面其它模块共用同一个 #toast；z-index 由 ontology-attr-templates.css 在弹窗打开期间抬高 */
  function toast(message) {
    var node = document.getElementById('toast');
    if (!node) return;
    node.textContent = message;
    node.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(function () { node.classList.remove('show'); }, 2200);
  }

  /* ---------- 模板存取 ---------- */
  function readAll() {
    try {
      var value = JSON.parse(localStorage.getItem(STORE));
      return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
    } catch (e) {
      return {};
    }
  }
  function writeAll(store) {
    try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* 隐私模式等场景下静默 */ }
  }
  function valid(t) {
    return !!(t && typeof t.id === 'string' && typeof t.name === 'string' && Array.isArray(t.fields));
  }
  function primaryKeyNames(item) {
    return (item.attributes || []).filter(function (a) { return a[3] === '是'; }).map(function (a) { return a[0]; });
  }
  /* 按对象属性顺序整理：只保留当前仍存在的属性，并始终并上主键 */
  function normalize(item, fields) {
    var wanted = {};
    primaryKeyNames(item).forEach(function (name) { wanted[name] = 1; });
    (fields || []).forEach(function (name) { wanted[name] = 1; });
    return (item.attributes || []).map(function (a) { return a[0]; }).filter(function (name) { return wanted[name]; });
  }
  function sameFields(a, b) {
    if (a.length !== b.length) return false;
    return a.every(function (name) { return b.indexOf(name) > -1; });
  }
  /* 首次使用时预置 2 个示例模板：主键 + 第 1 个业务属性；主键 + 其余业务属性。之后以使用者保存的为准，删光也不再补。 */
  function presets(item) {
    var keys = primaryKeyNames(item), others = (item.attributes || []).map(function (a) { return a[0]; }).filter(function (name) { return keys.indexOf(name) < 0; });
    var basic = { id: 'tpl-preset-basic-' + item.id, name: '基础信息', fields: keys.concat(others.slice(0, 1)) };
    var analysis = { id: 'tpl-preset-analysis-' + item.id, name: others.length > 1 ? '业务分析' : '仅主键', fields: keys.concat(others.slice(1)) };
    return sameFields(basic.fields, analysis.fields) ? [basic] : [basic, analysis];
  }
  function list(item) {
    var store = readAll(), saved = store[item.id];
    if (saved === undefined) { saved = store[item.id] = presets(item); writeAll(store); }
    return Array.isArray(saved) ? saved.filter(valid) : [];
  }
  /* 改动都走这里：先保证该对象已预置，再整体写回 */
  function commit(item, change) {
    var store = readAll();
    if (!Array.isArray(store[item.id])) store[item.id] = presets(item);
    change(store[item.id]);
    writeAll(store);
  }
  function add(item, name, fields) {
    var template = { id: 'tpl-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name, fields: fields.slice() };
    commit(item, function (templates) { templates.push(template); });
    return template;
  }
  function change(item, id, update) {
    commit(item, function (templates) { templates.forEach(function (t) { if (t.id === id) update(t); }); });
  }
  function remove(item, id) {
    commit(item, function (templates) {
      for (var i = templates.length - 1; i >= 0; i--) if (templates[i].id === id) templates.splice(i, 1);
    });
  }
  /* 名称校验：必填、最多 50 字、同对象下不重名（exceptId 用于重命名时排除自己） */
  function nameError(item, name, exceptId) {
    var value = String(name || '').trim();
    if (!value) return '请输入模板名称';
    if (value.length > NAME_MAX) return '模板名称最多 ' + NAME_MAX + ' 个字';
    if (list(item).some(function (t) { return t.id !== exceptId && t.name === value; })) return '当前对象下已有同名模板，请换个名称';
    return '';
  }
  function chips(item, fields) {
    var keys = primaryKeyNames(item);
    return (fields || []).map(function (name) {
      var key = keys.indexOf(name) > -1;
      return '<span class="oat-chip' + (key ? ' oat-chip-key' : '') + '">' + esc(name) + (key ? ' · 主键' : '') + '</span>';
    }).join('');
  }

  /* ---------- 轻量弹窗（存为模板 / 新建模板 / 选用模板分栏 / 删除与未保存确认），支持叠放：Esc 与遮罩点击只关最上一层 ---------- */
  var stack = [];
  function onKeydown(e) {
    if (e.key !== 'Escape' || e.isComposing || !stack.length) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    stack[stack.length - 1].close();
  }
  function modal(options) {
    var mask = document.createElement('div'), back = document.activeElement;
    mask.className = 'oat-modal-mask';
    mask.innerHTML = '<section class="oat-modal' + (options.split ? ' oat-modal-split' : '') + '" role="dialog" aria-modal="true" aria-label="' + esc(options.title) + '">' +
      '<header><h3>' + esc(options.title) + '</h3><button type="button" class="oat-modal-close" data-oat-modal-close aria-label="关闭">×</button></header>' +
      '<main>' + options.body + '</main><footer></footer></section>';
    /* guard：关闭前先问一句，返回 false 就不关（用于「有未保存的勾选」）；onClose：关掉之后收尾 */
    var view = { mask: mask, main: mask.querySelector('main'), footer: mask.querySelector('footer'), close: close, guard: null, onClose: null };
    function close() {
      if (view.guard && !view.guard()) return;
      var index = stack.indexOf(view);
      if (index < 0) return;
      stack.splice(index, 1);
      mask.remove();
      if (!stack.length) document.removeEventListener('keydown', onKeydown, true);
      if (back && back.focus) back.focus();
      if (view.onClose) view.onClose();
    }
    mask.addEventListener('click', function (e) { if (e.target === mask || e.target.closest('[data-oat-modal-close]')) close(); });
    stack.push(view);
    document.addEventListener('keydown', onKeydown, true);
    document.body.appendChild(mask);
    return view;
  }

  function openNameDialog(item, title, intro, fields, initial, onOk) {
    var view = modal({
      title: title,
      body: '<p class="oat-modal-intro">' + esc(intro) + '</p>' + (fields ? '<div class="oat-chips">' + chips(item, fields) + '</div>' : '') +
        '<label class="oat-modal-field"><b>模板名称</b><span class="oat-modal-input"><input value="' + esc(initial) + '" maxlength="' + NAME_MAX + '" placeholder="请输入模板名称" autocomplete="off" aria-label="模板名称">' +
        '<em data-oat-count></em></span><small class="oat-modal-error" role="alert"></small></label>'
    });
    view.footer.innerHTML = '<button type="button" data-oat-modal-close>取消</button><button type="button" class="primary" data-oat-ok>保存</button>';
    var input = view.main.querySelector('input'), count = view.main.querySelector('[data-oat-count]'), error = view.main.querySelector('.oat-modal-error');
    function paint() { var text = input.value.length + '/' + NAME_MAX; if (count.textContent !== text) count.textContent = text; }
    function submit() {
      var message = nameError(item, input.value, '');
      if (message) { error.textContent = message; input.focus(); return; }
      var name = input.value.trim();
      view.close();
      onOk(name);
    }
    input.addEventListener('input', function () { paint(); if (error.textContent) error.textContent = ''; });
    input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); submit(); } });
    view.footer.querySelector('[data-oat-ok]').addEventListener('click', submit);
    input.focus();
    input.select();
    paint();
  }

  function openConfirm(title, message, okText, onOk) {
    var view = modal({ title: title, body: '<p class="oat-modal-message">' + esc(message) + '</p>' });
    view.footer.innerHTML = '<button type="button" data-oat-modal-close>取消</button><button type="button" class="danger" data-oat-ok>' + esc(okText) + '</button>';
    view.footer.querySelector('[data-oat-ok]').addEventListener('click', function () { view.close(); onOk(); });
  }
  /* 三选一确认：取消 / 不保存 / 保存后继续（分栏弹窗带着未保存的勾选离开时用） */
  function openChoice(title, message, onPick) {
    var view = modal({ title: title, body: '<p class="oat-modal-message">' + esc(message) + '</p>' });
    view.footer.innerHTML = '<button type="button" data-oat-choice="cancel">取消</button>' +
      '<button type="button" data-oat-choice="discard">不保存</button>' +
      '<button type="button" class="primary" data-oat-choice="save">保存修改</button>';
    view.footer.addEventListener('click', function (e) {
      var button = e.target.closest('[data-oat-choice]');
      if (!button) return;
      view.close();
      onPick(button.dataset.oatChoice);
    });
    view.footer.querySelector('[data-oat-choice="save"]').focus();
  }

  /* ---------- 选用模板：左右分栏子弹窗 ----------
   * 左栏 = 当前对象的模板名称列表（点名称切换；可新建、重命名、删除），右栏 = 该模板在当前对象全部属性上的勾选。
   * 勾选先留在界面上，点「保存修改」才写进模板库；带着未保存的勾选去切换模板、应用或关闭时，先问保存还是放弃。
   * 只有点「应用此模板」才回调 onApply；保存、新建、重命名、删除只改模板本身并回调 onChange，主弹窗的勾选不动。 */
  function openPickerDialog(item, appliedId, onApply, onChange) {
    var api = window.KnoraOntologyAuthV4;
    if (!api) return;
    var activeId = '', renamingId = '', saved = [], closing = false, refreshList = null;
    var view = modal({
      title: PICKER,
      split: true,
      body: '<p class="oat-split-intro">「' + esc(item.name) + '」的属性权限模板只用于当前对象。修改或删除模板不会改动已授权用户的字段。</p>' +
        '<div class="oat-split" data-oat-split>' +
          '<aside class="oat-split-side">' +
            '<div class="oat-split-side-head"><span>模板<b data-oat-tpl-total>0</b></span>' +
              '<button type="button" class="oat-split-new" data-oat-new aria-label="新建模板">' + PLUS_ICON + '新建模板</button></div>' +
            '<div class="oat-split-items" data-oat-tpl-items></div>' +
          '</aside>' +
          '<section class="oat-split-main" data-oat-tpl-pane></section>' +
        '</div>' +
        '<div class="oat-split-blank" data-oat-tpl-blank hidden>' + BLANK_ICON +
          '<b>当前对象还没有模板</b><span>新建一个模板，再在右侧勾选它包含的属性；也可以回到「授权范围」勾选属性后点「存为模板」。</span>' +
          '<button type="button" data-oat-new>新建模板</button></div>'
    });
    view.footer.innerHTML = '<button type="button" data-oat-modal-close>关闭</button><button type="button" class="primary" data-oat-apply>应用此模板</button>';
    var splitEl = view.main.querySelector('[data-oat-split]'), blankEl = view.main.querySelector('[data-oat-tpl-blank]'),
      totalEl = view.main.querySelector('[data-oat-tpl-total]'), itemsEl = view.main.querySelector('[data-oat-tpl-items]'),
      paneEl = view.main.querySelector('[data-oat-tpl-pane]'), applyBtn = view.footer.querySelector('[data-oat-apply]');

    function find(id) {
      var found = null;
      list(item).some(function (t) { if (t.id === id) { found = t; return true; } });
      return found;
    }
    function row(id) {
      var found = null;
      Array.prototype.forEach.call(itemsEl.children, function (node) { if (node.dataset.oatTplId === id) found = node; });
      return found;
    }
    /* 渲染后把焦点放回列表：避免整块重绘后焦点掉到 body，键盘操作不断档 */
    function focusRow(op) {
      var target = row(activeId);
      target = target && target.querySelector(op ? '[data-oat-op="' + op + '"]' : '[data-oat-pick]');
      if (target) target.focus({ preventScroll: true });
    }
    function focusNew() {
      var target = blankEl.hidden ? view.main.querySelector('.oat-split-side-head [data-oat-new]') : blankEl.querySelector('[data-oat-new]');
      if (target) target.focus({ preventScroll: true });
    }

    /* ---------- 左栏：模板名称列表 ---------- */
    function itemHtml(t) {
      if (t.id === renamingId) {
        return '<div class="oat-split-item is-renaming' + (t.id === activeId ? ' is-active' : '') + '" data-oat-tpl-id="' + esc(t.id) + '">' +
          '<span class="oat-split-rename"><input value="' + esc(t.name) + '" maxlength="' + NAME_MAX + '" placeholder="模板名称" autocomplete="off" aria-label="模板名称" data-oat-rename-input>' +
            '<button type="button" data-oat-op="rename-ok" aria-label="确认重命名" title="确认（回车）">' + CHECK_ICON + '</button>' +
            '<button type="button" data-oat-op="rename-cancel" aria-label="取消重命名" title="取消（Esc）">' + X_ICON + '</button>' +
            '<small class="oat-modal-error" role="alert"></small></span></div>';
      }
      var on = t.id === activeId;
      return '<div class="oat-split-item' + (on ? ' is-active' : '') + '" data-oat-tpl-id="' + esc(t.id) + '">' +
        '<button type="button" class="oat-split-pick" data-oat-pick aria-pressed="' + on + '" title="' + esc(t.name) + '">' +
          '<b class="oat-split-name">' + esc(t.name) + '</b><small class="oat-split-meta">' + normalize(item, t.fields).length + ' 项</small></button>' +
        '<span class="oat-split-ops"><button type="button" data-oat-op="rename" aria-label="重命名模板「' + esc(t.name) + '」">重命名</button>' +
          '<button type="button" class="danger" data-oat-op="delete" aria-label="删除模板「' + esc(t.name) + '」">删除</button></span></div>';
    }
    function renderList() {
      var all = list(item), top = itemsEl.scrollTop, blank = !all.length;
      /* 没有模板时整块换成空态，有模板时恢复左右分栏 */
      if (splitEl.hidden !== blank) splitEl.hidden = blank;
      if (!blankEl.hidden !== blank) blankEl.hidden = !blank;
      if (totalEl.textContent !== String(all.length)) totalEl.textContent = all.length;
      itemsEl.innerHTML = all.map(itemHtml).join('');
      itemsEl.scrollTop = top;
    }
    function startRename(id) {
      var node;
      renamingId = id;
      renderList();
      node = row(id);
      var input = node && node.querySelector('[data-oat-rename-input]');
      if (!input) return;
      input.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); commitRename(); } });
      input.addEventListener('input', function () { var error = node.querySelector('.oat-modal-error'); if (error.textContent) error.textContent = ''; });
      input.focus();
      input.select();
    }
    /* focusBack：收起输入框后把焦点放回该行的「重命名」，Esc、点 ✕ 时用 */
    function stopRename(focusBack) {
      var id = renamingId;
      renamingId = '';
      renderList();
      if (focusBack && row(id)) {
        var button = row(id).querySelector('[data-oat-op="rename"]');
        if (button) button.focus({ preventScroll: true });
      }
    }
    function commitRename() {
      var node = row(renamingId), t = find(renamingId);
      if (!node || !t) { stopRename(); return; }
      var input = node.querySelector('[data-oat-rename-input]'), error = node.querySelector('.oat-modal-error');
      var name = input.value.trim(), message = name === t.name ? '' : nameError(item, name, t.id);
      if (message) { error.textContent = message; input.focus(); return; }
      renamingId = '';
      if (name !== t.name) {
        change(item, t.id, function (x) { x.name = name; });
        toast('已重命名为「' + name + '」');
        onChange();
      }
      renderList();
      /* 只换右栏标题里的名称，不重绘属性列表：正在改的勾选（可能还没保存）保持原样 */
      var title = paneEl.querySelector('.oat-split-head h4');
      if (title && title.textContent !== name) title.textContent = name;
      var target = row(t.id) && row(t.id).querySelector('[data-oat-op="rename"]');
      if (target) target.focus({ preventScroll: true });
    }
    function removeTemplate(t) {
      openConfirm('删除模板', '确定删除模板「' + t.name + '」？删除后不可恢复，已授权用户的字段不受影响。', '确认删除', function () {
        var all = list(item), index = -1;
        all.forEach(function (x, i) { if (x.id === t.id) index = i; });
        var rest = all.filter(function (x) { return x.id !== t.id; });
        remove(item, t.id);
        /* 删的是选中项时，顺延选中下一条（已是最后一条则上一条）；删光则进入空态 */
        if (activeId === t.id) activeId = rest.length ? rest[Math.min(Math.max(index, 0), rest.length - 1)].id : '';
        renamingId = '';
        render();
        toast('已删除模板「' + t.name + '」');
        onChange();
        if (activeId) focusRow(); else focusNew();
      });
    }
    /* 新建：先起名，默认只含主键属性，建好后选中它，直接在右栏勾选 */
    function create() {
      openNameDialog(item, '新建模板', '新模板默认只包含主键属性，创建后在右侧勾选它要包含的属性。', null, '', function (name) {
        var t = add(item, name, primaryKeyNames(item));
        activeId = t.id;
        render();
        focusRow();
        toast('已新建模板「' + name + '」');
        onChange();
      });
    }

    /* ---------- 右栏：当前对象的全部属性 + 复选框 ---------- */
    function renderPane() {
      var t = find(activeId);
      if (!t) { paneEl.innerHTML = ''; saved = []; refreshList = null; return; }
      saved = normalize(item, t.fields);
      paneEl.innerHTML = '<header class="oat-split-head"><h4>' + esc(t.name) + '</h4><p data-oat-count-text></p></header>' +
        '<div class="oat-tpl-editor">' + api.fieldListHtml(item, 'data-oat-tpl-field', function (name) { return saved.indexOf(name) > -1; }) + '</div>' +
        '<div class="oat-split-actions"><span class="oat-split-state" data-oat-state aria-live="polite"></span>' +
          '<button type="button" data-oat-revert hidden>撤销修改</button><button type="button" class="primary" data-oat-save disabled>保存修改</button></div>';
      /* 「清空」放在全选旁边：一键取消全部非主键属性 */
      var checkAll = paneEl.querySelector('.oat-check-all');
      if (checkAll) checkAll.insertAdjacentHTML('afterend', '<button type="button" class="oat-link-btn" data-oat-clear>清空</button>');
      refreshList = api.bindFieldList(paneEl.querySelector('.oat-tpl-editor'));
      syncDirty();
    }
    /* 右栏当前的勾选（按对象属性顺序整理，主键始终算在内） */
    function picked() {
      var on = {};
      Array.prototype.forEach.call(paneEl.querySelectorAll('[data-oat-tpl-field]:checked'), function (box) { on[box.value] = 1; });
      primaryKeyNames(item).forEach(function (name) { on[name] = 1; });
      return (item.attributes || []).map(function (a) { return a[0]; }).filter(function (name) { return on[name]; });
    }
    function dirty() {
      return !!(activeId && paneEl.querySelector('[data-oat-tpl-field]') && !sameFields(saved, picked()));
    }
    /* 勾选一变就刷新：已勾选数量、是否有未保存的修改、「保存修改 / 撤销修改」是否可用 */
    function syncDirty() {
      var saveBtn = paneEl.querySelector('[data-oat-save]');
      if (!saveBtn) return;
      var on = dirty(), revertBtn = paneEl.querySelector('[data-oat-revert]'), state = paneEl.querySelector('[data-oat-state]'),
        boxes = paneEl.querySelectorAll('[data-oat-tpl-field]'), count = paneEl.querySelector('[data-oat-count-text]');
      var text = '已勾选 ' + picked().length + '/' + boxes.length + ' 项';
      if (count.textContent !== text) count.textContent = text;
      text = on ? '有未保存的修改' : '已保存';
      if (state.textContent !== text) state.textContent = text;
      if (saveBtn.disabled === on) saveBtn.disabled = !on;
      if (revertBtn.hidden === on) revertBtn.hidden = !on;
      if (paneEl.classList.contains('is-dirty') !== on) paneEl.classList.toggle('is-dirty', on);
    }
    function save(quiet) {
      var t = find(activeId);
      if (!t || !dirty()) return;
      var fields = picked();
      change(item, t.id, function (x) { x.fields = fields; });
      saved = fields;
      syncDirty();
      renderList();
      if (!quiet) {
        toast('已保存');
        /* 保存按钮置灰后焦点会掉回 body，键盘操作接不上：把焦点交给属性列表的「全选」 */
        var saveBtn = paneEl.querySelector('[data-oat-save]'), checkAll = paneEl.querySelector('[data-oat-field-all]');
        if (checkAll && (document.activeElement === document.body || document.activeElement === saveBtn)) checkAll.focus({ preventScroll: true });
      }
      onChange();
    }
    /* 放弃界面上的勾选改动，回到该模板已保存的状态 */
    function revert() {
      Array.prototype.forEach.call(paneEl.querySelectorAll('[data-oat-tpl-field]'), function (box) {
        var on = saved.indexOf(box.value) > -1;
        if (box.checked !== on) box.checked = on;
      });
      if (refreshList) refreshList();
      syncDirty();
    }
    function clearOthers() {
      Array.prototype.forEach.call(paneEl.querySelectorAll('[data-oat-tpl-field]'), function (box) {
        if (!box.disabled && box.checked) box.checked = false;
      });
      if (refreshList) refreshList();
      syncDirty();
    }

    /* ---------- 未保存的勾选：切换模板、新建、应用、关闭之前先问一句 ---------- */
    function leave(action) {
      if (!dirty()) { action(); return; }
      var t = find(activeId);
      if (!t) { action(); return; }
      openChoice('未保存的修改', '模板「' + t.name + '」的属性勾选还没保存，离开前要保存吗？', function (choice) {
        if (choice === 'cancel') return;
        if (choice === 'save') save(true); else revert();
        action();
      });
    }
    function syncFooter() { if (applyBtn.disabled !== !activeId) applyBtn.disabled = !activeId; }
    function render() { renderList(); renderPane(); syncFooter(); }

    view.main.addEventListener('click', function (e) {
      var button = e.target.closest('button');
      if (!button) return;
      var node = button.closest('[data-oat-tpl-id]'), t = node && find(node.dataset.oatTplId);
      if (button.hasAttribute('data-oat-new')) {
        leave(function () { if (renamingId) { renamingId = ''; renderList(); } create(); });
        return;
      }
      if (!t) {
        if (button.hasAttribute('data-oat-save')) save();
        else if (button.hasAttribute('data-oat-revert')) revert();
        else if (button.hasAttribute('data-oat-clear')) clearOthers();
        return;
      }
      if (button.hasAttribute('data-oat-pick')) {
        /* 点另一条 = 右栏切成它的勾选 */
        if (t.id !== activeId) leave(function () { renamingId = ''; activeId = t.id; render(); focusRow(); });
        return;
      }
      var op = button.dataset.oatOp;
      if (op === 'rename') startRename(t.id);
      else if (op === 'rename-ok') commitRename();
      else if (op === 'rename-cancel') stopRename(true);
      else if (op === 'delete') {
        if (renamingId === t.id) {
          stopRename();
          var target = row(t.id) && row(t.id).querySelector('[data-oat-op="delete"]');
          if (target) target.focus({ preventScroll: true });
        }
        removeTemplate(t);
      }
    });
    paneEl.addEventListener('change', function (e) {
      if (e.target.matches('[data-oat-tpl-field], [data-oat-field-all]')) syncDirty();
    });
    applyBtn.addEventListener('click', function () {
      var t = find(activeId);
      if (!t) return;
      leave(function () {
        var latest = find(t.id);
        if (!latest) return;
        closing = true;
        view.close();
        onApply({ id: latest.id, name: latest.name, fields: normalize(item, latest.fields) });
      });
    });
    /* 关闭（× / 关闭按钮 / Esc / 点遮罩）带未保存的勾选时先问；其余情况直接关 */
    view.guard = function () {
      if (closing || !dirty()) return true;
      var t = find(activeId);
      if (!t) return true;
      openChoice('未保存的修改', '模板「' + t.name + '」的属性勾选还没保存，关闭前要保存吗？', function (choice) {
        if (choice === 'cancel') return;
        if (choice === 'save') save(true); else revert();
        closing = true;
        view.close();
      });
      return false;
    };
    /* 重命名输入框里按 Esc 只取消重命名，不关弹窗。弹窗自己的 Esc 处理挂在 document 捕获阶段，这里挂在更外层的 window 上先拦 */
    function onRenameKey(e) {
      if (e.key !== 'Escape' || e.isComposing || !renamingId) return;
      var input = e.target;
      if (!input || !input.matches || !input.matches('[data-oat-rename-input]')) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      stopRename(true);
    }
    window.addEventListener('keydown', onRenameKey, true);
    view.onClose = function () { window.removeEventListener('keydown', onRenameKey, true); };

    /* 默认选中主弹窗已套用的模板；没有套用（或该模板已不存在）则选第一条 */
    var all = list(item);
    activeId = all.some(function (t) { return t.id === appliedId; }) ? appliedId : all.length ? all[0].id : '';
    render();
    if (activeId) focusRow(); else focusNew();
  }

  /* ---------- 接入「授权范围」 ---------- */
  function mount(ctx) {
    var host = ctx.host, scope = ctx.scope || host, item = ctx.item;
    if (!host || !item || host.dataset.oatMounted) return;
    host.dataset.oatMounted = '1';
    var selectedId = '';
    host.innerHTML = '<button type="button" class="oat-tpl-btn oat-tpl-pick" data-oat-tpl-pick aria-haspopup="dialog">' +
        '<span class="oat-tpl-label" data-oat-tpl-label>' + PICKER + '</span>' + CARET + '</button>' +
      '<button type="button" class="oat-tpl-btn" data-oat-tpl-save title="将当前勾选的属性保存为模板">存为模板</button>';
    var pickBtn = host.querySelector('[data-oat-tpl-pick]'), label = host.querySelector('[data-oat-tpl-label]'), saveBtn = host.querySelector('[data-oat-tpl-save]');

    function find(id) {
      var found = null;
      list(item).some(function (t) { if (t.id === id) { found = t; return true; } });
      return found;
    }
    /* 按钮文案只表示「当前勾选 = 该模板」：手动增减属性、切回「全部属性」、或模板本身被改过，都回到「选用模板」 */
    function sync() {
      var applied = find(selectedId), specific = ctx.getRange() === SPECIFIC;
      if (applied && (!specific || !sameFields(normalize(item, applied.fields), normalize(item, ctx.getFields())))) { selectedId = ''; applied = null; }
      var text = applied ? '模板：' + applied.name : PICKER, on = !!applied;
      var title = on ? '已套用模板「' + applied.name + '」，点击可更换' : '从当前对象的模板里选一组属性';
      if (label.textContent !== text) label.textContent = text;
      if (pickBtn.title !== title) pickBtn.title = title;
      if (pickBtn.classList.contains('is-applied') !== on) pickBtn.classList.toggle('is-applied', on);
      var off = !specific;
      if ((saveBtn.getAttribute('aria-disabled') === 'true') !== off) {
        if (off) saveBtn.setAttribute('aria-disabled', 'true'); else saveBtn.removeAttribute('aria-disabled');
      }
    }
    function apply(template) {
      selectedId = template.id;
      ctx.setRange(SPECIFIC);
      ctx.setFields(normalize(item, template.fields));
      sync();
      toast('已选用模板「' + template.name + '」');
    }

    scope.addEventListener('change', sync);
    pickBtn.addEventListener('click', function () { openPickerDialog(item, selectedId, apply, sync); });
    saveBtn.addEventListener('click', function () {
      if (ctx.getRange() !== SPECIFIC) { toast('请先选择「指定属性」，再存为模板'); return; }
      var fields = normalize(item, ctx.getFields());
      if (!fields.length) { toast('请至少勾选一个属性'); return; }
      openNameDialog(item, '存为模板', '将当前勾选的 ' + fields.length + ' 个属性保存为模板，主键属性会始终包含。', fields, '', function (name) {
        var template = add(item, name, fields);
        selectedId = template.id;
        sync();
        toast('模板「' + name + '」已保存');
      });
    });
    sync();
  }

  window.KnoraAttrTemplates = { mount: mount };
})();
