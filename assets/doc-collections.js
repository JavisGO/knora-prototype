(function () {
  'use strict';

  if (document.body.getAttribute('data-page') !== 'tags') return;
  var mainPanel = document.querySelector('.tagv15-main-panel');
  var treeHost = document.getElementById('tagv15Tree');
  var headMeta = document.querySelector('.tagv15-head-meta');
  if (!mainPanel || !treeHost || !window.KnoraTags || !window.KnoraDocMgmt) return;

  var KT = window.KnoraTags;
  var DM = window.KnoraDocMgmt;

  DM.ensureTagGovernanceDefaults();

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function showToast(title, copy) {
    var t = document.getElementById('tagv15Toast');
    if (!t) return;
    t.querySelector('b').textContent = title || '';
    t.querySelector('span').textContent = copy || '';
    t.classList.add('show');
    clearTimeout(showToast.timer);
    showToast.timer = setTimeout(function () {
      t.classList.remove('show');
    }, 2800);
  }

  // Application state for Knowledge Collections view
  var state = {
    mode: 'collections', // 'collections' | 'manage'
    selectedLevel: '标签', // '标签类型' | '标签子集' | '标签'
    selectedType: '基础标签',
    selectedSubset: '客户特征',
    selectedTag: '重点客户',
    keyword: '',
    levelFilter: 'all',
    spaceFilter: 'all',
    checkedUids: new Set(),
    collapsedNodes: new Set()
  };

  // Sync tag list UI state in portal-tags-v15 for disabled tags on first load
  function syncOriginalTableStates() {
    document.querySelectorAll('#tagv15Rows tr').forEach(function (tr) {
      var pill = tr.querySelector('.tagv15-pill');
      if (!pill) return;
      var tagObj = KT.db.tags.find(function (t) { return t.name === pill.textContent; });
      if (!tagObj) return;
      var st = tagObj.enabled ? '启用' : '停用';
      tr.dataset.state = st;
      var stEl = tr.querySelector('.tagv15-state');
      if (stEl) {
        stEl.textContent = st;
        stEl.classList.toggle('off', !tagObj.enabled);
      }
    });
  }

  // Wrap existing tag-management content into a toggleable pane without breaking its DOM IDs
  var managePane = document.createElement('div');
  managePane.className = 'kc-pane kc-manage-pane';
  while (mainPanel.firstChild) {
    managePane.appendChild(mainPanel.firstChild);
  }
  mainPanel.appendChild(managePane);

  var collectionPane = document.createElement('div');
  collectionPane.className = 'kc-pane kc-collection-pane';
  mainPanel.appendChild(collectionPane);

  // Update page heading copy to reflect Tag Management & Knowledge Collections
  var headTitle = document.querySelector('.tagv15-head h1');
  var headSub = document.querySelector('.tagv15-head p');
  if (headTitle) headTitle.textContent = '标签管理 / 知识合集';
  if (headSub) headSub.textContent = '复用「标签类型 → 标签子集 → 标签」体系逻辑聚合跨空间文档，不移动原文件、零新增权限体系。';

  // Mount mode switch + demo viewer role switcher in header meta
  if (headMeta) {
    var modeSwitch = document.createElement('div');
    modeSwitch.className = 'kc-mode-switch';
    modeSwitch.innerHTML =
      '<button type="button" data-kc-mode="collections" class="active">知识合集（关联文档）</button>' +
      '<button type="button" data-kc-mode="manage">标签列表管理</button>';

    var viewerSel = document.createElement('select');
    viewerSel.id = 'kcViewerSelect';
    viewerSel.className = 'kc-viewer-select';
    viewerSel.setAttribute('aria-label', '演示视角切换');
    viewerSel.title = '切换演示视角，验证密级/权限防侧信道过滤及空间继承标签移出限制';
    var currentViewer = DM.getViewer();
    viewerSel.innerHTML = Object.keys(DM.VIEWERS).map(function (id) {
      var v = DM.VIEWERS[id];
      return '<option value="' + esc(id) + '"' + (id === currentViewer.id ? ' selected' : '') + '>当前视角：' + esc(v.roleLabel) + '</option>';
    }).join('');

    headMeta.prepend(viewerSel);
    headMeta.prepend(modeSwitch);

    modeSwitch.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-kc-mode]');
      if (!btn) return;
      setMode(btn.dataset.kcMode);
    });

    viewerSel.addEventListener('change', function () {
      DM.setViewer(viewerSel.value);
      state.checkedUids.clear();
      renderAll();
      showToast('已切换演示视角', DM.getViewer().roleLabel + ' · 文档列表与节点计数已按权限与密级重算');
    });
  }

  function setMode(nextMode) {
    state.mode = nextMode;
    document.querySelectorAll('[data-kc-mode]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.kcMode === nextMode);
    });
    collectionPane.hidden = nextMode !== 'collections';
    managePane.hidden = nextMode !== 'manage';
    renderTree();
  }

  // Helper: collect all visible tags under a type or subset
  function getTagsUnderType(type) {
    return (KT.db.tags || []).filter(function (t) {
      return t.type === type && KT.permission('标签', t.name) !== 'none';
    });
  }

  function getTagsUnderSubset(type, subset) {
    return (KT.db.tags || []).filter(function (t) {
      return t.type === type && t.subset === subset && KT.permission('标签', t.name) !== 'none';
    });
  }

  function getSelectedTagNames() {
    if (state.selectedLevel === '标签') {
      return state.selectedTag ? [state.selectedTag] : [];
    }
    if (state.selectedLevel === '标签子集') {
      return getTagsUnderSubset(state.selectedType, state.selectedSubset).map(function (t) { return t.name; });
    }
    return getTagsUnderType(state.selectedType).map(function (t) { return t.name; });
  }

  function renderTree() {
    var viewer = DM.getViewer();
    var types = Array.from(new Set((KT.db.types || []).concat((KT.db.tags || []).map(function (t) { return t.type; }))));
    var visibleTypes = types.filter(function (type) {
      return KT.permission('标签类型', type) !== 'none';
    });

    var searchEl = document.getElementById('tagv15TreeSearch');
    var query = searchEl ? searchEl.value.trim().toLowerCase() : '';
    if (searchEl) searchEl.placeholder = '搜索标签类型、子集或标签';

    var totalVisibleTags = (KT.db.tags || []).filter(function (t) { return KT.permission('标签', t.name) !== 'none'; }).length;
    var treeSubtitle = document.querySelector('.tagv15-tree-title span');
    if (treeSubtitle) {
      treeSubtitle.textContent = visibleTypes.length + ' 个类型 · ' + totalVisibleTags + ' 个标签';
    }

    var html = visibleTypes.map(function (type) {
      var typeTags = getTagsUnderType(type);
      var typeDocCount = DM.getVisibleDocsForTags(typeTags.map(function (t) { return t.name; }), viewer).length;
      var subsets = Array.from(new Set(
        (KT.db.subsets || []).filter(function (s) { return s.type === type; }).map(function (s) { return s.name; })
          .concat(typeTags.map(function (t) { return t.subset; }))
      )).filter(function (subset) {
        return KT.permission('标签子集', subset) !== 'none';
      });

      var typeMatches = !query || type.toLowerCase().indexOf(query) > -1;
      var subsetHtmlList = subsets.map(function (subset) {
        var subTags = getTagsUnderSubset(type, subset);
        var subDocCount = DM.getVisibleDocsForTags(subTags.map(function (t) { return t.name; }), viewer).length;
        var subMatches = !query || typeMatches || subset.toLowerCase().indexOf(query) > -1;

        var leafHtmlList = subTags.map(function (tag) {
          var leafMatches = subMatches || tag.name.toLowerCase().indexOf(query) > -1;
          if (!leafMatches) return '';
          var leafCount = DM.getVisibleDocsForTags([tag.name], viewer).length;
          var isActive = state.selectedLevel === '标签' && state.selectedTag === tag.name;
          var canCfg = KT.canConfigure('标签', tag.name);
          return (
            '<div class="tagv15-node">' +
            '<div class="tagv15-tree-row leaf kc-tree-leaf-row' + (isActive ? ' active' : '') + (!tag.enabled ? ' is-disabled' : '') + '" ' +
            'data-kc-node="标签" data-kc-type="' + esc(type) + '" data-kc-subset="' + esc(subset) + '" data-kc-tag="' + esc(tag.name) + '">' +
            '<span class="tagv15-tree-icon">#</span>' +
            '<span class="kc-tree-name" title="' + esc(tag.name) + '">' + esc(tag.name) + '</span>' +
            (!tag.enabled ? '<span class="kc-tree-disabled-tag">已禁用</span>' : '') +
            '<span class="kc-tree-doc-count" title="当前用户可见关联文档数">' + leafCount + '</span>' +
            '<button type="button" class="tagv15-grant" data-kc-grant="1" data-tag-level="标签" data-tag-name="' + esc(tag.name) + '" data-tag-type="' + esc(type) + '"' + (canCfg ? '' : ' disabled') + ' title="' + (canCfg ? '配置可见范围与互斥标签' : '无配置权限') + '">' +
            '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M15 5l4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/></svg>' +
            '</button>' +
            '</div></div>'
          );
        }).filter(Boolean);

        if (query && !subMatches && !leafHtmlList.length) return '';
        var subKey = 'subset:' + type + '/' + subset;
        var subCollapsed = !query && state.collapsedNodes.has(subKey);
        var isSubActive = state.selectedLevel === '标签子集' && state.selectedType === type && state.selectedSubset === subset;
        var canSubCfg = KT.canConfigure('标签子集', subset);
        return (
          '<div class="tagv15-node">' +
          '<div class="tagv15-tree-row subset' + (isSubActive ? ' active' : '') + '" ' +
          'data-kc-node="标签子集" data-kc-type="' + esc(type) + '" data-kc-subset="' + esc(subset) + '" data-kc-collapse-key="' + esc(subKey) + '">' +
          '<span class="tagv15-caret" data-kc-toggle="' + esc(subKey) + '">' + (subCollapsed ? '›' : '⌄') + '</span>' +
          '<span class="kc-tree-name" title="' + esc(subset) + '">' + esc(subset) + '</span>' +
          '<span class="kc-tree-doc-count" title="当前用户可见去重聚合文档数">' + subDocCount + '</span>' +
          '<button type="button" class="tagv15-grant" data-kc-grant="1" data-tag-level="标签子集" data-tag-name="' + esc(subset) + '" data-tag-type="' + esc(type) + '"' + (canSubCfg ? '' : ' disabled') + ' title="' + (canSubCfg ? '配置可见范围' : '无配置权限') + '">' +
          '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M15 5l4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/></svg>' +
          '</button>' +
          '</div>' +
          '<div class="tagv15-node-children' + (subCollapsed ? ' collapsed' : '') + '">' + leafHtmlList.join('') + '</div>' +
          '</div>'
        );
      }).filter(Boolean);

      if (query && !typeMatches && !subsetHtmlList.length) return '';
      var typeKey = 'type:' + type;
      var typeCollapsed = !query && state.collapsedNodes.has(typeKey);
      var isTypeActive = state.selectedLevel === '标签类型' && state.selectedType === type;
      var canTypeCfg = KT.canConfigure('标签类型', type);
      return (
        '<div class="tagv15-node">' +
        '<div class="tagv15-tree-row' + (isTypeActive ? ' active' : '') + '" ' +
        'data-kc-node="标签类型" data-kc-type="' + esc(type) + '" data-kc-collapse-key="' + esc(typeKey) + '">' +
        '<span class="tagv15-caret" data-kc-toggle="' + esc(typeKey) + '">' + (typeCollapsed ? '›' : '⌄') + '</span>' +
        '<b class="kc-tree-name" title="' + esc(type) + '">' + esc(type) + '</b>' +
        '<span class="kc-tree-doc-count" title="当前用户可见去重聚合文档数">' + typeDocCount + '</span>' +
        '<button type="button" class="tagv15-grant" data-kc-grant="1" data-tag-level="标签类型" data-tag-name="' + esc(type) + '"' + (canTypeCfg ? '' : ' disabled') + ' title="' + (canTypeCfg ? '配置可见范围' : '无配置权限') + '">' +
        '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M15 5l4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/></svg>' +
        '</button>' +
        '</div>' +
        '<div class="tagv15-node-children' + (typeCollapsed ? ' collapsed' : '') + '">' + subsetHtmlList.join('') + '</div>' +
        '</div>'
      );
    }).filter(Boolean).join('');

    treeHost.innerHTML = html || '<div class="kc-empty" style="padding:24px 10px"><p>未找到匹配的标签节点</p></div>';
  }

  function docPreviewUrl(doc) {
    var maintain = DM.isAdminOfSpace(doc.space, doc.scope, DM.getViewer()) && doc.sourceType !== '飞书同步';
    var url = 'portal-document-detail.html?doc=' + encodeURIComponent(doc.docId || 'doc-risk');
    url += '&docName=' + encodeURIComponent(doc.name);
    url += '&docOwner=' + encodeURIComponent(doc.owner || '陈宇');
    url += '&docKind=' + encodeURIComponent(doc.type || 'DOCX');
    url += '&versionManage=' + (maintain ? '1' : '0');
    return url;
  }

  function levelBadgeHtml(level) {
    if (level === 'public') return '<span class="dsl-badge dsl-badge-public" style="margin-left:0">公开</span>';
    if (level === 'secret') return '<span class="dsl-badge dsl-badge-secret" style="margin-left:0">🔒 秘密</span>';
    return '<span class="dsl-badge dsl-badge-normal" style="margin-left:0">普通</span>';
  }

  function docIconHtml(doc) {
    if (doc.isOnlineDoc || doc.type === '在线文档') return '<i class="kc-doc-icon online">文</i>';
    if (doc.type === 'PDF') return '<i class="kc-doc-icon pdf">P</i>';
    if (doc.type === 'XLSX') return '<i class="kc-doc-icon xlsx">X</i>';
    return '<i class="kc-doc-icon">W</i>';
  }

  function renderCollectionPane() {
    var viewer = DM.getViewer();
    var isLeaf = state.selectedLevel === '标签';
    var tagObj = isLeaf ? (KT.db.tags || []).find(function (t) { return t.name === state.selectedTag; }) : null;
    if (isLeaf && !tagObj) {
      // Fallback if tag was deleted
      state.selectedLevel = '标签类型';
      state.selectedTag = '';
      isLeaf = false;
    }

    var tagNames = getSelectedTagNames();
    var rawDocs = DM.getVisibleDocsForTags(tagNames, viewer);

    // Dynamic space filter options from current visible docs
    var availableSpaces = Array.from(new Set(rawDocs.map(function (d) { return d.space; })));
    if (state.spaceFilter !== 'all' && availableSpaces.indexOf(state.spaceFilter) < 0) {
      state.spaceFilter = 'all';
    }

    var filteredDocs = rawDocs.filter(function (doc) {
      var lv = DM.getDocLevel(doc);
      if (state.levelFilter !== 'all' && lv !== state.levelFilter) return false;
      if (state.spaceFilter !== 'all' && doc.space !== state.spaceFilter) return false;
      if (state.keyword) {
        var q = state.keyword.toLowerCase();
        var hay = (doc.name + ' ' + doc.path + ' ' + (doc.owner || '')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    });

    // Clean checkedUids against currently displayed docs
    var visibleUidSet = {};
    filteredDocs.forEach(function (d) { visibleUidSet[d.uid] = true; });
    Array.from(state.checkedUids).forEach(function (uid) {
      if (!visibleUidSet[uid]) state.checkedUids.delete(uid);
    });

    var titleText = isLeaf ? state.selectedTag : (state.selectedLevel === '标签子集' ? state.selectedSubset : state.selectedType);
    var levelCls = isLeaf ? 'tag' : (state.selectedLevel === '标签子集' ? 'subset' : '');
    var levelText = state.selectedLevel;
    var isDisabledTag = !!(tagObj && !tagObj.enabled);

    var breadcrumbParts = ['<span>标签体系</span>'];
    if (state.selectedType) breadcrumbParts.push('<span>›</span><span>' + esc(state.selectedType) + '</span>');
    if (state.selectedLevel !== '标签类型' && state.selectedSubset) {
      breadcrumbParts.push('<span>›</span><span>' + esc(state.selectedSubset) + '</span>');
    }
    if (isLeaf && state.selectedTag) {
      breadcrumbParts.push('<span>›</span><b>' + esc(state.selectedTag) + '</b>');
    }

    var subtitleText = isLeaf
      ? '展示「' + state.selectedTag + '」关联的当前用户可见文档（无权普通文档、未授权秘密文档及已归档/已删文档均已自动隐藏）。'
      : '去重聚合展示「' + titleText + '」下全部子标签关联的可见文档；仅支持浏览、筛选与预览，选择左侧具体标签后可执行新增关联或移出。';

    var conflictTags = isLeaf ? (KT.db.tags || []).filter(function (other) {
      return other.name !== state.selectedTag && KT.conflicts([state.selectedTag, other.name]).length;
    }).map(function (o) { return o.name; }) : [];

    var canUseTag = isLeaf && KT.permission('标签', state.selectedTag) !== 'none';
    var checkedList = filteredDocs.filter(function (d) { return state.checkedUids.has(d.uid); });
    var removableChecked = isLeaf ? checkedList.filter(function (d) { return DM.canRemoveTagFromDoc(d, state.selectedTag, viewer).ok; }) : [];

    // Action bar: ONLY shown for specific leaf tag (AC-A01: completely hidden on Type / Subset!)
    var actionBarHtml = isLeaf ? (
      '<div class="kc-actionbar">' +
      '  <div class="kc-actionbar-left">' +
      '    <button type="button" class="kc-btn primary" id="kcAddKnowledgeBtn"' +
      (isDisabledTag ? ' disabled title="标签已禁用，不可新增关联知识"' : (!canUseTag ? ' disabled title="无该标签使用权限"' : '')) +
      '>＋ 新增关联知识</button>' +
      '    <button type="button" class="kc-btn danger-outline" id="kcBatchRemoveBtn"' +
      (checkedList.length ? '' : ' disabled title="请先勾选需要移出的关联文档"') +
      '>批量移出' + (checkedList.length ? '（' + checkedList.length + '）' : '') + '</button>' +
      '    <button type="button" class="kc-btn" id="kcConfigTagBtn">标签权限 / 互斥配置</button>' +
      '  </div>' +
      '  <div class="kc-actionbar-right">' +
      (isDisabledTag ? '<span class="kc-conflict-hint">⚠ 该标签已禁用：仅可查看或移出历史关联文档，不可新增关联</span>' : '') +
      (conflictTags.length ? '<span class="kc-conflict-hint" title="给文档关联本标签时将校验互斥规则">⚡ 互斥标签：' + esc(conflictTags.join('、')) + '</span>' : '') +
      '  </div>' +
      '</div>'
    ) : '';

    var allChecked = filteredDocs.length > 0 && filteredDocs.every(function (d) { return state.checkedUids.has(d.uid); });

    var rowsHtml = filteredDocs.map(function (doc) {
      var lv = DM.getDocLevel(doc);
      var checked = state.checkedUids.has(doc.uid);
      var isInheritedHere = isLeaf && (doc.inheritedTags || []).indexOf(state.selectedTag) > -1;
      var removeCheck = isLeaf ? DM.canRemoveTagFromDoc(doc, state.selectedTag, viewer) : { ok: false };
      var statusCls = doc.status === '审批中' ? 'review' : (doc.status === '草稿' ? 'draft' : '');

      var metaTagsHtml = '';
      if (isInheritedHere) {
        metaTagsHtml += '<span class="kc-mini-pill inherited" title="该标签来源于空间自动继承规则">空间继承</span>';
      }
      if (doc.sourceType === '飞书同步') {
        metaTagsHtml += '<span class="kc-mini-pill feishu">飞书同步</span>';
      }
      if (doc.isOnlineDoc) {
        metaTagsHtml += '<span class="kc-mini-pill">在线文档</span>';
      }
      if (!isLeaf) {
        // Show which matched tags under this type/subset belong to this doc
        var matchedTags = (doc.tags || []).filter(function (t) { return tagNames.indexOf(t) > -1; });
        matchedTags.forEach(function (t) {
          metaTagsHtml += '<span class="kc-mini-pill">#' + esc(t) + '</span>';
        });
      }

      return (
        '<tr class="' + (checked ? 'selected' : '') + '" data-kc-doc-uid="' + esc(doc.uid) + '">' +
        '  <td><input type="checkbox" class="kc-row-check" data-kc-check="' + esc(doc.uid) + '"' + (checked ? ' checked' : '') + ' aria-label="选择 ' + esc(doc.name) + '"></td>' +
        '  <td>' +
        '    <div class="kc-doc-name-cell">' +
        docIconHtml(doc) +
        '      <div>' +
        '        <a class="kc-doc-link" href="' + esc(docPreviewUrl(doc)) + '" target="_blank" rel="noopener">' + esc(doc.name) + '</a>' +
        (metaTagsHtml ? '<div class="kc-doc-meta-tags">' + metaTagsHtml + '</div>' : '') +
        '      </div>' +
        '    </div>' +
        '  </td>' +
        '  <td class="kc-path-cell">' + esc(doc.path || doc.space) + '</td>' +
        '  <td>' + levelBadgeHtml(lv) + '</td>' +
        '  <td><span class="kc-status-pill ' + statusCls + '">' + esc(doc.status || '已发布') + '</span></td>' +
        '  <td>' + esc(doc.owner || '陈宇') + '</td>' +
        '  <td style="white-space:nowrap;color:#6d7d94;">' + esc(doc.updated || '—') + '</td>' +
        '  <td>' +
        '    <div class="kc-row-ops">' +
        '      <a href="' + esc(docPreviewUrl(doc)) + '" target="_blank" rel="noopener">预览</a>' +
        (isLeaf
          ? '<button type="button" class="remove" data-kc-remove="' + esc(doc.uid) + '"' +
            (removeCheck.ok ? '' : ' disabled title="' + esc(removeCheck.reason) + '"') +
            '>移出</button>'
          : '') +
        '    </div>' +
        '  </td>' +
        '</tr>'
      );
    }).join('');

    var tableOrEmptyHtml = filteredDocs.length
      ? (
        '<div class="kc-table-wrap">' +
        '  <table class="kc-doc-table">' +
        '    <thead>' +
        '      <tr>' +
        '        <th style="width:36px;"><input type="checkbox" id="kcSelectAll"' + (allChecked ? ' checked' : '') + ' aria-label="全选当前列表"></th>' +
        '        <th>文档名称</th>' +
        '        <th>所属空间 / 路径</th>' +
        '        <th>密级</th>' +
        '        <th>知识状态</th>' +
        '        <th>责任人</th>' +
        '        <th>更新时间</th>' +
        '        <th>操作</th>' +
        '      </tr>' +
        '    </thead>' +
        '    <tbody>' + rowsHtml + '</tbody>' +
        '  </table>' +
        '</div>'
      )
      : (
        '<div class="kc-empty">' +
        '  <b>暂无关联知识</b>' +
        '  <p>' + (rawDocs.length ? '当前筛选条件下无匹配文档，可调整关键词、密级或空间筛选。' : (isLeaf && !isDisabledTag ? '该标签下暂无当前用户可见的关联文档，可点击上方「+ 新增关联知识」批量打标。' : '当前节点下暂无您有权查看的关联文档。')) + '</p>' +
        '</div>'
      );

    collectionPane.innerHTML =
      '<div class="kc-context">' +
      '  <div>' +
      '    <div class="kc-context-title">' +
      '      <h2>' + esc(titleText) + '</h2>' +
      '      <span class="kc-level-pill ' + levelCls + '">' + esc(levelText) + '</span>' +
      (isDisabledTag ? '<span class="kc-level-pill disabled">已禁用</span>' : '') +
      '    </div>' +
      '    <p class="kc-context-sub">' + esc(subtitleText) + '</p>' +
      '  </div>' +
      '  <div class="kc-breadcrumb">' + breadcrumbParts.join('') + '</div>' +
      '</div>' +
      actionBarHtml +
      '<div class="kc-filterbar">' +
      '  <input id="kcKeywordInput" type="search" placeholder="搜索文档名称、路径或责任人" value="' + esc(state.keyword) + '">' +
      '  <select id="kcLevelSelect" aria-label="按密级筛选">' +
      '    <option value="all"' + (state.levelFilter === 'all' ? ' selected' : '') + '>全部密级</option>' +
      '    <option value="public"' + (state.levelFilter === 'public' ? ' selected' : '') + '>公开</option>' +
      '    <option value="normal"' + (state.levelFilter === 'normal' ? ' selected' : '') + '>普通</option>' +
      '    <option value="secret"' + (state.levelFilter === 'secret' ? ' selected' : '') + '>🔒 秘密</option>' +
      '  </select>' +
      '  <select id="kcSpaceSelect" aria-label="按所属空间筛选">' +
      '    <option value="all"' + (state.spaceFilter === 'all' ? ' selected' : '') + '>全部空间</option>' +
      availableSpaces.map(function (sp) {
        return '<option value="' + esc(sp) + '"' + (state.spaceFilter === sp ? ' selected' : '') + '>' + esc(sp) + '</option>';
      }).join('') +
      '  </select>' +
      '  <button type="button" class="kc-btn" id="kcFilterReset">重置</button>' +
      '  <span class="kc-filter-note">默认隐藏已归档与已删除文档 · 复选框已预留批量治理入口</span>' +
      '</div>' +
      tableOrEmptyHtml +
      '<footer class="kc-footer">' +
      '  <span>共 <b>' + filteredDocs.length + '</b> 篇可见关联文档' + (!isLeaf ? '（已按文档去重聚合）' : '') + ' · 已选择 <b>' + checkedList.length + '</b> 篇' + (isLeaf && checkedList.length && removableChecked.length < checkedList.length ? '（其中 ' + (checkedList.length - removableChecked.length) + ' 篇不可移出）' : '') + '</span>' +
      '  <span>当前视角：' + esc(viewer.roleLabel) + '</span>' +
      '</footer>';

    bindCollectionEvents(filteredDocs);
  }

  function bindCollectionEvents(filteredDocs) {
    var kw = document.getElementById('kcKeywordInput');
    if (kw) {
      kw.addEventListener('input', function () {
        state.keyword = kw.value.trim();
        renderCollectionPane();
        var nextKw = document.getElementById('kcKeywordInput');
        if (nextKw) {
          nextKw.focus();
          nextKw.setSelectionRange(nextKw.value.length, nextKw.value.length);
        }
      });
    }
    var lv = document.getElementById('kcLevelSelect');
    if (lv) {
      lv.addEventListener('change', function () {
        state.levelFilter = lv.value;
        renderCollectionPane();
      });
    }
    var sp = document.getElementById('kcSpaceSelect');
    if (sp) {
      sp.addEventListener('change', function () {
        state.spaceFilter = sp.value;
        renderCollectionPane();
      });
    }
    var reset = document.getElementById('kcFilterReset');
    if (reset) {
      reset.addEventListener('click', function () {
        state.keyword = '';
        state.levelFilter = 'all';
        state.spaceFilter = 'all';
        renderCollectionPane();
      });
    }

    var selectAll = document.getElementById('kcSelectAll');
    if (selectAll) {
      selectAll.addEventListener('change', function () {
        filteredDocs.forEach(function (d) {
          if (selectAll.checked) state.checkedUids.add(d.uid);
          else state.checkedUids.delete(d.uid);
        });
        renderCollectionPane();
      });
    }

    collectionPane.querySelectorAll('[data-kc-check]').forEach(function (box) {
      box.addEventListener('change', function () {
        var uid = box.dataset.kcCheck;
        if (box.checked) state.checkedUids.add(uid);
        else state.checkedUids.delete(uid);
        renderCollectionPane();
      });
    });

    var addBtn = document.getElementById('kcAddKnowledgeBtn');
    if (addBtn) {
      addBtn.addEventListener('click', function () {
        if (addBtn.disabled) return;
        openAddKnowledgeModal(state.selectedTag);
      });
    }

    var cfgBtn = document.getElementById('kcConfigTagBtn');
    if (cfgBtn) {
      cfgBtn.addEventListener('click', function () {
        KT.policy('标签', state.selectedTag, state.selectedType);
      });
    }

    var batchRemove = document.getElementById('kcBatchRemoveBtn');
    if (batchRemove) {
      batchRemove.addEventListener('click', function () {
        var uids = Array.from(state.checkedUids);
        if (!uids.length) return;
        var docs = filteredDocs.filter(function (d) { return state.checkedUids.has(d.uid); });
        openRemoveConfirm(state.selectedTag, docs);
      });
    }

    collectionPane.querySelectorAll('[data-kc-remove]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        var doc = filteredDocs.find(function (d) { return d.uid === btn.dataset.kcRemove; });
        if (!doc) return;
        openRemoveConfirm(state.selectedTag, [doc]);
      });
    });
  }

  // Modal: Light confirmation for removing document(s) from tag collection
  function openRemoveConfirm(tagName, docs) {
    var viewer = DM.getViewer();
    var removable = [];
    var blocked = [];
    docs.forEach(function (d) {
      var res = DM.canRemoveTagFromDoc(d, tagName, viewer);
      if (res.ok) removable.push({ doc: d, inherited: res.inherited });
      else blocked.push({ doc: d, reason: res.reason });
    });

    if (!removable.length) {
      showToast('无法移出', blocked[0] ? blocked[0].reason : '当前所选文档不可移出');
      return;
    }

    var single = removable.length === 1 && !blocked.length;
    var hasInherited = removable.some(function (x) { return x.inherited; });
    var promptText = single
      ? '确认将《' + removable[0].doc.name + '》移出【' + tagName + '】？（仅移除标签，不删除原文档）'
      : '确认将所选 ' + removable.length + ' 篇文档移出【' + tagName + '】？（仅移除标签，不删除原文档）';

    var mask = document.createElement('div');
    mask.className = 'kc-modal-mask';
    mask.innerHTML =
      '<section class="kc-confirm-dialog" role="dialog" aria-modal="true" aria-label="确认移出合集">' +
      '  <header class="kc-modal-head">' +
      '    <div><h3>移出知识合集</h3></div>' +
      '    <button type="button" class="kc-modal-close" data-kc-close aria-label="关闭">×</button>' +
      '  </header>' +
      '  <div class="kc-confirm-body">' +
      '    <p style="margin:0;">' + esc(promptText) + '</p>' +
      (hasInherited ? '<div class="kc-confirm-warn">提示：所选文档包含「空间继承」来源的标签，您作为空间管理员移出后仅影响当前文档，不会自动补回。</div>' : '') +
      (blocked.length ? '<div class="kc-picker-error" style="margin:10px 0 0;">以下 ' + blocked.length + ' 篇文档因权限或空间继承限制将被跳过：<ul>' + blocked.map(function (b) { return '<li>《' + esc(b.doc.name) + '》：' + esc(b.reason) + '</li>'; }).join('') + '</ul></div>' : '') +
      '  </div>' +
      '  <footer class="kc-modal-foot">' +
      '    <span class="kc-modal-foot-note">原文档仍保留在原目录不受影响</span>' +
      '    <div class="kc-modal-foot-actions">' +
      '      <button type="button" class="kc-btn" data-kc-close>取消</button>' +
      '      <button type="button" class="kc-btn primary" id="kcConfirmRemoveGo">确认移出</button>' +
      '    </div>' +
      '  </footer>' +
      '</section>';

    document.body.appendChild(mask);
    function close() { mask.remove(); }
    mask.addEventListener('click', function (e) {
      if (e.target === mask || e.target.closest('[data-kc-close]')) close();
    });
    mask.querySelector('#kcConfirmRemoveGo').addEventListener('click', function () {
      var res = DM.removeTagFromDocs(tagName, removable.map(function (x) { return x.doc.uid; }), viewer);
      removable.forEach(function (x) { state.checkedUids.delete(x.doc.uid); });
      close();
      renderAll();
      showToast('已移出合集', '已解除 ' + res.count + ' 篇文档与【' + tagName + '】的关联（原文档未删除）');
    });
  }

  // Modal: + 新增关联知识 (browse by space/folder or search, multi-select, conflict interception)
  function openAddKnowledgeModal(tagName) {
    var viewer = DM.getViewer();
    var selectedUids = new Set();
    var currentSpace = 'all';
    var currentFolder = '';
    var searchQuery = '';

    // Eligible visible docs (excluding Feishu readonly docs per PRD 1.5.4)
    var allVisible = DM.getVisibleDocs(viewer).filter(function (d) {
      return d.sourceType !== '飞书同步';
    });

    var conflictNames = (KT.db.tags || []).filter(function (other) {
      return other.name !== tagName && KT.conflicts([tagName, other.name]).length;
    }).map(function (o) { return o.name; });

    var mask = document.createElement('div');
    mask.className = 'kc-modal-mask';
    mask.id = 'kcAddKnowledgeMask';
    mask.innerHTML =
      '<section class="kc-picker-dialog" role="dialog" aria-modal="true" aria-label="新增关联知识">' +
      '  <header class="kc-modal-head">' +
      '    <div>' +
      '      <h3>新增关联知识 → <span style="color:#0967f4;">#' + esc(tagName) + '</span></h3>' +
      '      <p>跨空间搜索或按目录选择有权编辑的文档，批量打上当前标签（不移动原文档位置）' +
      (conflictNames.length ? ' · <b style="color:#b45309;">互斥标签：' + esc(conflictNames.join('、')) + '</b>' : '') +
      '</p>' +
      '    </div>' +
      '    <button type="button" class="kc-modal-close" data-kc-close aria-label="关闭">×</button>' +
      '  </header>' +
      '  <div class="kc-picker-body">' +
      '    <aside class="kc-picker-spaces" id="kcPickerSpaces"></aside>' +
      '    <div class="kc-picker-list-panel">' +
      '      <div class="kc-picker-toolbar">' +
      '        <input id="kcPickerSearch" type="search" placeholder="输入文档名称关键字搜索…">' +
      '        <span style="font-size:12px;color:#68778d;" id="kcPickerScopeLabel">全部空间</span>' +
      '      </div>' +
      '      <div class="kc-picker-items" id="kcPickerItems"></div>' +
      '    </div>' +
      '  </div>' +
      '  <div class="kc-picker-error" id="kcPickerError" hidden></div>' +
      '  <footer class="kc-modal-foot">' +
      '    <span class="kc-modal-foot-note">已自动过滤无查看权限、已归档/已删除及飞书只读文档；已关联文档不可重复勾选</span>' +
      '    <div class="kc-modal-foot-actions">' +
      '      <button type="button" class="kc-btn" data-kc-close>取消</button>' +
      '      <button type="button" class="kc-btn primary" id="kcPickerSubmit" disabled>确认关联（0）</button>' +
      '    </div>' +
      '  </footer>' +
      '</section>';

    document.body.appendChild(mask);

    function close() { mask.remove(); }
    mask.addEventListener('click', function (e) {
      if (e.target === mask || e.target.closest('[data-kc-close]')) close();
    });

    function buildSpaceButtons(nodes, depth) {
      var out = '';
      nodes.forEach(function (n) {
        var count = allVisible.filter(function (d) { return d.space === n.id; }).length;
        var active = currentSpace === n.id && !currentFolder;
        out += '<button type="button" class="kc-space-btn depth-' + depth + (active ? ' active' : '') + '" data-kc-space="' + esc(n.id) + '" data-kc-folder=""><span>' + (n.scope === 'personal' ? '👤 ' : '🏢 ') + esc(n.label) + '</span><small>' + count + '</small></button>';
        (n.folders || []).forEach(function (f) {
          var fCount = allVisible.filter(function (d) { return d.space === n.id && d.folder === f; }).length;
          if (!fCount) return;
          var fActive = currentSpace === n.id && currentFolder === f;
          out += '<button type="button" class="kc-space-btn depth-' + Math.min(depth + 1, 3) + (fActive ? ' active' : '') + '" data-kc-space="' + esc(n.id) + '" data-kc-folder="' + esc(f) + '"><span>📁 ' + esc(f) + '</span><small>' + fCount + '</small></button>';
        });
        if (n.children) out += buildSpaceButtons(n.children, depth + 1);
      });
      return out;
    }

    function renderSpaces() {
      var host = mask.querySelector('#kcPickerSpaces');
      host.innerHTML =
        '<h4>按空间 / 目录浏览</h4>' +
        '<button type="button" class="kc-space-btn' + (currentSpace === 'all' ? ' active' : '') + '" data-kc-space="all" data-kc-folder=""><span>全部可见空间</span><small>' + allVisible.length + '</small></button>' +
        buildSpaceButtons(DM.SPACE_TREE, 0);

      host.querySelectorAll('[data-kc-space]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          currentSpace = btn.dataset.kcSpace;
          currentFolder = btn.dataset.kcFolder || '';
          renderSpaces();
          renderCandidates();
        });
      });
    }

    function renderCandidates() {
      var scopeLabel = mask.querySelector('#kcPickerScopeLabel');
      scopeLabel.textContent = currentSpace === 'all' ? '全部空间' : (currentFolder ? currentSpace + ' / ' + currentFolder : currentSpace);

      var list = allVisible.filter(function (d) {
        if (currentSpace !== 'all' && d.space !== currentSpace) return false;
        if (currentFolder && d.folder !== currentFolder) return false;
        if (searchQuery) {
          var hay = (d.name + ' ' + d.path + ' ' + (d.tags || []).join(' ')).toLowerCase();
          if (hay.indexOf(searchQuery) < 0) return false;
        }
        return true;
      });

      var host = mask.querySelector('#kcPickerItems');
      if (!list.length) {
        host.innerHTML = '<div class="kc-empty" style="padding:36px 10px;"><b>暂无符合条件的文档</b><p>请切换左侧空间目录或调整搜索关键字</p></div>';
        return;
      }

      host.innerHTML = list.map(function (doc) {
        var alreadyLinked = (doc.tags || []).indexOf(tagName) > -1;
        var editable = DM.canEditDocTags(doc, viewer);
        var disabled = alreadyLinked || !editable;
        var checked = alreadyLinked || selectedUids.has(doc.uid);
        var conflicts = !alreadyLinked ? DM.findConflictsForAdd(doc, tagName) : [];
        var lv = DM.getDocLevel(doc);

        return (
          '<label class="kc-picker-item' + (disabled ? ' disabled' : '') + '">' +
          '  <input type="checkbox" data-kc-pick="' + esc(doc.uid) + '"' + (checked ? ' checked' : '') + (disabled ? ' disabled' : '') + '>' +
          '  <div class="kc-picker-item-main">' +
          '    <div class="kc-picker-item-head">' +
          '      <b>' + esc(doc.name) + '</b>' +
          levelBadgeHtml(lv) +
          (alreadyLinked ? '<span class="kc-picker-badge linked">已关联</span>' : '') +
          (!alreadyLinked && !editable ? '<span class="kc-picker-badge no-edit">无编辑权限</span>' : '') +
          (conflicts.length ? '<span class="kc-picker-badge conflict" title="提交时将按互斥规则拦截">含互斥标签：' + esc(conflicts.join('、')) + '</span>' : '') +
          '    </div>' +
          '    <div class="kc-picker-item-sub">' +
          '      <span>' + esc(doc.path || doc.space) + '</span>' +
          '      <span>责任人：' + esc(doc.owner || '陈宇') + '</span>' +
          ((doc.tags || []).length ? '<span>已有标签：' + esc(doc.tags.join('、')) + '</span>' : '<span>暂无标签</span>') +
          '    </div>' +
          '  </div>' +
          '</label>'
        );
      }).join('');

      host.querySelectorAll('[data-kc-pick]').forEach(function (cb) {
        cb.addEventListener('change', function () {
          var uid = cb.dataset.kcPick;
          if (cb.checked) selectedUids.add(uid);
          else selectedUids.delete(uid);
          mask.querySelector('#kcPickerError').hidden = true;
          updateSubmitBtn();
        });
      });
    }

    function updateSubmitBtn() {
      var btn = mask.querySelector('#kcPickerSubmit');
      btn.disabled = selectedUids.size === 0;
      btn.textContent = '确认关联（' + selectedUids.size + '）';
    }

    mask.querySelector('#kcPickerSearch').addEventListener('input', function (e) {
      searchQuery = e.target.value.trim().toLowerCase();
      renderCandidates();
    });

    mask.querySelector('#kcPickerSubmit').addEventListener('click', function () {
      var res = DM.addTagToDocs(tagName, Array.from(selectedUids), viewer);
      var errEl = mask.querySelector('#kcPickerError');
      if (!res.ok) {
        errEl.innerHTML = '<b>关联失败，已拦截以下冲突/权限问题（未修改任何原标签）：</b><ul>' +
          res.errors.map(function (msg) { return '<li>' + esc(msg) + '</li>'; }).join('') +
          '</ul>';
        errEl.hidden = false;
        return;
      }
      close();
      renderAll();
      showToast('关联知识成功', '已为 ' + res.count + ' 篇文档打上【' + tagName + '】标签，计数已实时刷新');
    });

    renderSpaces();
    renderCandidates();
    updateSubmitBtn();
  }

  // Tree click handling (capture phase on treeHost so it cleanly overrides portal-tags-v15's 2-level click)
  treeHost.addEventListener('click', function (e) {
    var grant = e.target.closest('[data-kc-grant]');
    if (grant) {
      e.stopPropagation();
      if (grant.disabled) return;
      KT.policy(grant.dataset.tagLevel, grant.dataset.tagName, grant.dataset.tagType);
      return;
    }

    var toggle = e.target.closest('[data-kc-toggle]');
    if (toggle) {
      e.stopPropagation();
      var key = toggle.dataset.kcToggle;
      if (state.collapsedNodes.has(key)) state.collapsedNodes.delete(key);
      else state.collapsedNodes.add(key);
      renderTree();
      return;
    }

    var row = e.target.closest('[data-kc-node]');
    if (!row) return;
    e.stopPropagation();

    state.selectedLevel = row.dataset.kcNode;
    state.selectedType = row.dataset.kcType || '';
    state.selectedSubset = row.dataset.kcSubset || '';
    state.selectedTag = row.dataset.kcTag || '';
    state.checkedUids.clear();

    if (state.mode === 'manage') {
      // Sync filter in original tag list view too
      var typeSel = document.getElementById('tagv15TypeFilter');
      var subSel = document.getElementById('tagv15SubsetFilter');
      var nameInp = document.getElementById('tagv15NameFilter');
      var queryBtn = document.getElementById('tagv15Query');
      if (typeSel && subSel && nameInp && queryBtn) {
        typeSel.value = state.selectedType || '';
        subSel.value = state.selectedLevel === '标签类型' ? '' : (state.selectedSubset || '');
        nameInp.value = state.selectedLevel === '标签' ? state.selectedTag : '';
        queryBtn.click();
      }
    }

    renderTree();
    renderCollectionPane();
  }, true);

  // Override tree search input to use our 3-level tree renderer
  var treeSearch = document.getElementById('tagv15TreeSearch');
  if (treeSearch) {
    treeSearch.addEventListener('input', function () {
      renderTree();
    });
  }

  function renderAll() {
    syncOriginalTableStates();
    renderTree();
    renderCollectionPane();
  }

  // Listen for policy / tag mutations / cross-tab document renames
  window.addEventListener('knora:tag-policy', renderAll);
  window.addEventListener('knora:tags-mutated', renderAll);
  window.addEventListener('knora:doc-renamed', renderAll);
  window.addEventListener('storage', function (e) {
    if (e.key === 'knora:doc-management-batch1:v1' || e.key === 'knora-tag-governance-v1' || e.key === 'knora:doc-security-level:v1') {
      renderAll();
    }
  });

  // Initial mount: default to Knowledge Collections view with a specific tag selected so both tree & actions are immediately clear
  setMode('collections');
  renderAll();
})();
