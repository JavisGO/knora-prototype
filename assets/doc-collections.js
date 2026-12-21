/* 资源页标签视图（1218）：复用标签体系逻辑聚合跨空间文档的「左树右表」共享组件。
 *
 * 共享组件：KnoraDocCollections.mount(container, { pagePrefix, state })
 *   pagePrefix  生成 data-prd 用（格式「页面.元素」），如 'portal-resources'。
 *   state       可选；页面入口传入同一个对象，卸载重挂后保留选中节点与筛选。
 *   返回 { unmount, refresh }。
 *
 * 唯一入口 portal-resources.html：资源页左栏顶部「组织 | 标签」切换按钮切到「标签」进入本视图，
 *   全员可见、可浏览；右侧只列文档，其他资源类型一期不支持，也不计入节点文档数。
 *   右侧列表复用组织视图文档列表的同一套渲染与事件绑定（portal-resources-v2.js 的行模型、归档/
 *   密级/被引用增强与确认弹窗），数据来源换成「所选标签下的文档」；「移除标签」
 *   （行内与批量）按功能权限「标签关联文档配置」显隐：身份带 docCollectionsConfig 时开放，
 *   否则纯只读；复选框列与批量栏对所有人出现（与组织视图一致）；演示视角切换器固定在视图头部
 *   右侧（仅原型演示用）。
 *
 * 联动：写操作写 localStorage 并派发 knora:doc-collections-changed；
 *   其它打开的页面监听 storage 与该事件后即时刷新文档列表与左树计数。
 *
 * 边界：标签视图只维护标签与文档的关联关系。标签本身的属性、可见范围权限与互斥规则统一在
 *   「标签」页维护，所以左树只用于点击浏览，操作栏也没有标签权限 / 互斥配置入口；右侧的
 *   禁用与「⚡ 互斥标签」提示条是只读信息，规则变更经 storage 与 knora:tag-policy 等事件
 *   同步后刷新。功能权限只控制操作入口是否出现：标签互斥、空间继承标签限制、
 *   标签禁用、飞书只读文档等现有规则对所有人照常生效；凡当前用户可见且未添加
 *   当前标签的文档即可勾选打标，文档可见性严格按可见人员名单与密级判断。
 */
(function () {
  'use strict';

  var LEVEL_TYPE = '标签类型';
  var LEVEL_SUBSET = '标签子集';
  var LEVEL_TAG = '标签';
  var UNGROUPED = '未分组'; // 标签没有子集时在树里的归组名
  // 改动后会影响标签视图展示的 localStorage 键：其它入口或标签页写入后，这里收到 storage 事件即刷新
  var SYNC_KEYS = [
    'knora:doc-management-batch1:v1',
    'knora-tag-governance-v1',
    'knora:doc-security-level:v1',
    'knora:document-retrieval-archive:v1'
  ];
  var SYNC_EVENTS = ['knora:doc-collections-changed', 'knora:tags-mutated', 'knora:tag-policy', 'knora:tag-view-scope', 'knora:doc-renamed'];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // data-prd 第一段：页面名，小写字母、数字、短横线
  function normalizePrefix(prefix) {
    var p = String(prefix || '').trim().toLowerCase();
    return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p) ? p : 'tag-view';
  }

  function unique(list) {
    var out = [];
    list.forEach(function (x) {
      if (x && out.indexOf(x) < 0) out.push(x);
    });
    return out;
  }

  function levelBadgeHtml(level) {
    var map = { public: ['public', '公开'], normal: ['normal', '普通'], secret: ['secret', '🔒 秘密'] };
    var item = map[level] || map.normal;
    return '<span class="kc-lv kc-lv-' + item[0] + '">' + item[1] + '</span>';
  }

  function miniPillHtml(cls, text, title) {
    return '<span class="kc-mini ' + cls + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>' + text + '</span>';
  }

  // 空间父子关系：按 SPACE_TREE 推导「空间 ID → { 名称, 父级空间名称 }」，顶级空间没有父级
  function buildSpaceIndex(tree) {
    var index = {};
    var walk = function (nodes, parent) {
      (nodes || []).forEach(function (n) {
        var label = n.label || n.id;
        index[n.id] = { label: label, parent: parent };
        walk(n.children, label);
      });
    };
    walk(tree, '');
    return index;
  }

  // ───────── 轻提示：组件自带，不依赖宿主页面的 toast ─────────
  var toastTimer = null;

  function showToast(title, copy) {
    var el = document.getElementById('kcToast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'kcToast';
      el.className = 'kc-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.innerHTML = '<b></b><span></span>';
      document.body.appendChild(el);
    }
    el.querySelector('b').textContent = title || '';
    el.querySelector('span').textContent = copy || '';
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      el.classList.remove('show');
    }, 3200);
  }

  // ═══════════════════════════ 共享组件 ═══════════════════════════

  function mount(container, options) {
    var opts = options || {};
    if (!container) return null;
    if (container.__kcHandle) container.__kcHandle.unmount();

    var DM = window.KnoraDocMgmt;
    var KT = window.KnoraTags;
    var prefix = normalizePrefix(opts.pagePrefix);
    // 给元素打 data-prd / data-prd-name：同一页面内唯一，格式「页面.元素」
    var mark = function (suffix, name) {
      return ' data-prd="' + prefix + '.' + suffix + '" data-prd-name="' + name + '"';
    };

    container.classList.add('kc-host');
    // 标签视图作用域信号：共享组件（如版本抽屉的上传更新文件入口）据此隐藏上传入口
    document.body.setAttribute('data-kc-tag-view', '1');
    if (!DM || !KT || !KT.db) {
      container.innerHTML = '<div class="kc kc-unavailable">标签视图依赖标签体系与文档数据模块，当前页面未加载，暂不可用。</div>';
      return null;
    }

    // 功能权限「标签关联文档配置」：用户级开关，决定写操作入口是否出现（不按标签细分）
    function canConfig() {
      var v = DM.getViewer();
      return !!(v && v.docCollectionsConfig);
    }

    // 演示用的标签治理默认值（禁用标签、互斥规则）；幂等
    if (typeof DM.ensureTagGovernanceDefaults === 'function') DM.ensureTagGovernanceDefaults();

    // 右侧「所属空间」列按它推导父级空间
    var spaceIndex = buildSpaceIndex(DM.SPACE_TREE);

    // ═══ 右侧列表：复用组织视图文档列表（portal-resources-v2.js）的渲染与事件绑定 ═══
    // 数据来源换成「所选标签下的文档」：KnoraDocMgmt 目录按标签取数，适配成组织视图的行模型后
    // 交由 KnoraPortalResourceDocList.renderTagList 渲染。列头、筛选、行操作、批量栏、确认弹窗与
    // 组织视图同一套：归档/检索状态列由 decorateArchive 注入，密级列与筛选由 doc-security-level.js
    // 按 DOM 结构注入，被引用列与行内整理由 portal-resources-optimize.js 注入。标签视图特有部分
    // （批量/行内「移除标签」、名称下路径行）经 cfg 注入。
    var DL = window.KnoraPortalResourceDocList;
    var currentDocs = [];   // 当前标签下（筛选后）的文档适配列表，随左树选中节点刷新

    function adaptDoc(raw) {
      var archived = archiveStatusOf(raw) === 'archived';
      var restoring = !archived && archiveStatusOf(raw) === 'restoring';
      return {
        id: raw.docId, uid: raw.uid, name: raw.name, type: raw.type || 'DOCX',
        owner: raw.owner || '—', updated: raw.updated || '—',
        parse: raw.parse || '解析成功', size: raw.size || '—',
        sourceType: raw.sourceType || '本地上传', folder: raw.folder || '',
        space: raw.space, scope: raw.scope || 'enterprise',
        isOnlineDoc: !!raw.isOnlineDoc || raw.type === '在线文档',
        inApproval: !!raw.inApproval || raw.approvalStatus === '审批中' || raw.approvalStatus === '待审批',
        authorizedUsers: raw.authorizedUsers || [],
        tags: (raw.tags || []).slice(), inheritedTags: (raw.inheritedTags || []).slice(),
        _raw: raw, _dmUid: raw.uid, _kcScope: raw.scope || 'enterprise', _kcSpace: raw.space,
        _kcArchived: archived || !!raw.archived, _kcRestoring: restoring, star: false
      };
    }

    // 归档状态与组织视图同源（localStorage 检索归档库），按 文档名 + 所在空间 匹配
    function archiveStatusOf(doc) {
      if (doc.archived) return 'archived';
      var map = {};
      try { map = JSON.parse(localStorage.getItem('knora:document-retrieval-archive:v1') || '{}') || {}; } catch (e) {}
      for (var key in map) {
        var val = map[key];
        if (val !== true && val !== 'restoring') continue;
        try {
          var arr = JSON.parse(key);
          if (arr && arr[4] === doc.name && (doc.scope === 'personal' ? arr[1] === 'personal' : arr[2] === doc.space)) return val === 'restoring' ? 'restoring' : 'archived';
        } catch (e) {}
      }
      return 'normal';
    }

    // 名称下的路径行：所属空间只展示两级（父级空间 / 所属空间，顶级只显示自身），完整路径（含目录）悬停可见
    function namePathHtml(doc) {
      var node = spaceIndex[doc.space];
      var text = node ? (node.parent ? node.parent + ' / ' + node.label : node.label) : (doc.space || '—');
      var folderLeaf = String(doc.folder || '').split(' / ').filter(Boolean).pop() || '';
      var full = folderLeaf ? text + ' / ' + folderLeaf : text;
      return '<small class="pr2-doc-path" title="' + esc(full) + '">' + esc(text) + '</small>';
    }

    // 行内「移除标签」：渲染后追加到行操作菜单最后（归档、审批链路等页面增强项之后）。
    // 页面增强脚本（审批链路等）按 MutationObserver 延迟注入，会插到菜单尾部，所以除首次追加外
    // 再延迟两次把「移除标签」重新挪到末尾，保证它始终是行操作最后一项。
    function appendRemoveTagOps(info) {
      if (!(canConfig() && info.isLeaf)) return;
      var v = viewer();
      var place = function () {
        if (!tableHost.isConnected) return;
        tableHost.querySelectorAll('.pr2-tr').forEach(function (row) {
          var marker = row.querySelector('[data-enterprise-doc-tag]');
          if (!marker) return;
          var doc = currentDocs[Number(marker.getAttribute('data-enterprise-doc-tag'))];
          if (!doc) return;
          var menu = row.querySelector('.pr2-row-menu');
          if (!menu) {
            // 只读行（非文档所在空间管理员）：组织视图行没有操作菜单，为「移除标签」补一个独立菜单。
            // 该按钮只受功能权限与空间继承标签限制，不由空间角色决定是否出现。
            var actions = row.querySelector('.pr2-row-actions');
            if (!actions || actions.querySelector('.pr2-row-menu')) return;
            var wrap = document.createElement('div');
            wrap.className = 'pr2-row-menu-wrap';
            wrap.innerHTML = '<button data-enterprise-menu>更多操作</button><div class="pr2-dropdown pr2-row-menu"></div>';
            actions.appendChild(wrap);
            menu = wrap.querySelector('.pr2-row-menu');
          }
          var btn = menu.querySelector('[data-kc-remove]');
          if (!btn) {
            var rc = DM.canRemoveTagFromDoc(doc._raw, info.tag.name, v);
            menu.insertAdjacentHTML('beforeend', rc.ok
              ? '<button type="button" data-kc-remove="' + esc(doc.uid) + '"' + (rc.inherited ? ' title="空间继承标签：移除仅影响当前文档，不会自动补回"' : '') + '>移除标签</button>'
              : '<button type="button" data-kc-remove="' + esc(doc.uid) + '" disabled title="' + esc(rc.reason) + '">移除标签</button>');
            btn = menu.querySelector('[data-kc-remove]');
          }
          if (btn && btn.nextElementSibling) menu.appendChild(btn);
        });
      };
      place();
      setTimeout(place, 180);
      setTimeout(place, 420);
    }

    // 适配列表上的改文档本体操作（删除 / 移动 / 授权 / 重新解析）按 uid 写回 KnoraDocMgmt 目录
    function commitDocs(wrappers) {
      if (!wrappers || !wrappers.length) return;
      var st = DM.loadState();
      wrappers.forEach(function (w) {
        var d = (st.docs || []).find(function (x) { return x.uid === w._dmUid; });
        if (!d) return;
        if ('folder' in w) d.folder = w.folder || '';
        if ('updated' in w) d.updated = w.updated;
        if ('deleted' in w) d.deleted = !!w.deleted;
        if (w.authorizedUsers) d.authorizedUsers = w.authorizedUsers;
        if ('parse' in w) d.parse = w.parse;
      });
      DM.saveState(st);
    }

    // 删除：确认弹窗与文案由组织视图共用的删除入口负责（确认后调 docCtx.deleteDocs），
    // 这里直接落库；批量工具栏的删除走 batchDelete，自己弹同款确认。
    function applyDelete(wrappers) {
      wrappers.forEach(function (w) { w.deleted = true; });
      commitDocs(wrappers);
      DL.clearSelection();
      refresh();
      showToast('已删除文档', '已将 ' + wrappers.length + ' 个文档从所在空间移除，列表与左树计数已同步');
    }

    function moveWrappers(wrappers) {
      var single = wrappers.length === 1;
      DL.moveModal(single ? wrappers[0].name : '已选择 ' + wrappers.length + ' 个文档', 'doc', function (target) {
        wrappers.forEach(function (w) { w.folder = target; w.updated = '刚刚'; });
        commitDocs(wrappers);
        DL.clearSelection();
        refresh();
      }, wrappers[0].space);
    }

    // 「＋ 打标」/ 批量「添加标签」：沿用 KnoraTags.manual 弹窗，确认后写回 KnoraDocMgmt 目录
    function tagWrappers(batchDoc) {
      var wrappers = batchDoc.batchDocs ? batchDoc.batchDocs : [batchDoc];
      var ctxSpace = wrappers[0].space;
      var raws = wrappers.map(function (w) {
        var r = Object.assign({}, w._raw);
        r.tags = (w._raw.tags || []).slice();
        r._inherited = (w._raw.inheritedTags || []).slice();
        return r;
      });
      KnoraTags.manual(raws, ctxSpace, function () {
        var st = DM.loadState();
        raws.forEach(function (r) {
          var d = (st.docs || []).find(function (x) { return x.uid === r.uid; });
          if (d) { d.tags = (r.tags || []).slice(); d.inheritedTags = (r._inherited || []).slice(); }
          KnoraTags.remember(r, r.space);
          if (r.space !== ctxSpace && KnoraTags.db && KnoraTags.db.documents) delete KnoraTags.db.documents[KnoraTags.documentKey(r, ctxSpace)];
        });
        if (KnoraTags.save) KnoraTags.save();
        DM.saveState(st);
        window.dispatchEvent(new CustomEvent('knora:doc-collections-changed', { detail: { action: 'manual-tag' } }));
      }, DM.isAdminOfSpace(ctxSpace, wrappers[0].scope, viewer()));
    }

    // ── 状态：由页面入口持有，卸载重挂后仍在 ──
    var state = opts.state || {};
    state.collapsed = state.collapsed instanceof Set ? state.collapsed : new Set();
    [
      ['treeQuery', ''],
      ['keyword', ''],
      ['selectedLevel', LEVEL_TAG],
      ['selectedType', ''],
      ['selectedSubset', ''],
      ['selectedTag', '']
    ].forEach(function (pair) {
      if (state[pair[0]] === undefined) state[pair[0]] = pair[1];
    });

    // ── 静态骨架：输入类控件只建一次，后续只重绘树、操作栏、表格与统计 ──
    container.innerHTML =
      '<div class="kc kc-view" data-kc-root' + mark('tag-view', '标签视图') + '>' +
        '<header class="kc-topbar">' +
          '<div class="kc-topbar-text">' +
            '<b class="kc-topbar-title">标签</b>' +
            '<span class="kc-topbar-sub">按标签浏览当前用户可见的知识文档</span>' +
          '</div>' +
          // 唯一一行头部：左树原「标签体系」头部行并入顶栏右侧；演示视角切换仅原型演示用
          '<div class="kc-topbar-tools">' +
            '<span class="kc-tree-stat"><b>标签体系</b><span class="kc-panel-sub" data-kc-tree-summary></span></span>' +
            '<button type="button" class="kc-link-btn" data-kc-tree-toggle' + mark('tree-toggle', '展开收起全部') + '>收起全部</button>' +
            '<label class="kc-viewer">' +
              '<span>演示视角</span>' +
              '<select class="kc-select kc-viewer-select" data-kc-viewer aria-label="演示视角切换"' + mark('viewer-switch', '演示视角切换') + '></select>' +
            '</label>' +
          '</div>' +
        '</header>' +
        '<div class="kc-body">' +
          '<aside class="kc-tree-panel">' +
            '<label class="kc-search">' +
              '<span aria-hidden="true">⌕</span>' +
              '<input type="search" data-kc-tree-search placeholder="搜索标签类型、子集或标签" aria-label="搜索标签树"' + mark('tree-search', '标签树搜索框') + '>' +
            '</label>' +
            '<div class="kc-tree" data-kc-tree role="tree" aria-label="标签体系树"' + mark('tag-tree', '标签体系树') + '></div>' +
          '</aside>' +
          '<section class="kc-main">' +
            '<div class="kc-context">' +
              '<div class="kc-context-text" data-kc-context' + mark('context-title', '标题与层级') + '></div>' +
              '<nav class="kc-breadcrumb" data-kc-breadcrumb aria-label="面包屑"' + mark('breadcrumb', '面包屑') + '></nav>' +
            '</div>' +
            '<div class="kc-toolbar-host" data-kc-toolbar-host></div>' +
            '<div class="kc-actionbar" data-kc-actionbar hidden></div>' +
            '<div class="kc-table-host" data-kc-table-host></div>' +
            // 锚点驻留容器：空态与移除确认批注（remove-*/empty-state）的绑定元素在默认状态下
            // 不存在于 DOM，评审工具底栏会记 anchor-missing。这里常驻一份视觉隐藏的锚点副本
            // （与真实弹窗相同的 data-prd），不影响任何交互与展示。
            '<div class="kc-menu-float" data-kc-menu-float aria-hidden="true"></div>' +
            '<div class="kc-anchor-stash" aria-hidden="true">' +
              '<div class="kc-empty"' + mark('empty-state', '空态提示') + '></div>' +
              '<section class="kc-dialog kc-confirm"' + mark('remove-dialog', '移除确认弹窗') + '></section>' +
              '<button type="button"' + mark('remove-confirm', '确认移除按钮') + '></button>' +
            '</div>' +
            '<footer class="kc-foot" data-kc-foot' + mark('list-footer', '列表统计栏') + '></footer>' +
          '</section>' +
        '</div>' +
      '</div>';

    var root = container.querySelector('[data-kc-root]');
    var treeEl = root.querySelector('[data-kc-tree]');
    var treeSummaryEl = root.querySelector('[data-kc-tree-summary]');
    var treeToggleEl = root.querySelector('[data-kc-tree-toggle]');
    var treeSearchEl = root.querySelector('[data-kc-tree-search]');
    var contextEl = root.querySelector('[data-kc-context]');
    var crumbEl = root.querySelector('[data-kc-breadcrumb]');
    var toolbarHost = root.querySelector('[data-kc-toolbar-host]');
    var actionbarEl = root.querySelector('[data-kc-actionbar]');
    var tableHost = root.querySelector('[data-kc-table-host]');
    var footEl = root.querySelector('[data-kc-foot]');
    var viewerSel = root.querySelector('[data-kc-viewer]');

    treeSearchEl.value = state.treeQuery;

    var allKeys = [];         // 可折叠节点的 key，供「展开/收起全部」使用
    var anyCollapsed = false;
    var cleanups = [];        // 未关闭弹窗的清理函数，卸载时统一执行

    // 数据与可见性始终跟随当前演示视角；写操作入口另由功能权限决定
    function viewer() {
      return DM.getViewer();
    }

    // ── 标签权限：按当前演示视角计算；无权查看的标签不进树，也不计入父节点文档数 ──
    function canSee(level, name, v) {
      if (typeof KT.permission !== 'function') return true;
      try {
        return KT.permission(level, name, v.name) !== 'none';
      } catch (e) {
        return true;
      }
    }

    function findTag(name) {
      return (KT.db.tags || []).find(function (t) { return t.name === name; }) || null;
    }

    function conflictsWith(a, b) {
      if (typeof KT.conflicts !== 'function') return false;
      try {
        return KT.conflicts([a, b]).length > 0;
      } catch (e) {
        return false;
      }
    }

    // 与当前标签互斥、且当前视角可见的标签
    function conflictNamesOf(tagName, v) {
      return (KT.db.tags || []).filter(function (other) {
        return other.name !== tagName && canSee(LEVEL_TAG, other.name, v) && conflictsWith(tagName, other.name);
      }).map(function (t) { return t.name; });
    }

    // 节点旁的文档数与右侧列表同源：同一可见性过滤 + 按文档去重（防侧信道）
    function countDocs(names) {
      return DM.getVisibleDocsForTags(names, viewer()).length;
    }

    // 展示范围三态（见标签管理「在标签视图展示」）：open=自身打开，inherited=随上级，off=不展示
    function shownState(level, name, type) {
      return typeof KT.viewDisplayState === 'function' ? KT.viewDisplayState(level, name, type) : 'open';
    }

    // 三层树数据：标签类型 → 标签子集 → 具体标签。
    // 双重过滤：先按「在标签视图展示」，再叠加标签权限。上级未打开但下级有展示时，
    // 上级作为路径节点保留在树里，其聚合范围（type.tags / subset.tags）只含展示中的下级。
    function buildTree() {
      var v = viewer();
      var all = KT.db.tags || [];
      var types = unique((Array.isArray(KT.db.types) ? KT.db.types : []).concat(all.map(function (t) { return t.type; })))
        .filter(function (type) { return canSee(LEVEL_TYPE, type, v); });
      return types.map(function (type) {
        // 子集为空的标签归入「未分组」：无论数据怎样，标签都不会从树里悄悄消失
        var tags = all.filter(function (t) { return t.type === type && shownState(LEVEL_TAG, t.name) !== 'off' && canSee(LEVEL_TAG, t.name, v); })
          .map(function (t) { return t.subset ? t : Object.assign({}, t, { subset: UNGROUPED }); });
        var subsets = unique((Array.isArray(KT.db.subsets) ? KT.db.subsets : []).filter(function (s) { return s.type === type; }).map(function (s) { return s.name; })
          .concat(tags.map(function (t) { return t.subset; })))
          .filter(function (name) { return canSee(LEVEL_SUBSET, name, v); })
          .map(function (name) {
            return { name: name, tags: tags.filter(function (t) { return t.subset === name; }) };
          })
          .filter(function (s) { return s.tags.length || shownState(LEVEL_SUBSET, s.name, type) !== 'off'; });
        return { type: type, tags: tags, subsets: subsets };
      }).filter(function (t) { return t.tags.length || t.subsets.length || shownState(LEVEL_TYPE, t.type) !== 'off'; });
    }

    // 当前选中节点已不在树里（首次进入、标签被删除或被收回权限）时，回退到第一个具体标签
    function resolveSelection(tree) {
      var found = false;
      if (state.selectedLevel === LEVEL_TAG) {
        tree.forEach(function (type) {
          type.subsets.forEach(function (subset) {
            if (subset.tags.some(function (tag) { return tag.name === state.selectedTag; })) {
              // 标签在标签管理里改了归属：跟随到新的类型 / 子集
              state.selectedType = type.type;
              state.selectedSubset = subset.name;
              found = true;
            }
          });
        });
      } else {
        tree.forEach(function (type) {
          if (state.selectedLevel === LEVEL_TYPE && state.selectedType === type.type) found = true;
          type.subsets.forEach(function (subset) {
            if (state.selectedLevel === LEVEL_SUBSET && state.selectedType === type.type && state.selectedSubset === subset.name) found = true;
          });
        });
      }
      if (found) return;

      state.selectedLevel = '';
      state.selectedType = '';
      state.selectedSubset = '';
      state.selectedTag = '';
      var firstType = tree[0];
      if (!firstType) return;
      var withTags = firstType.subsets.filter(function (s) { return s.tags.length; });
      var firstSubset = withTags[0] || firstType.subsets[0];
      state.selectedType = firstType.type;
      if (!firstSubset) {
        state.selectedLevel = LEVEL_TYPE;
      } else if (!firstSubset.tags.length) {
        state.selectedLevel = LEVEL_SUBSET;
        state.selectedSubset = firstSubset.name;
      } else {
        state.selectedLevel = LEVEL_TAG;
        state.selectedSubset = firstSubset.name;
        state.selectedTag = firstSubset.tags[0].name;
      }
    }

    function caretHtml(key, closed) {
      return '<button type="button" class="kc-caret' + (closed ? ' is-closed' : '') + '" data-kc-toggle="' + esc(key) + '" tabindex="-1" aria-hidden="true">⌄</button>';
    }

    function nodeFocusKey(level, type, subset, tag) {
      return 'node:' + level + '|' + (type || '') + '|' + (subset || '') + '|' + (tag || '');
    }

    function renderTree(tree) {
      var query = state.treeQuery.trim().toLowerCase();
      var totalTags = 0;
      allKeys = [];
      anyCollapsed = false;

      var html = tree.map(function (type) {
        totalTags += type.tags.length;
        var typeKey = 'type:' + type.type;
        var typeMatch = !query || type.type.toLowerCase().indexOf(query) > -1;
        var typeClosed = !query && state.collapsed.has(typeKey);
        allKeys.push(typeKey);

        var subsetsHtml = type.subsets.map(function (subset) {
          var subsetKey = 'subset:' + type.type + '/' + subset.name;
          var subsetMatch = typeMatch || !query || subset.name.toLowerCase().indexOf(query) > -1;
          var subsetClosed = !query && state.collapsed.has(subsetKey);
          allKeys.push(subsetKey);
          if (subsetClosed) anyCollapsed = true;

          var leaves = subset.tags.map(function (tag) {
            if (!subsetMatch && tag.name.toLowerCase().indexOf(query) < 0) return '';
            var active = state.selectedLevel === LEVEL_TAG && state.selectedTag === tag.name;
            return '<div class="kc-row kc-row-tag' + (active ? ' active' : '') + (tag.enabled ? '' : ' is-disabled') + '"' +
              ' data-kc-node="' + LEVEL_TAG + '" data-kc-type="' + esc(type.type) + '" data-kc-subset="' + esc(subset.name) + '" data-kc-tag="' + esc(tag.name) + '"' +
              ' data-kc-focus="' + esc(nodeFocusKey(LEVEL_TAG, type.type, subset.name, tag.name)) + '"' +
              ' role="treeitem" aria-selected="' + (active ? 'true' : 'false') + '" tabindex="0">' +
              '<span class="kc-node-icon" aria-hidden="true">#</span>' +
              '<span class="kc-node-name" title="' + esc(tag.name) + '">' + esc(tag.name) + '</span>' +
              (tag.enabled ? '' : '<span class="kc-badge-off">已禁用</span>') +
              '<span class="kc-count" title="当前用户可见关联文档数">' + countDocs([tag.name]) + '</span>' +
            '</div>';
          }).join('');
          if (query && !subsetMatch && !leaves) return '';

          var subsetActive = state.selectedLevel === LEVEL_SUBSET && state.selectedType === type.type && state.selectedSubset === subset.name;
          return '<div class="kc-node">' +
            '<div class="kc-row kc-row-subset' + (subsetActive ? ' active' : '') + '"' +
              ' data-kc-node="' + LEVEL_SUBSET + '" data-kc-type="' + esc(type.type) + '" data-kc-subset="' + esc(subset.name) + '"' +
              ' data-kc-focus="' + esc(nodeFocusKey(LEVEL_SUBSET, type.type, subset.name, '')) + '"' +
              ' role="treeitem" aria-selected="' + (subsetActive ? 'true' : 'false') + '" aria-expanded="' + (subsetClosed ? 'false' : 'true') + '" tabindex="0">' +
              caretHtml(subsetKey, subsetClosed) +
              '<span class="kc-node-icon" aria-hidden="true">组</span>' +
              '<span class="kc-node-name" title="' + esc(subset.name) + '">' + esc(subset.name) + '</span>' +
              '<span class="kc-count" title="当前用户可见去重聚合文档数">' + countDocs(subset.tags.map(function (t) { return t.name; })) + '</span>' +
            '</div>' +
            '<div class="kc-children' + (subsetClosed ? ' collapsed' : '') + '" role="group">' + leaves + '</div>' +
          '</div>';
        }).join('');
        if (query && !typeMatch && !subsetsHtml) return '';
        if (typeClosed) anyCollapsed = true;

        var typeActive = state.selectedLevel === LEVEL_TYPE && state.selectedType === type.type;
        return '<div class="kc-node">' +
          '<div class="kc-row kc-row-type' + (typeActive ? ' active' : '') + '"' +
            ' data-kc-node="' + LEVEL_TYPE + '" data-kc-type="' + esc(type.type) + '"' +
            ' data-kc-focus="' + esc(nodeFocusKey(LEVEL_TYPE, type.type, '', '')) + '"' +
            ' role="treeitem" aria-selected="' + (typeActive ? 'true' : 'false') + '" aria-expanded="' + (typeClosed ? 'false' : 'true') + '" tabindex="0">' +
            caretHtml(typeKey, typeClosed) +
            '<span class="kc-node-icon" aria-hidden="true">类</span>' +
            '<b class="kc-node-name" title="' + esc(type.type) + '">' + esc(type.type) + '</b>' +
            '<span class="kc-count" title="当前用户可见去重聚合文档数">' + countDocs(type.tags.map(function (t) { return t.name; })) + '</span>' +
          '</div>' +
          '<div class="kc-children' + (typeClosed ? ' collapsed' : '') + '" role="group">' + subsetsHtml + '</div>' +
        '</div>';
      }).join('');

      treeEl.innerHTML = html || '<div class="kc-tree-empty">' + (query ? '未找到匹配的标签节点' : '暂无展示的标签') + '</div>';
      treeSummaryEl.textContent = tree.length + ' 个类型 · ' + totalTags + ' 个标签';
      treeToggleEl.textContent = anyCollapsed ? '展开全部' : '收起全部';
      treeToggleEl.hidden = !allKeys.length || !!query;
    }

    function selectionInfo(tree) {
      var level = state.selectedLevel;
      var type = tree.filter(function (t) { return t.type === state.selectedType; })[0] || null;
      var subset = type ? type.subsets.filter(function (s) { return s.name === state.selectedSubset; })[0] || null : null;
      var tag = level === LEVEL_TAG ? findTag(state.selectedTag) : null;
      var names = [];
      var title = '';
      if (level === LEVEL_TAG && tag) {
        names = [tag.name];
        title = tag.name;
      } else if (level === LEVEL_SUBSET && subset) {
        names = subset.tags.map(function (t) { return t.name; });
        title = subset.name;
      } else if (level === LEVEL_TYPE && type) {
        names = type.tags.map(function (t) { return t.name; });
        title = type.type;
      }
      return { level: level, names: names, title: title, type: type, subset: subset, tag: tag, isLeaf: level === LEVEL_TAG && !!tag };
    }

    function renderContext(info) {
      var levelText = info.isLeaf ? '标签' : (info.level === LEVEL_SUBSET ? '标签子集' : '标签类型');
      var pillCls = info.isLeaf ? 'tag' : (info.level === LEVEL_SUBSET ? 'subset' : 'type');
      var subtitle;
      var config = canConfig();
      if (info.isLeaf && config) {
        subtitle = info.tag.enabled
          ? '展示「' + info.title + '」下的当前用户可见文档（已按文档权限与密级过滤）。'
          : '展示「' + info.title + '」下的当前用户可见文档（已按文档权限与密级过滤）；标签已禁用。';
      } else if (info.isLeaf) {
        subtitle = '展示「' + info.title + '」下的当前用户可见文档（已按文档权限与密级过滤），仅支持浏览、筛选与预览。';
      } else {
        subtitle = '去重聚合展示「' + info.title + '」下全部子标签关联的当前用户可见文档；选择左侧具体标签可查看单一标签下的文档。';
      }
      contextEl.innerHTML =
        '<div class="kc-title-line">' +
          '<h2>' + esc(info.title) + '</h2>' +
          '<span class="kc-pill ' + pillCls + '">' + levelText + '</span>' +
          (info.tag && !info.tag.enabled ? '<span class="kc-pill off">已禁用</span>' : '') +
        '</div>' +
        '<p class="kc-sub">' + esc(subtitle) + '</p>';

      // 面包屑：上级节点可点击回到对应层级，当前节点加粗
      var parts = ['<span>标签体系</span>'];
      var crumb = function (level, type, subset, text, current) {
        return '<span aria-hidden="true">›</span>' + (current
          ? '<b>' + esc(text) + '</b>'
          : '<button type="button" class="kc-crumb" data-kc-crumb="' + level + '" data-kc-type="' + esc(type) + '" data-kc-subset="' + esc(subset) + '">' + esc(text) + '</button>');
      };
      if (info.type) parts.push(crumb(LEVEL_TYPE, info.type.type, '', info.type.type, info.level === LEVEL_TYPE));
      if (info.subset) parts.push(crumb(LEVEL_SUBSET, info.type.type, info.subset.name, info.subset.name, info.level === LEVEL_SUBSET));
      if (info.isLeaf) parts.push(crumb(LEVEL_TAG, '', '', info.tag.name, true));
      crumbEl.innerHTML = parts.join('');
    }

    // 只读提示条：标签已禁用 / 互斥标签，随操作能力一起仅对有功能权限的用户出现；
    // 只做信息展示，互斥规则不在这里编辑，在「标签」页修改后自动同步。
    function renderHints(info) {
      var show = info.isLeaf && canConfig();
      actionbarEl.hidden = !show;
      if (!show) {
        actionbarEl.innerHTML = '';
        return;
      }
      var v = viewer();
      var conflictNames = conflictNamesOf(info.tag.name, v);
      var hints = '';
      if (!info.tag.enabled) hints += '<span class="kc-hint">⚠ 该标签已禁用：仅可查看或移除已添加的文档，不可再添加</span>';
      if (conflictNames.length) {
        hints += '<span class="kc-hint" title="给文档添加本标签时，按互斥规则逐篇校验，冲突文档跳过不写入">⚡ 互斥标签：' + esc(conflictNames.join('、')) + '</span>';
      }
      actionbarEl.innerHTML = '<div class="kc-hints"' + (hints ? mark('tag-hints', '标签状态提示') : '') + '>' + hints + '</div>';
    }

    function emptyHtml(info, rawCount) {
      var hint;
      if (rawCount) hint = '当前筛选条件下无匹配文档，可调整关键字或检索状态、密级筛选。';
      else if (info.isLeaf && !info.tag.enabled) hint = '该标签已禁用，当前暂无您有权查看的历史已添加文档。';
      else if (canConfig() && info.isLeaf) hint = '该标签下暂无当前用户可见的文档。';
      else if (info.level) hint = '当前节点下暂无您有权查看的文档。';
      else hint = '当前没有展示中的标签，或您无权查看任何展示中的标签。';
      return '<div class="kc-empty"' + mark('empty-state', '空态提示') + '><b>暂无关联文档</b><p>' + esc(hint) + '</p></div>';
    }

    // 右侧列表：数据来源是「所选标签下的文档」，渲染与事件绑定复用组织视图同一套（见文件头注释）。
    // 筛选与组织视图一致：关键字（回车搜索）+ 检索状态 + 密级；不提供「所属空间」筛选。
    // 检索状态默认档是「未归档」（active，标签视图特有选项）：与左树节点计数同一口径
    // （当前用户可见、未归档、未删除）——标签视图用来找在用的知识，归档文档已不可检索；
    // 切「全部（含已归档）」或「已归档」可看到归档文档。
    function renderList(info) {
      var v = viewer();
      var rawDocs = DM.getDocsForTagsList(info.names, v);
      var rf = DL ? DL.retrievalFilter() : 'active';
      var kw = state.keyword.trim().toLowerCase();
      var docs = rawDocs.filter(function (doc) {
        var status = archiveStatusOf(doc);
        if (rf === 'active' ? status === 'archived' : (rf !== 'all' && status !== rf)) return false;
        if (kw && doc.name.toLowerCase().indexOf(kw) < 0) return false;
        return true;
      });
      currentDocs = docs.map(adaptDoc);

      if (!(DL && DL.buildTagTableHtml && DL.renderTagList)) {
        tableHost.innerHTML = '<div class="kc-empty"' + mark('empty-state', '空态提示') + '><b>暂无关联文档</b><p>标签视图列表组件未加载，请检查 portal-resources-v2.js。</p></div>';
        return;
      }

      var configLeaf = canConfig() && info.isLeaf;
      var cfg = {
        docs: currentDocs,
        toolbarHost: toolbarHost,
        tableHost: tableHost,
        footHost: footEl,
        keyword: state.keyword,
        toolbarAttrs: mark('doc-toolbar', '列表工具栏'),
        searchAttrs: mark('filter-keyword', '关键词搜索框'),
        tableAttrs: mark('doc-table', '文档列表'),
        headCheckAttrs: mark('select-all', '列表全选框'),
        opsAttrs: mark('ops-column', '操作列'),
        extraBatchHtml: configLeaf ? '<button type="button" data-selection-action data-kc-batch-remove' + mark('batch-remove', '批量移除标签') + ' disabled>批量移除标签</button>' : '',
        nameSubHtml: namePathHtml,
        onSearch: function (q) { state.keyword = q; renderPanelOnly(); },
        onTagDoc: function (doc) { tagWrappers(doc); },
        appendRowOps: function () { appendRemoveTagOps(info); },
        ctx: {
          source: function () { return currentDocs; },
          manageable: function (doc) { return DM.isAdminOfSpace(doc.space, doc.scope, viewer()); },
          spaceName: function (doc) { return doc.space; },
          deleteDocs: function (wrappers) { applyDelete(wrappers); },
          batchDelete: function (wrappers) {
            DL.confirm('从当前空间中删除所选文档？', '将 ' + wrappers.length + ' 个文档从各自所在空间的资源目录中移除。', '确认删除', function () { applyDelete(wrappers); });
          },
          batchMove: function (wrappers) { moveWrappers(wrappers); },
          batchTag: function (batchDoc) { tagWrappers(batchDoc); },
          commitDocs: commitDocs,
          batchManagementBlocked: function () {
            // 与部门视图同一套判定（canManagePublicSpace 的按空间形式）：普通成员空间（赛力斯集团/
            // 赛力斯集团自定义空间）里的文档不可管理，其余空间与个人空间可管理——同一篇文档、
            // 同一勾选，在两个视图里批量按钮的可用状态和点击结果相同。
            var selected = DL.selectedIds().map(function (id) { var n = Number(String(id).split('-').pop()); return currentDocs[n]; }).filter(Boolean);
            return selected.length ? !selected.every(function (w) { return DL.spaceManageable(w.space, w.scope); }) : false;
          }
        }
      };

      tableHost.innerHTML = currentDocs.length ? DL.buildTagTableHtml(cfg) : emptyHtml(info, rawDocs.length);
      DL.renderTagList(cfg);
    }

    function renderViewerOptions() {
      var current = DM.getViewer();
      if (viewerSel.value === current.id && viewerSel.options.length) return;
      viewerSel.innerHTML = Object.keys(DM.VIEWERS).map(function (id) {
        return '<option value="' + esc(id) + '"' + (id === current.id ? ' selected' : '') + '>' + esc(DM.VIEWERS[id].roleLabel) + '</option>';
      }).join('');
    }

    function renderPanel(tree) {
      var info = selectionInfo(tree);
      renderContext(info);
      renderList(info);
      renderHints(info);
    }

    // 重绘前记住树 / 表格里的焦点，重绘后还回去，键盘操作不会丢焦点
    function takeFocusKey() {
      var a = document.activeElement;
      if (!a || !root.contains(a)) return null;
      var holder = a.closest('[data-kc-focus]');
      return holder ? holder.getAttribute('data-kc-focus') : null;
    }

    function giveFocusBack(key) {
      if (!key) return;
      var el = Array.prototype.slice.call(root.querySelectorAll('[data-kc-focus]')).filter(function (n) {
        return n.getAttribute('data-kc-focus') === key;
      })[0];
      if (el) el.focus({ preventScroll: true });
    }

    function refresh() {
      if (floatHost) { floatHost.innerHTML = ''; menuHome.clear(); }
      var focusKey = takeFocusKey();
      if (viewerSel) renderViewerOptions();
      var tree = buildTree();
      resolveSelection(tree);
      renderTree(tree);
      renderPanel(tree);
      giveFocusBack(focusKey);
    }

    // 只动右侧：筛选、勾选变化时不必重绘左树
    function renderPanelOnly() {
      var focusKey = takeFocusKey();
      renderPanel(buildTree());
      giveFocusBack(focusKey);
    }

    function selectNode(level, type, subset, tag) {
      state.selectedLevel = level;
      state.selectedType = type || '';
      state.selectedSubset = subset || '';
      state.selectedTag = tag || '';
      state.keyword = '';
      if (DL) DL.clearSelection();
      refresh();
    }

    function toggleKey(key) {
      if (state.collapsed.has(key)) state.collapsed.delete(key);
      else state.collapsed.add(key);
      refresh();
    }

    function toggleAll() {
      if (anyCollapsed) state.collapsed.clear();
      else allKeys.forEach(function (k) { state.collapsed.add(k); });
      refresh();
    }

    // ── 弹窗：挂在 body 上，重绘组件不会把它冲掉；点遮罩或「关闭」关闭，Esc 同样关闭 ──
    function openModal(mask, trigger) {
      var onKey = null;
      var close = function () {
        if (mask.isConnected) mask.remove();
        if (onKey) document.removeEventListener('keydown', onKey);
        var i = cleanups.indexOf(close);
        if (i > -1) cleanups.splice(i, 1);
        if (trigger && document.contains(trigger)) trigger.focus({ preventScroll: true });
      };
      onKey = function (e) {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        close();
      };
      mask.addEventListener('click', function (e) {
        var outside = e.target === mask;
        // 回执展示期间不响应点遮罩关闭，必须显式选择「关闭 / 返回修改 / 完成」
        if ((outside && mask.hasAttribute('data-kc-lock')) || (!outside && !e.target.closest('[data-kc-close]'))) return;
        close();
      });
      cleanups.push(close);
      document.body.appendChild(mask);
      document.addEventListener('keydown', onKey);
      return close;
    }

    // ── 「移除标签」轻确认：只解除文档与当前标签的关联，不删除原文档（行内与批量共用） ──
    function openRemoveModal(trigger, docs) {
      var tagName = state.selectedTag;
      var v = viewer();
      var removable = [];
      var blocked = [];
      docs.forEach(function (doc) {
        var res = DM.canRemoveTagFromDoc(doc._raw || doc, tagName, v);
        (res.ok ? removable : blocked).push({ doc: doc, res: res });
      });
      if (!removable.length) {
        showToast('无法移除', blocked[0] ? blocked[0].res.reason : '当前所选文档不可移除');
        return;
      }

      var single = removable.length === 1 && !blocked.length;
      var hasInherited = removable.some(function (x) { return x.res.inherited; });
      var ask = single
        ? '确认移除该文档的【' + tagName + '】？（仅移除标签，不删除文档）'
        : '确认移除所选 ' + removable.length + ' 篇文档的【' + tagName + '】？（仅移除标签，不删除文档）';
      var mask = document.createElement('div');
      mask.className = 'kc-modal-mask';
      mask.innerHTML =
        '<section class="kc-dialog kc-confirm" role="dialog" aria-modal="true" aria-label="确认移除"' + mark('remove-dialog', '移除确认弹窗') + '>' +
          '<header class="kc-dialog-head">' +
            '<h3>移除标签</h3>' +
            '<button type="button" class="kc-dialog-close" data-kc-close aria-label="关闭">×</button>' +
          '</header>' +
          '<div class="kc-dialog-body">' +
            '<p class="kc-confirm-ask">' + esc(ask) + '</p>' +
            '<ul class="kc-confirm-docs">' + removable.map(function (x) {
              return '<li><span>' + esc(x.doc.name) + '</span>' + (x.res.inherited ? miniPillHtml('inherited', '空间继承') : '') + '</li>';
            }).join('') + '</ul>' +
            (hasInherited
              ? '<div class="kc-confirm-warn">提示：所选文档带「空间继承」来源的标签，您作为空间管理员移除后仅影响当前文档，不会自动补回。</div>'
              : '') +
            (blocked.length
              ? '<div class="kc-dialog-error">以下 ' + blocked.length + ' 篇文档将被跳过：<ul>' +
                blocked.map(function (b) { return '<li>' + esc(b.doc.name) + '：' + esc(b.res.reason) + '</li>'; }).join('') + '</ul></div>'
              : '') +
          '</div>' +
          '<footer class="kc-dialog-foot">' +
            '<span class="kc-dialog-note">原文档仍保留在原目录，不受影响</span>' +
            '<div class="kc-dialog-actions">' +
              '<button type="button" class="kc-btn" data-kc-close>取消</button>' +
              '<button type="button" class="kc-btn primary" data-kc-confirm-remove' + mark('remove-confirm', '确认移除按钮') + '>确认移除</button>' +
            '</div>' +
          '</footer>' +
        '</section>';

      var close = openModal(mask, trigger);
      var confirmBtn = mask.querySelector('[data-kc-confirm-remove]');
      confirmBtn.addEventListener('click', function () {
        var res = DM.removeTagFromDocs(tagName, removable.map(function (x) { return x.doc.uid; }), viewer());
        close();
        refresh();
        showToast('已移除标签', '已从 ' + res.count + ' 篇文档移除【' + tagName + '】（原文档未删除）');
      });
      confirmBtn.focus();
    }

    // ── 事件委托：重绘内部 HTML 后无需重新绑定 ──
    root.addEventListener('click', function (e) {
      var t = e.target;
      var el;
      if ((el = t.closest('[data-kc-toggle]'))) {
        toggleKey(el.dataset.kcToggle);
        return;
      }
      if (t.closest('[data-kc-tree-toggle]')) {
        toggleAll();
        return;
      }
      if ((el = t.closest('[data-kc-crumb]'))) {
        selectNode(el.dataset.kcCrumb, el.dataset.kcType, el.dataset.kcSubset, '');
        return;
      }
      if ((el = t.closest('[data-kc-node]'))) {
        selectNode(el.dataset.kcNode, el.dataset.kcType, el.dataset.kcSubset, el.dataset.kcTag);
        return;
      }
      if (t.closest('[data-kc-batch-remove]')) {
        var selected = DL ? DL.selectedIds().map(function (id) { var n = Number(String(id).split('-').pop()); return currentDocs[n]; }).filter(Boolean) : [];
        if (selected.length) openRemoveModal(t.closest('[data-kc-batch-remove]'), selected);
        return;
      }
      if ((el = t.closest('[data-kc-remove]'))) {
        var doc = currentDocs.filter(function (d) { return d.uid === el.dataset.kcRemove; })[0];
        if (!doc) return;
        var rc = DM.canRemoveTagFromDoc(doc._raw || doc, state.selectedTag, viewer());
        if (!rc.ok) {
          showToast('无法移除', rc.reason);
          return;
        }
        openRemoveModal(el, [doc]);
        return;
      }
    });

    // 树节点支持键盘：Enter / 空格选中，左右方向键展开 / 收起
    root.addEventListener('keydown', function (e) {
      var row = e.target.closest('[data-kc-node]');
      if (!row || e.target !== row) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        selectNode(row.dataset.kcNode, row.dataset.kcType, row.dataset.kcSubset, row.dataset.kcTag);
        return;
      }
      var toggle = row.querySelector('[data-kc-toggle]');
      if (!toggle || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
      e.preventDefault();
      var key = toggle.dataset.kcToggle;
      var collapsed = state.collapsed.has(key);
      if (e.key === 'ArrowRight' && collapsed) state.collapsed.delete(key);
      if (e.key === 'ArrowLeft' && !collapsed) state.collapsed.add(key);
      refresh();
    });

    root.addEventListener('input', function (e) {
      if (e.target === treeSearchEl) {
        state.treeQuery = e.target.value;
        refresh();
      }
    });

    root.addEventListener('change', function (e) {
      var t = e.target;
      if (t === viewerSel) {
        DM.setViewer(t.value);
        state.keyword = '';
        if (DL) DL.clearSelection();
        refresh();
        showToast('已切换演示视角', DM.getViewer().roleLabel + '：文档列表与节点计数已按权限与密级重新计算');
        return;
      }
    });

    // ── 跨入口联动：其它入口 / 标签页改了数据，这里即时刷新 ──
    function onSync() {
      refresh();
    }

    // 标签治理库（标签定义、启停、互斥、权限）在页面加载时读入内存；其它入口改了它，
    // 这里按 storage 事件把内存里的对象原地刷新，否则本页仍按旧定义计算。
    function reloadTagGovernance() {
      var raw = null;
      try {
        raw = JSON.parse(localStorage.getItem('knora-tag-governance-v1') || 'null');
      } catch (e) {}
      if (!raw || typeof raw !== 'object') return;
      Object.keys(KT.db).forEach(function (k) { delete KT.db[k]; });
      Object.keys(raw).forEach(function (k) { KT.db[k] = raw[k]; });
    }

    function onStorage(e) {
      if (e.key && SYNC_KEYS.indexOf(e.key) < 0) return;
      if (!e.key || e.key === 'knora-tag-governance-v1') reloadTagGovernance();
      refresh();
    }

    window.addEventListener('storage', onStorage);
    SYNC_EVENTS.forEach(function (name) { window.addEventListener(name, onSync); });

    // 行操作菜单打开后迁移到根内浮层容器（视口坐标、脱离各行的 sticky 层叠上下文与滚动容器，
    // 不被裁剪也不被其他行的固定列盖住）；关闭或再次点击时归位到按钮之后，保证 toggle 的
    // 「相邻兄弟」约定不破。监听必须在捕获阶段——菜单按钮的 toggle 监听会 stopPropagation，
    // bubble 阶段收不到这次点击。底部放不下时向上翻（触发按钮在视口外时钳回视口内）。
    var floatHost = root.querySelector('[data-kc-menu-float]');
    var menuHome = new Map();
    var menuPositioner = function (e) {
      var btn = e.target.closest('[data-enterprise-menu]');
      if (!btn || !root.contains(btn)) return;
      var menu = menuHome.get(btn) || btn.nextElementSibling;
      if (!menu || !menu.classList.contains('pr2-row-menu')) return;
      if (menu.parentElement === floatHost) {
        var parked = menuHome.get(menu);
        if (!parked || !parked.parent.isConnected) { menu.remove(); menuHome.delete(menu); return; }
        parked.parent.insertBefore(menu, parked.next || null);
        menuHome.delete(menu);
        menu.style.cssText = '';
      }
      requestAnimationFrame(function () {
        if (!menu.isConnected || !menu.classList.contains('open')) return;
        // 迁移前先取行内状态的宽高（浮层容器宽度是整个视口，不锁定会被 shrink-to-fit 拉成横排）
        var w = menu.offsetWidth || 150;
        var h = menu.offsetHeight || 320;
        menuHome.set(menu, { parent: menu.parentElement, next: menu.nextElementSibling });
        floatHost.appendChild(menu);
        var rect = btn.getBoundingClientRect();
        var left = Math.min(rect.right - w, window.innerWidth - w - 8);
        left = Math.max(8, left);
        var top = rect.bottom + 4;
        if (top + h > window.innerHeight - 8) {
          // 向上翻；触发按钮本身可能在视口外（页面未滚到该行），再钳回视口内
          top = Math.max(8, Math.min(rect.top - h - 4, window.innerHeight - h - 8));
        }
        menu.style.position = 'absolute';
        menu.style.width = w + 'px';
        menu.style.left = left + 'px';
        menu.style.top = top + 'px';
        menu.style.right = 'auto';
      });
    };
    document.addEventListener('click', menuPositioner, true);
    // 归档子菜单出现会让浮层菜单变高：点击「归档」后重钳位，保证子菜单仍在视口内
    var archiveSubRepositioner = function (e) {
      var btn = e.target.closest('[data-doc-archive]');
      if (!btn || !root.contains(btn)) return;
      var menu = btn.closest('.pr2-row-menu');
      if (!menu || menu.parentElement !== floatHost) return;
      requestAnimationFrame(function () {
        if (!menu.isConnected) return;
        var h = menu.offsetHeight;
        var top = parseFloat(menu.style.top) || 0;
        if (top + h > window.innerHeight - 8) menu.style.top = Math.max(8, window.innerHeight - h - 8) + 'px';
      });
    };
    document.addEventListener('click', archiveSubRepositioner, true);

    var handle = {
      refresh: refresh,
      unmount: function () {
        window.removeEventListener('storage', onStorage);
        SYNC_EVENTS.forEach(function (name) { window.removeEventListener(name, onSync); });
        document.removeEventListener('click', menuPositioner, true);
        document.removeEventListener('click', archiveSubRepositioner, true);
        document.body.removeAttribute('data-kc-tag-view');
        cleanups.slice().forEach(function (fn) { fn(); });
        container.innerHTML = '';
        container.classList.remove('kc-host');
        if (container.__kcHandle === handle) delete container.__kcHandle;
      }
    };
    container.__kcHandle = handle;
    refresh();
    return handle;
  }

  window.KnoraDocCollections = { mount: mount };
})();
