/* 知识文档合集（1218）：复用标签体系逻辑聚合跨空间文档的「左树右表」共享组件，外加两个页面入口。
 *
 * 共享组件：KnoraDocCollections.mount(container, { mode, pagePrefix, state })
 *   mode        'manage' 配置态（「标签」页）：选中具体标签后开放「+ 新增关联知识」与「移出」；
 *               'view'   使用态（「工作台」页）：纯只读，写操作完全不渲染，且固定按空间管理员
 *                        （陈宇）视角计算数据与可见性，不提供演示视角切换。
 *   pagePrefix  生成 data-prd 用（格式「页面.元素」），如 'portal-tags'、'portal-mine'。
 *   state       可选；页面入口传入同一个对象，卸载重挂后保留选中节点与筛选。
 *   返回 { unmount, refresh }。
 *
 * 入口一 portal-tags.html：页面级 Tab「标签管理 | 知识文档合集」，默认停在「标签管理」；
 *   原标签管理的两层左树与右侧标签列表保持原样，合集挂在独立容器里，互不覆写。
 * 入口二 portal-mine.html：工作台顶部 Tab「知识文档合集」，排在「我的常用操作」之后，只读。
 *
 * 跨入口联动：配置态新增/移出会写 localStorage 并派发 knora:doc-collections-changed；
 *   使用态监听 storage 与该事件后即时刷新关联文档与左树计数。
 *
 * 边界：合集只维护标签与文档的关联关系。标签本身的属性、可见范围权限与互斥规则统一在
 *   「标签管理」页签维护，所以左树在两种模式下都只用于点击浏览，操作栏也没有标签权限 /
 *   互斥配置入口；右侧的禁用与「⚡ 互斥标签」提示条是只读信息，规则变更经 storage 与
 *   knora:tag-policy 等事件同步后刷新。
 */
(function () {
  'use strict';

  var LEVEL_TYPE = '标签类型';
  var LEVEL_SUBSET = '标签子集';
  var LEVEL_TAG = '标签';
  var COLLECTIONS_TAB = 'collections';
  var UNGROUPED = '未分组'; // 标签没有子集时在树里的归组名
  // 改动后会影响合集展示的 localStorage 键：其它入口或标签页写入后，这里收到 storage 事件即刷新
  var SYNC_KEYS = [
    'knora:doc-management-batch1:v1',
    'knora-tag-governance-v1',
    'knora:doc-security-level:v1',
    'knora:document-retrieval-archive:v1'
  ];
  var SYNC_EVENTS = ['knora:doc-collections-changed', 'knora:tags-mutated', 'knora:tag-policy', 'knora:doc-renamed'];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  // data-prd 第一段：页面名，小写字母、数字、短横线
  function normalizePrefix(prefix) {
    var p = String(prefix || '').trim().toLowerCase();
    return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(p) ? p : 'collections';
  }

  function unique(list) {
    var out = [];
    list.forEach(function (x) {
      if (x && out.indexOf(x) < 0) out.push(x);
    });
    return out;
  }

  function last(list) {
    return list.length ? list[list.length - 1] : null;
  }

  function levelBadgeHtml(level) {
    var map = { public: ['public', '公开'], normal: ['normal', '普通'], secret: ['secret', '🔒 秘密'] };
    var item = map[level] || map.normal;
    return '<span class="kc-lv kc-lv-' + item[0] + '">' + item[1] + '</span>';
  }

  function docIconHtml(doc) {
    if (doc.isOnlineDoc || doc.type === '在线文档') return '<i class="kc-doc-icon online">文</i>';
    if (doc.type === 'PDF') return '<i class="kc-doc-icon pdf">P</i>';
    if (doc.type === 'XLSX' || doc.type === 'XLS') return '<i class="kc-doc-icon xlsx">X</i>';
    if (doc.type === 'PPTX' || doc.type === 'PPT') return '<i class="kc-doc-icon ppt">S</i>';
    return '<i class="kc-doc-icon">W</i>';
  }

  // 点击文档名称 / 「预览」：新开窗口打开文档详情
  function previewUrl(doc) {
    return 'portal-document-detail.html?doc=' + encodeURIComponent(doc.docId || 'doc-risk') +
      '&docName=' + encodeURIComponent(doc.name) +
      '&docOwner=' + encodeURIComponent(doc.owner || '陈宇') +
      '&docKind=' + encodeURIComponent(doc.type || 'DOCX') +
      '&versionManage=0';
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

  // 「所属空间」单元格：只展示「父级空间 / 所属空间」，顶级空间只显示自身，不在列表里拼完整路径；
  // 完整路径（含目录）放在 title 里，悬停可看。
  function spaceCellHtml(doc, spaceIndex) {
    var full = doc.path || doc.space || '';
    var node = spaceIndex[doc.space];
    var text;
    if (node) {
      text = node.parent ? node.parent + ' / ' + node.label : node.label;
    } else {
      // 空间不在树里：退回按文档路径取最后两级（去掉末尾的目录），对不上就只显示空间名
      var segs = String(full).split(' / ').filter(Boolean);
      if (doc.folder && last(segs) === doc.folder) segs.pop();
      text = segs.length > 1 && last(segs) === doc.space ? segs[segs.length - 2] + ' / ' + doc.space : (doc.space || full || '—');
    }
    return '<td class="kc-space-cell" title="' + esc(full) + '">' + esc(text) + '</td>';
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
    var mode = opts.mode === 'manage' ? 'manage' : 'view';
    var isManage = mode === 'manage';
    var prefix = normalizePrefix(opts.pagePrefix);
    // 给元素打 data-prd / data-prd-name：同一页面内唯一，格式「页面.元素」
    var mark = function (suffix, name) {
      return ' data-prd="' + prefix + '.' + suffix + '" data-prd-name="' + name + '"';
    };

    container.classList.add('kc-host');
    if (!DM || !KT || !KT.db) {
      container.innerHTML = '<div class="kc kc-unavailable">知识文档合集依赖标签体系与文档数据模块，当前页面未加载，暂不可用。</div>';
      return null;
    }

    // 演示用的标签治理默认值（禁用标签、互斥规则）；幂等
    if (typeof DM.ensureTagGovernanceDefaults === 'function') DM.ensureTagGovernanceDefaults();

    // 右侧「所属空间」列按它推导父级空间
    var spaceIndex = buildSpaceIndex(DM.SPACE_TREE);

    // ── 状态：由页面入口持有，卸载重挂后仍在 ──
    var state = opts.state || {};
    state.checked = state.checked instanceof Set ? state.checked : new Set();
    state.collapsed = state.collapsed instanceof Set ? state.collapsed : new Set();
    [
      ['treeQuery', ''],
      ['keyword', ''],
      ['spaceFilter', 'all'],
      ['selectedLevel', LEVEL_TAG],
      ['selectedType', ''],
      ['selectedSubset', ''],
      ['selectedTag', '']
    ].forEach(function (pair) {
      if (state[pair[0]] === undefined) state[pair[0]] = pair[1];
    });

    // ── 静态骨架：输入类控件只建一次，后续只重绘树、操作栏、表格与统计 ──
    container.innerHTML =
      '<div class="kc kc-' + mode + '" data-kc-root' + mark('collections', '知识文档合集') + '>' +
        '<header class="kc-topbar">' +
          '<div class="kc-topbar-text">' +
            '<b class="kc-topbar-title">知识文档合集</b>' +
            '<span class="kc-mode-pill">' + (isManage ? '配置态' : '使用态 · 只读') + '</span>' +
            '<span class="kc-topbar-sub">' + (isManage
              ? '复用「标签类型 → 标签子集 → 标签」聚合跨空间文档，不复制文件、不移动原目录'
              : '按标签浏览当前用户可见的知识文档，仅支持查看与预览') + '</span>' +
          '</div>' +
          // 唯一一行头部：左树原「标签体系」头部行并入顶栏右侧；配置态在最后保留演示视角切换
          '<div class="kc-topbar-tools">' +
            '<span class="kc-tree-stat"><b>标签体系</b><span class="kc-panel-sub" data-kc-tree-summary></span></span>' +
            '<button type="button" class="kc-link-btn" data-kc-tree-toggle' + mark('tree-toggle', '展开收起全部') + '>收起全部</button>' +
            (isManage
              ? '<label class="kc-viewer">' +
                '<span>演示视角</span>' +
                '<select class="kc-select kc-viewer-select" data-kc-viewer aria-label="演示视角切换"' + mark('viewer-switch', '演示视角切换') + '></select>' +
                '</label>'
              : '') +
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
            (isManage ? '<div class="kc-actionbar" data-kc-actionbar hidden></div>' : '') +
            '<div class="kc-filterbar">' +
              '<input type="search" class="kc-select kc-filter-keyword" data-kc-filter-keyword placeholder="搜索文档名称、路径或责任人" aria-label="按关键词筛选"' + mark('filter-keyword', '关键词筛选框') + '>' +
              '<select class="kc-select" data-kc-filter-space aria-label="按所属空间筛选"' + mark('filter-space', '空间筛选') + '></select>' +
              '<button type="button" class="kc-btn" data-kc-filter-reset' + mark('filter-reset', '重置按钮') + '>重置</button>' +
              '<span class="kc-filter-note">默认不展示已归档与已删除文档' + (isManage ? ' · 复选框预留「按标签批量更新」入口' : '') + '</span>' +
            '</div>' +
            '<div class="kc-table-host" data-kc-table-host></div>' +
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
    var actionbarEl = root.querySelector('[data-kc-actionbar]');
    var keywordEl = root.querySelector('[data-kc-filter-keyword]');
    var spaceEl = root.querySelector('[data-kc-filter-space]');
    var tableHost = root.querySelector('[data-kc-table-host]');
    var footEl = root.querySelector('[data-kc-foot]');
    var viewerSel = root.querySelector('[data-kc-viewer]');

    treeSearchEl.value = state.treeQuery;
    keywordEl.value = state.keyword;

    var currentDocs = [];     // 右侧当前展示（筛选后）的文档
    var allKeys = [];         // 可折叠节点的 key，供「展开/收起全部」使用
    var anyCollapsed = false;
    var cleanups = [];        // 未关闭弹窗的清理函数，卸载时统一执行

    // 使用态不再提供演示视角切换：固定按空间管理员（陈宇）计算可见性，配置态仍跟随全局切换
    var fixedViewer = isManage ? null : DM.getViewer('chenyu');
    function viewer() {
      return fixedViewer || DM.getViewer();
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

    // 三层树数据：标签类型 → 标签子集 → 具体标签，只含当前视角有权查看的节点
    function buildTree() {
      var v = viewer();
      var all = KT.db.tags || [];
      var types = unique((Array.isArray(KT.db.types) ? KT.db.types : []).concat(all.map(function (t) { return t.type; })))
        .filter(function (type) { return canSee(LEVEL_TYPE, type, v); });
      return types.map(function (type) {
        // 子集为空的标签归入「未分组」：无论数据怎样，标签都不会从树里悄悄消失
        var tags = all.filter(function (t) { return t.type === type && canSee(LEVEL_TAG, t.name, v); })
          .map(function (t) { return t.subset ? t : Object.assign({}, t, { subset: UNGROUPED }); });
        var subsets = unique((Array.isArray(KT.db.subsets) ? KT.db.subsets : []).filter(function (s) { return s.type === type; }).map(function (s) { return s.name; })
          .concat(tags.map(function (t) { return t.subset; })))
          .filter(function (name) { return canSee(LEVEL_SUBSET, name, v); })
          .map(function (name) {
            return { name: name, tags: tags.filter(function (t) { return t.subset === name; }) };
          });
        return { type: type, tags: tags, subsets: subsets };
      });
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

      treeEl.innerHTML = html || '<div class="kc-tree-empty">' + (query ? '未找到匹配的标签节点' : '当前视角下暂无可查看的标签') + '</div>';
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
      if (info.isLeaf && isManage) {
        subtitle = info.tag.enabled
          ? '展示「' + info.title + '」关联的当前用户可见文档，可新增关联知识或移出（已按文档权限与密级过滤）。'
          : '展示「' + info.title + '」的历史关联文档（仅当前用户可见）；标签已禁用，不可新增关联知识。';
      } else if (info.isLeaf) {
        subtitle = '展示「' + info.title + '」关联的当前用户可见文档（已按文档权限与密级过滤），仅支持浏览、筛选与预览。';
      } else {
        subtitle = '去重聚合展示「' + info.title + '」下全部子标签关联的当前用户可见文档；' +
          (isManage ? '仅支持浏览、筛选与预览，选择左侧具体标签后可新增关联或移出。' : '选择左侧具体标签可查看单一标签下的文档。');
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

    function rowHtml(doc, info, editable) {
      var v = viewer();
      var checked = state.checked.has(doc.uid);
      var pills = '';
      if (info.isLeaf && (doc.inheritedTags || []).indexOf(info.tag.name) > -1) {
        pills += miniPillHtml('inherited', '空间继承', '该标签来源于文档所在空间的自动继承规则');
      }
      if (doc.sourceType === '飞书同步') pills += miniPillHtml('feishu', '飞书同步');
      if (!info.isLeaf) {
        // 类型 / 子集视角：行内带出命中的标签
        (doc.tags || []).forEach(function (t) {
          if (info.names.indexOf(t) > -1) pills += miniPillHtml('tag', '#' + esc(t));
        });
      }

      var ops = '<a href="' + esc(previewUrl(doc)) + '" target="_blank" rel="noopener" title="新开窗口预览文档">预览</a>';
      if (editable) {
        var rc = DM.canRemoveTagFromDoc(doc, info.tag.name, v);
        // 无权移出（含普通成员遇到空间继承标签）：置灰并带原因提示，点击只提示不执行
        ops += rc.ok
          ? '<button type="button" class="kc-row-btn remove" data-kc-remove="' + esc(doc.uid) + '"' +
            (rc.inherited ? ' title="空间继承标签：移出仅影响当前文档，不会自动补回"' : '') + '>移出</button>'
          : '<button type="button" class="kc-row-btn remove is-locked" data-kc-remove="' + esc(doc.uid) + '" aria-disabled="true" title="' + esc(rc.reason) + '">移出</button>';
      }

      return '<tr class="' + (checked ? 'selected' : '') + '" data-kc-doc="' + esc(doc.uid) + '">' +
        (editable
          ? '<td class="kc-col-check"><input type="checkbox" data-kc-check="' + esc(doc.uid) + '" data-kc-focus="check:' + esc(doc.uid) + '"' + (checked ? ' checked' : '') +
            ' aria-label="选择 ' + esc(doc.name) + '"></td>'
          : '') +
        '<td><div class="kc-doc-cell">' + docIconHtml(doc) +
          '<div><a class="kc-doc-link" href="' + esc(previewUrl(doc)) + '" target="_blank" rel="noopener" title="新开窗口预览文档">' + esc(doc.name) + '</a>' +
          (pills ? '<div class="kc-doc-meta">' + pills + '</div>' : '') + '</div>' +
        '</div></td>' +
        spaceCellHtml(doc, spaceIndex) +
        '<td class="kc-col-owner">' + esc(doc.owner || '—') + '</td>' +
        '<td class="kc-col-time kc-time-cell">' + esc(doc.updated || '—') + '</td>' +
        '<td><div class="kc-row-ops">' + ops + '</div></td>' +
      '</tr>';
    }

    // 操作栏：只有配置态 + 具体标签才渲染；类型 / 子集与使用态下连 DOM 都不存在。
    // 左侧仅「新增关联知识」「批量移出」，右侧是只读提示条（禁用 / 互斥标签）；
    // 标签权限与互斥规则不在这里配置，统一到「标签管理」页签维护。
    function renderActionbar(info) {
      var show = info.isLeaf;
      actionbarEl.hidden = !show;
      if (!show) {
        actionbarEl.innerHTML = '';
        return;
      }
      var v = viewer();
      var tag = info.tag;
      var addTitle = !tag.enabled ? '标签已禁用，不可新增关联知识' : (!canSee(LEVEL_TAG, tag.name, v) ? '当前视角无该标签的使用权限' : '');
      var conflictNames = conflictNamesOf(tag.name, v);
      var checked = currentDocs.filter(function (d) { return state.checked.has(d.uid); });
      var hints = '';
      if (!tag.enabled) hints += '<span class="kc-hint">⚠ 该标签已禁用：仅可查看或移出历史关联文档，不可新增关联</span>';
      if (conflictNames.length) {
        hints += '<span class="kc-hint" title="给文档关联本标签时，按互斥规则逐篇校验，冲突文档跳过不写入">⚡ 互斥标签：' + esc(conflictNames.join('、')) + '</span>';
      }
      actionbarEl.innerHTML =
        '<div class="kc-actions">' +
          '<button type="button" class="kc-btn primary" data-kc-add' + mark('add-knowledge', '新增关联知识') +
            (addTitle ? ' disabled title="' + esc(addTitle) + '"' : '') + '>＋ 新增关联知识</button>' +
          '<button type="button" class="kc-btn danger" data-kc-batch-remove' + mark('batch-remove', '批量移出') +
            (checked.length ? '' : ' disabled title="请先勾选需要移出的关联文档"') + '>批量移出（' + checked.length + '）</button>' +
        '</div>' +
        '<div class="kc-hints"' + (hints ? mark('tag-hints', '标签状态提示') : '') + '>' + hints + '</div>';
    }

    function emptyHtml(info, rawCount) {
      var hint;
      if (rawCount) hint = '当前筛选条件下无匹配文档，可调整关键词或所属空间筛选。';
      else if (info.isLeaf && !info.tag.enabled) hint = '该标签已禁用，当前暂无您有权查看的历史关联文档。';
      else if (isManage && info.isLeaf) hint = '该标签下暂无当前用户可见的关联文档，可点击「＋ 新增关联知识」批量打标。';
      else if (info.level) hint = '当前节点下暂无您有权查看的关联文档。';
      else hint = '当前视角下暂无可查看的标签体系。';
      return '<div class="kc-empty"' + mark('empty-state', '空态提示') + '><b>暂无关联知识</b><p>' + esc(hint) + '</p>' +
        (rawCount ? '<button type="button" class="kc-link-btn" data-kc-filter-reset>清除筛选</button>' : '') + '</div>';
    }

    function renderList(info) {
      var v = viewer();
      var rawDocs = DM.getVisibleDocsForTags(info.names, v);

      // 所属空间选项跟随当前节点下可见文档
      var spaces = unique(rawDocs.map(function (d) { return d.space; }));
      if (state.spaceFilter !== 'all' && spaces.indexOf(state.spaceFilter) < 0) state.spaceFilter = 'all';
      spaceEl.innerHTML = '<option value="all">全部空间</option>' + spaces.map(function (sp) {
        return '<option value="' + esc(sp) + '"' + (state.spaceFilter === sp ? ' selected' : '') + '>' + esc(sp) + '</option>';
      }).join('');

      var kw = state.keyword.trim().toLowerCase();
      var docs = rawDocs.filter(function (doc) {
        if (state.spaceFilter !== 'all' && doc.space !== state.spaceFilter) return false;
        if (kw && (doc.name + ' ' + (doc.path || '') + ' ' + (doc.owner || '')).toLowerCase().indexOf(kw) < 0) return false;
        return true;
      });

      // 勾选只保留当前仍展示的文档
      var shown = {};
      docs.forEach(function (d) { shown[d.uid] = true; });
      Array.from(state.checked).forEach(function (uid) {
        if (!shown[uid]) state.checked.delete(uid);
      });
      currentDocs = docs;

      var editable = isManage && info.isLeaf;
      if (!docs.length) {
        tableHost.innerHTML = emptyHtml(info, rawDocs.length);
      } else {
        var allChecked = docs.every(function (d) { return state.checked.has(d.uid); });
        tableHost.innerHTML =
          '<div class="kc-table-wrap"' + mark('doc-table', '文档列表') + '>' +
            '<table class="kc-table">' +
              '<thead><tr>' +
                (editable
                  ? '<th class="kc-col-check"><input type="checkbox" data-kc-select-all data-kc-focus="check:*"' + (allChecked ? ' checked' : '') + ' aria-label="全选当前列表"' + mark('select-all', '列表全选框') + '></th>'
                  : '') +
                '<th>文档名称</th>' +
                '<th>所属空间</th>' +
                '<th class="kc-col-owner">知识责任人</th>' +
                '<th class="kc-col-time">更新时间</th>' +
                '<th' + mark('ops-column', '操作列') + '>操作</th>' +
              '</tr></thead>' +
              '<tbody>' + docs.map(function (doc) { return rowHtml(doc, info, editable); }).join('') + '</tbody>' +
            '</table>' +
          '</div>';
      }

      var left = '共 <b>' + docs.length + '</b> 篇可见关联文档' + (info.isLeaf ? '' : '（已按文档去重聚合）');
      if (editable) {
        var checked = docs.filter(function (d) { return state.checked.has(d.uid); });
        var locked = checked.filter(function (d) { return !DM.canRemoveTagFromDoc(d, info.tag.name, v).ok; }).length;
        left += ' · 已选择 <b>' + checked.length + '</b> 篇' + (locked ? '（其中 ' + locked + ' 篇不可移出）' : '');
      }
      footEl.innerHTML = '<span>' + left + '</span>' +
        (isManage ? '<span>当前视角：' + esc(v.roleLabel) + '</span>' : '');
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
      if (actionbarEl) renderActionbar(info);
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
      state.checked.clear();
      state.spaceFilter = 'all';
      refresh();
    }

    function resetFilters() {
      state.keyword = '';
      state.spaceFilter = 'all';
      keywordEl.value = '';
      renderPanelOnly();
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
        // 回执展示期间不响应点遮罩关闭，必须显式选择「关闭 / 返回 / 保留其余」
        if ((outside && mask.hasAttribute('data-kc-lock')) || (!outside && !e.target.closest('[data-kc-close]'))) return;
        close();
      });
      cleanups.push(close);
      document.body.appendChild(mask);
      document.addEventListener('keydown', onKey);
      return close;
    }

    // ── 「+ 新增关联知识」：左侧按空间/目录浏览，右侧搜索多选；提交后按「部分成功」回执 ──
    function openAddModal(trigger) {
      var tagName = state.selectedTag;
      var v = viewer();
      var selected = new Set();
      var scope = { space: 'all', folder: '' };
      var query = '';
      var conflictNames = conflictNamesOf(tagName, v);
      // 候选 = 当前视角可见的文档；飞书同步只读文档不纳入。
      // 每次重绘都从数据层现取：提交成功后回到选择器，刚写入的文档要立刻显示为「已关联」。
      function candidates() {
        v = viewer();
        return DM.getVisibleDocs(v).filter(function (d) { return d.sourceType !== '飞书同步'; });
      }

      var mask = document.createElement('div');
      mask.className = 'kc-modal-mask';
      mask.innerHTML =
        '<section class="kc-dialog kc-picker" role="dialog" aria-modal="true" aria-label="新增关联知识"' + mark('add-dialog', '新增关联弹窗') + '>' +
          '<header class="kc-dialog-head">' +
            '<div>' +
              '<h3>新增关联知识 → <span class="kc-dialog-target">#' + esc(tagName) + '</span></h3>' +
              '<p>跨空间搜索或按目录选择有权编辑的文档，批量打上当前标签（不移动原文档位置）' +
              (conflictNames.length ? '<b class="kc-text-warn"> · 互斥标签：' + esc(conflictNames.join('、')) + '</b>' : '') + '</p>' +
            '</div>' +
            '<button type="button" class="kc-dialog-close" data-kc-close aria-label="关闭">×</button>' +
          '</header>' +
          '<div class="kc-picker-body" data-kc-picker-body>' +
            '<aside class="kc-picker-spaces"' + mark('picker-spaces', '空间目录浏览') + '></aside>' +
            '<div class="kc-picker-main">' +
              '<div class="kc-picker-toolbar">' +
                '<input type="search" class="kc-select" data-kc-picker-search placeholder="输入文档名称关键字搜索" aria-label="搜索候选文档"' + mark('picker-search', '候选搜索框') + '>' +
                '<span class="kc-picker-scope" data-kc-picker-scope>全部空间</span>' +
              '</div>' +
              '<div class="kc-picker-items"' + mark('picker-list', '候选文档列表') + '></div>' +
            '</div>' +
          '</div>' +
          '<div class="kc-receipt-host" data-kc-receipt-host hidden></div>' +
          '<p class="kc-dialog-error" data-kc-picker-error role="alert" hidden></p>' +
          '<footer class="kc-dialog-foot">' +
            '<span class="kc-dialog-note" data-kc-picker-note>已自动过滤无查看权限、已归档/已删除及飞书只读文档；已关联文档不可重复勾选</span>' +
            '<div class="kc-dialog-actions" data-kc-picker-actions>' +
              '<button type="button" class="kc-btn" data-kc-close>取消</button>' +
              '<button type="button" class="kc-btn primary" data-kc-picker-submit disabled' + mark('picker-submit', '确认关联按钮') + '>确认关联（0）</button>' +
            '</div>' +
            '<div class="kc-dialog-actions" data-kc-receipt-actions hidden></div>' +
          '</footer>' +
        '</section>';

      var bodyEl = mask.querySelector('[data-kc-picker-body]');
      var spacesEl = mask.querySelector('.kc-picker-spaces');
      var scopeEl = mask.querySelector('[data-kc-picker-scope]');
      var searchEl = mask.querySelector('[data-kc-picker-search]');
      var itemsEl = mask.querySelector('.kc-picker-items');
      var errorEl = mask.querySelector('[data-kc-picker-error]');
      var receiptHost = mask.querySelector('[data-kc-receipt-host]');
      var pickerActions = mask.querySelector('[data-kc-picker-actions]');
      var receiptActions = mask.querySelector('[data-kc-receipt-actions]');
      var submitBtn = mask.querySelector('[data-kc-picker-submit]');
      var noteEl = mask.querySelector('[data-kc-picker-note]');

      function renderSpaces() {
        var list = candidates();
        var html = '<h4>按空间 / 目录浏览</h4>' +
          '<button type="button" class="kc-space-btn' + (scope.space === 'all' ? ' active' : '') + '" data-kc-scope="all" data-kc-folder="">' +
            '<span>全部可见空间</span><small>' + list.length + '</small></button>';
        var group = '';
        var walk = function (nodes, depth) {
          nodes.forEach(function (n) {
            var count = list.filter(function (d) { return d.space === n.id; }).length;
            if (!count) return;
            if (!depth && n.scope !== group) {
              group = n.scope;
              html += '<div class="kc-space-group">' + (n.scope === 'personal' ? '个人空间' : '公共空间') + '</div>';
            }
            html += '<button type="button" class="kc-space-btn kc-depth-' + depth + (scope.space === n.id && !scope.folder ? ' active' : '') +
              '" data-kc-scope="' + esc(n.id) + '" data-kc-folder=""><span>' + esc(n.label) + '</span><small>' + count + '</small></button>';
            unique(list.filter(function (d) { return d.space === n.id; }).map(function (d) { return d.folder; })).forEach(function (f) {
              var inFolder = list.filter(function (d) { return d.space === n.id && d.folder === f; }).length;
              html += '<button type="button" class="kc-space-btn kc-depth-' + (depth + 1) + (scope.space === n.id && scope.folder === f ? ' active' : '') +
                '" data-kc-scope="' + esc(n.id) + '" data-kc-folder="' + esc(f) + '"><span>📁 ' + esc(f) + '</span><small>' + inFolder + '</small></button>';
            });
            if (n.children) walk(n.children, depth + 1);
          });
        };
        walk(DM.SPACE_TREE || [], 0);
        spacesEl.innerHTML = html;
      }

      function renderCandidates() {
        scopeEl.textContent = scope.space === 'all' ? '全部空间' : (scope.folder ? scope.space + ' / ' + scope.folder : scope.space);
        v = DM.getViewer();
        var q = query.trim().toLowerCase();
        var list = candidates().filter(function (d) {
          if (scope.space !== 'all' && d.space !== scope.space) return false;
          if (scope.folder && d.folder !== scope.folder) return false;
          if (q && (d.name + ' ' + (d.path || '') + ' ' + (d.tags || []).join(' ')).toLowerCase().indexOf(q) < 0) return false;
          return true;
        });
        if (!list.length) {
          itemsEl.innerHTML = '<div class="kc-picker-empty">暂无符合条件的文档<p>请切换左侧空间目录或调整搜索关键字</p></div>';
          return;
        }
        itemsEl.innerHTML = list.map(function (doc) {
          var linked = (doc.tags || []).indexOf(tagName) > -1;
          var edit = DM.checkDocTagEdit(doc, v);
          var conflicts = linked ? [] : DM.findConflictsForAdd(doc, tagName);
          // 已关联、无编辑权限：置灰不可勾选；含互斥标签：可选，提交时逐篇校验
          var locked = linked || !edit.ok;
          return '<label class="kc-pick' + (locked ? ' is-locked' : '') + (conflicts.length ? ' has-conflict' : '') + '"' +
            (locked ? ' title="' + esc(linked ? '该文档已关联当前标签，不可重复勾选' : edit.reason) + '"' : '') + '>' +
            '<input type="checkbox" data-kc-pick="' + esc(doc.uid) + '"' + (linked || selected.has(doc.uid) ? ' checked' : '') + (locked ? ' disabled' : '') + '>' +
            '<span class="kc-pick-main">' +
              '<span class="kc-pick-head"><b>' + esc(doc.name) + '</b>' + levelBadgeHtml(DM.getDocLevel(doc)) +
                (linked ? '<span class="kc-pick-badge linked">已关联</span>' : '') +
                (!linked && !edit.ok ? '<span class="kc-pick-badge no-edit">无编辑权限</span>' : '') +
                (conflicts.length ? '<span class="kc-pick-badge conflict">含互斥标签：' + esc(conflicts.join('、')) + '</span>' : '') +
              '</span>' +
              '<span class="kc-pick-sub">' +
                '<span>' + esc(doc.path || doc.space) + '</span>' +
                '<span>责任人：' + esc(doc.owner || '—') + '</span>' +
                '<span>已有标签：' + ((doc.tags || []).length ? esc((doc.tags || []).join('、')) : '暂无') + '</span>' +
              '</span>' +
            '</span>' +
          '</label>';
        }).join('');
      }

      function updateSubmit() {
        submitBtn.disabled = !selected.size;
        submitBtn.textContent = '确认关联（' + selected.size + '）';
      }

      var lastReceipt = null; // 最近一次提交回执，供「取消冲突项并保留其余」使用

      // 回执：成功 N 条 / 跳过 M 条，逐条列出冲突文档名、原因与冲突标签
      function showReceipt(res) {
        var added = res.addedDocs || [];
        var skipped = res.skippedDocs || [];
        var partial = added.length > 0;
        receiptHost.innerHTML =
          '<div class="kc-receipt"' + mark('add-receipt', '关联结果回执') + ' role="region" aria-label="关联结果回执" tabindex="-1">' +
            '<div class="kc-receipt-head">' +
              '<span class="kc-receipt-icon' + (partial ? '' : ' all-skip') + '" aria-hidden="true">' + (partial ? '!' : '×') + '</span>' +
              '<div>' +
                '<b>' + (partial
                  ? '部分成功：成功 ' + added.length + ' 条 / 跳过 ' + skipped.length + ' 条'
                  : '全部跳过：成功 0 条 / 跳过 ' + skipped.length + ' 条') + '</b>' +
                '<p>' + (partial
                  ? '无冲突文档已正常写入标签；命中互斥或无编辑权限的文档已跳过，未覆盖原标签。'
                  : '所选文档均未通过校验，未修改任何原标签。') + '</p>' +
              '</div>' +
            '</div>' +
            (added.length
              ? '<section class="kc-receipt-sec ok"><h5>已成功关联（' + added.length + '）</h5><ul>' +
                added.map(function (d) {
                  return '<li><b>' + esc(d.name) + '</b><small>已打上【' + esc(tagName) + '】</small></li>';
                }).join('') + '</ul></section>'
              : '') +
            '<section class="kc-receipt-sec skip"><h5>已跳过（' + skipped.length + '）</h5><ul>' +
              skipped.map(function (d) {
                return '<li><b>' + esc(d.name || '（文档不存在）') + '</b>' +
                  '<div class="kc-receipt-reason">原因：' + esc(d.reason) + '</div>' +
                  (d.conflictTags && d.conflictTags.length
                    ? '<div class="kc-receipt-tags">冲突标签：' + d.conflictTags.map(function (t) { return miniPillHtml('tag', '#' + esc(t)); }).join('') + '</div>'
                    : '') +
                '</li>';
              }).join('') + '</ul></section>' +
          '</div>';
        bodyEl.hidden = true;
        receiptHost.hidden = false;
        pickerActions.hidden = true;
        // 全部跳过时没有「其余」可保留，只给「返回继续选择 / 关闭」
        receiptActions.innerHTML =
          '<button type="button" class="kc-btn" data-kc-close>关闭</button>' +
          '<button type="button" class="kc-btn' + (partial ? '' : ' primary') + '" data-kc-receipt-back' + mark('receipt-back', '返回继续选择') + '>返回继续选择</button>' +
          (partial
            ? '<button type="button" class="kc-btn primary" data-kc-receipt-keep' + mark('receipt-keep', '取消冲突项按钮') + '>取消冲突项并保留其余</button>'
            : '');
        receiptActions.hidden = false;
        noteEl.textContent = partial
          ? '无冲突文档已写入、原标签未被覆盖；右侧列表与左侧节点计数已实时刷新'
          : '未修改任何原标签；可返回继续选择，取消冲突项后重新提交';
        mask.setAttribute('data-kc-lock', '');
        receiptHost.querySelector('.kc-receipt').focus({ preventScroll: true });
      }

      var close = openModal(mask, trigger);

      mask.addEventListener('click', function (e) {
        var spaceBtn = e.target.closest('[data-kc-scope]');
        if (spaceBtn) {
          scope.space = spaceBtn.dataset.kcScope;
          scope.folder = spaceBtn.dataset.kcFolder || '';
          renderSpaces();
          renderCandidates();
          return;
        }
        if (e.target.closest('[data-kc-receipt-back]')) {
          // 回到选择器：已成功的文档变为「已关联」，被跳过的文档保持勾选，方便取消或调整后重新提交
          receiptHost.hidden = true;
          receiptHost.innerHTML = '';
          bodyEl.hidden = false;
          pickerActions.hidden = false;
          receiptActions.hidden = true;
          receiptActions.innerHTML = '';
          mask.removeAttribute('data-kc-lock');
          noteEl.textContent = '已自动过滤无查看权限、已归档/已删除及飞书只读文档；已关联文档不可重复勾选';
          renderSpaces();
          renderCandidates();
          updateSubmit();
          searchEl.focus();
          return;
        }
        if (e.target.closest('[data-kc-receipt-keep]')) {
          var keptCount = lastReceipt ? lastReceipt.addedDocs.length : 0;
          var droppedCount = lastReceipt ? lastReceipt.skippedDocs.length : 0;
          selected.clear();
          close();
          showToast('已取消冲突项', '已保留 ' + keptCount + ' 条成功关联；' + droppedCount + ' 条冲突或无编辑权限的文档已取消，原标签未被覆盖');
          return;
        }
        if (e.target.closest('[data-kc-picker-submit]') && !submitBtn.disabled) {
          // 服务端逐文档校验：通过的写入，冲突 / 无权的跳过
          var res = DM.addTagToDocs(tagName, Array.from(selected), viewer());
          if (res.fatalError) {
            errorEl.textContent = res.fatalError;
            errorEl.hidden = false;
            return;
          }
          errorEl.hidden = true;
          if (!res.skippedDocs.length) {
            // 全部成功：关闭弹窗并提示
            close();
            showToast('关联知识成功', '已为 ' + res.count + ' 篇文档打上【' + tagName + '】标签，右侧列表与左侧节点计数已实时刷新');
            return;
          }
          selected = new Set(res.skippedDocs.map(function (d) { return d.uid; }));
          lastReceipt = res;
          showReceipt(res);
        }
      });

      mask.addEventListener('change', function (e) {
        var box = e.target.closest('[data-kc-pick]');
        if (!box) return;
        if (box.checked) selected.add(box.dataset.kcPick);
        else selected.delete(box.dataset.kcPick);
        updateSubmit();
      });

      mask.addEventListener('input', function (e) {
        if (!e.target.closest('[data-kc-picker-search]')) return;
        query = e.target.value;
        renderCandidates();
      });

      renderSpaces();
      renderCandidates();
      updateSubmit();
      searchEl.focus();
    }

    // ── 「移出」轻确认：只解除文档与当前标签的关联，不删除原文档 ──
    function openRemoveModal(trigger, docs) {
      var tagName = state.selectedTag;
      var v = viewer();
      var removable = [];
      var blocked = [];
      docs.forEach(function (doc) {
        var res = DM.canRemoveTagFromDoc(doc, tagName, v);
        (res.ok ? removable : blocked).push({ doc: doc, res: res });
      });
      if (!removable.length) {
        showToast('无法移出', blocked[0] ? blocked[0].res.reason : '当前所选文档不可移出');
        return;
      }

      var single = removable.length === 1 && !blocked.length;
      var hasInherited = removable.some(function (x) { return x.res.inherited; });
      var ask = single
        ? '确认将该文档移出【' + tagName + '】？（仅移除标签，不删除原文档）'
        : '确认将所选 ' + removable.length + ' 篇文档移出【' + tagName + '】？（仅移除标签，不删除原文档）';
      var mask = document.createElement('div');
      mask.className = 'kc-modal-mask';
      mask.innerHTML =
        '<section class="kc-dialog kc-confirm" role="dialog" aria-modal="true" aria-label="确认移出"' + mark('remove-dialog', '移出确认弹窗') + '>' +
          '<header class="kc-dialog-head">' +
            '<h3>移出知识文档合集</h3>' +
            '<button type="button" class="kc-dialog-close" data-kc-close aria-label="关闭">×</button>' +
          '</header>' +
          '<div class="kc-dialog-body">' +
            '<p class="kc-confirm-ask">' + esc(ask) + '</p>' +
            '<ul class="kc-confirm-docs">' + removable.map(function (x) {
              return '<li><span>' + esc(x.doc.name) + '</span>' + (x.res.inherited ? miniPillHtml('inherited', '空间继承') : '') + '</li>';
            }).join('') + '</ul>' +
            (hasInherited
              ? '<div class="kc-confirm-warn">提示：所选文档带「空间继承」来源的标签，您作为空间管理员移出后仅影响当前文档，不会自动补回。</div>'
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
              '<button type="button" class="kc-btn primary" data-kc-confirm-remove' + mark('remove-confirm', '确认移出按钮') + '>确认移出</button>' +
            '</div>' +
          '</footer>' +
        '</section>';

      var close = openModal(mask, trigger);
      var confirmBtn = mask.querySelector('[data-kc-confirm-remove]');
      confirmBtn.addEventListener('click', function () {
        var res = DM.removeTagFromDocs(tagName, removable.map(function (x) { return x.doc.uid; }), viewer());
        removable.forEach(function (x) { state.checked.delete(x.doc.uid); });
        close();
        refresh();
        showToast('已移出合集', '已解除 ' + res.count + ' 篇文档与【' + tagName + '】的关联（原文档未删除）');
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
      if (t.closest('[data-kc-add]')) {
        openAddModal(t.closest('[data-kc-add]'));
        return;
      }
      if (t.closest('[data-kc-batch-remove]')) {
        openRemoveModal(t.closest('[data-kc-batch-remove]'), currentDocs.filter(function (d) { return state.checked.has(d.uid); }));
        return;
      }
      if ((el = t.closest('[data-kc-remove]'))) {
        var doc = currentDocs.filter(function (d) { return d.uid === el.dataset.kcRemove; })[0];
        if (!doc) return;
        var rc = DM.canRemoveTagFromDoc(doc, state.selectedTag, viewer());
        if (!rc.ok) {
          showToast('无法移出', rc.reason);
          return;
        }
        openRemoveModal(el, [doc]);
        return;
      }
      if (t.closest('[data-kc-filter-reset]')) resetFilters();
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
      } else if (e.target === keywordEl) {
        state.keyword = e.target.value;
        renderPanelOnly();
      }
    });

    root.addEventListener('change', function (e) {
      var t = e.target;
      if (t === viewerSel) {
        DM.setViewer(t.value);
        state.checked.clear();
        refresh();
        showToast('已切换演示视角', DM.getViewer().roleLabel + '：文档列表与节点计数已按权限与密级重新计算');
        return;
      }
      if (t === spaceEl) {
        state.spaceFilter = t.value;
        renderPanelOnly();
        return;
      }
      if (t.matches('[data-kc-select-all]')) {
        currentDocs.forEach(function (d) {
          if (t.checked) state.checked.add(d.uid);
          else state.checked.delete(d.uid);
        });
        renderPanelOnly();
        return;
      }
      if (t.matches('[data-kc-check]')) {
        if (t.checked) state.checked.add(t.dataset.kcCheck);
        else state.checked.delete(t.dataset.kcCheck);
        renderPanelOnly();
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

    var handle = {
      refresh: refresh,
      unmount: function () {
        window.removeEventListener('storage', onStorage);
        SYNC_EVENTS.forEach(function (name) { window.removeEventListener(name, onSync); });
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

  // ═══════════════════════════ 页面入口 ═══════════════════════════

  // 页面骨架由其它脚本渲染：找不到就稍后重试，最多约 4 秒；settled 为 true 时按现有结构尽力插入
  function whenReady(init) {
    var tries = 0;
    (function attempt() {
      if (init(tries++ >= 40)) return;
      setTimeout(attempt, 100);
    })();
  }

  function wantsCollectionsTab() {
    return new URLSearchParams(location.search).get('tab') === COLLECTIONS_TAB;
  }

  // 入口一：标签页。页面级 Tab 挂在标题下方；合集挂在独立容器，原 .tagv15-shell 只做显隐，不改写内部任何节点。
  function initTagsPage() {
    if (document.querySelector('[data-kc-page-tabs]')) return true;
    var page = document.querySelector('.tagv15-page');
    var head = page && page.querySelector('.tagv15-head');
    var shell = page && page.querySelector('.tagv15-shell');
    if (!head || !shell) return false;

    var tabs = document.createElement('div');
    tabs.className = 'kc-page-tabs';
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', '标签页面级切换');
    tabs.setAttribute('data-kc-page-tabs', '');
    tabs.setAttribute('data-prd', 'portal-tags.page-tabs');
    tabs.setAttribute('data-prd-name', '页面级标签页');
    tabs.innerHTML =
      '<button type="button" role="tab" class="kc-page-tab" data-kc-page-tab="manage" aria-selected="true" data-prd="portal-tags.tab-manage" data-prd-name="标签管理页签">标签管理</button>' +
      '<button type="button" role="tab" class="kc-page-tab" data-kc-page-tab="' + COLLECTIONS_TAB + '" aria-selected="false" data-prd="portal-tags.tab-collections" data-prd-name="知识文档合集页签">知识文档合集</button>';

    var host = document.createElement('div');
    host.className = 'kc-page-host';
    host.id = 'kcCollectionsHost';
    host.setAttribute('role', 'tabpanel');
    host.setAttribute('aria-label', '知识文档合集');
    host.hidden = true;

    head.insertAdjacentElement('afterend', tabs);
    shell.insertAdjacentElement('afterend', host);

    var handle = null;
    var pageState = {}; // 切回「标签管理」后合集卸载，再切回来仍停在原节点与筛选
    function setTab(name) {
      var isCollections = name === COLLECTIONS_TAB;
      Array.prototype.forEach.call(tabs.querySelectorAll('[data-kc-page-tab]'), function (b) {
        var on = (b.dataset.kcPageTab === COLLECTIONS_TAB) === isCollections;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      shell.classList.toggle('kc-page-hidden', isCollections);
      host.hidden = !isCollections;
      if (!isCollections) {
        // 离开合集页签：卸载组件，元素清单只保留当前可见内容
        if (handle) {
          handle.unmount();
          handle = null;
        }
        return;
      }
      handle = window.KnoraDocCollections.mount(host, { mode: 'manage', pagePrefix: 'portal-tags', state: pageState });
    }

    tabs.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-kc-page-tab]');
      if (btn) setTab(btn.dataset.kcPageTab);
    });

    // 默认停在「标签管理」；?tab=collections 直达「知识文档合集」
    setTab(wantsCollectionsTab() ? COLLECTIONS_TAB : 'manage');
    return true;
  }

  // 入口二：工作台。顶部 Tab「知识文档合集」紧跟在「我的常用操作」之后，只读使用态。
  function initMinePage(settled) {
    var tabs = document.getElementById('mineTabs');
    if (!tabs || document.querySelector('[data-mine-tab="' + COLLECTIONS_TAB + '"]')) return !!tabs;
    var actionTab = tabs.querySelector('[data-mine-tab="action"]');
    var actionPane = document.querySelector('[data-mine-pane="action"]');
    if (!actionTab && !settled) return false; // 等其它模块补上「我的常用操作」页签，保证排在其后
    var anchorTab = actionTab || last(Array.prototype.slice.call(tabs.querySelectorAll('[data-mine-tab]')));
    var anchorPane = actionPane || last(Array.prototype.slice.call(document.querySelectorAll('[data-mine-pane]')));
    if (!anchorTab || !anchorPane) return false;

    var btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'kc-mine-tab';
    btn.dataset.mineTab = COLLECTIONS_TAB;
    btn.setAttribute('data-prd', 'portal-mine.collections-tab');
    btn.setAttribute('data-prd-name', '知识文档合集页签');
    btn.textContent = '知识文档合集';

    var pane = document.createElement('div');
    pane.className = 'mine-tab-pane';
    pane.dataset.minePane = COLLECTIONS_TAB;
    pane.setAttribute('role', 'tabpanel');
    pane.setAttribute('aria-label', '知识文档合集');

    anchorTab.insertAdjacentElement('afterend', btn);
    anchorPane.insertAdjacentElement('afterend', pane);

    var handle = null;
    var paneState = {}; // 切到其它页签后组件卸载，再切回来仍停在原节点与筛选
    // 首页卡片等入口的深链 ?tag=标签名：合集挂载后选中该标签并把左树滚到可见；
    // 标签无效或当前用户不可见时 resolveSelection 静默回默认态，不报错也不滚动
    var deepLinkTag = wantsCollectionsTab()
      ? new URLSearchParams(location.search).get('tag') || ''
      : '';
    function activate() {
      // 与其它工作台页签一致：切换页签高亮与面板显示
      Array.prototype.forEach.call(tabs.querySelectorAll('[data-mine-tab]'), function (b) {
        b.classList.toggle('active', b === btn);
      });
      Array.prototype.forEach.call(document.querySelectorAll('[data-mine-pane]'), function (p) {
        p.classList.toggle('active', p === pane);
      });
      if (!handle) {
        if (deepLinkTag) {
          paneState.selectedLevel = LEVEL_TAG;
          paneState.selectedType = '';
          paneState.selectedSubset = '';
          paneState.selectedTag = deepLinkTag;
        }
        handle = window.KnoraDocCollections.mount(pane, { mode: 'view', pagePrefix: 'portal-mine', state: paneState });
      } else handle.refresh();
      var row = deepLinkTag && paneState.selectedTag === deepLinkTag
        ? pane.querySelector('.kc-row-tag.active')
        : null;
      if (row && row.scrollIntoView) row.scrollIntoView({ block: 'nearest' });
    }
    btn.addEventListener('click', activate);
    // 切到其它页签：卸载组件（与标签页一致），元素清单只保留当前可见内容
    tabs.addEventListener('click', function (e) {
      var other = e.target.closest('[data-mine-tab]');
      if (other && other !== btn && handle) {
        handle.unmount();
        handle = null;
      }
    });

    // ?tab=collections 直达
    if (wantsCollectionsTab()) activate();
    return true;
  }

  var pageName = document.body ? document.body.getAttribute('data-page') : '';
  if (pageName === 'tags') whenReady(initTagsPage);
  if (pageName === 'mine') whenReady(initMinePage);
})();
