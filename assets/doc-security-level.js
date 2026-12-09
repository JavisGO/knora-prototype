(function () {
  'use strict';

  var STORAGE_KEY = 'knora:doc-security-level:v1';

  var LEVELS = {
    public: {
      key: 'public',
      label: '公开',
      badge: '公开',
      shortDesc: '全企业可见、可检索、可问答、可下载，无需单独授权',
      impactTip: '调整为「公开」后，将绕过空间与角色限制，全企业成员均可直接查看、检索与下载（免审批即时生效）。'
    },
    normal: {
      key: 'normal',
      label: '普通',
      badge: '普通',
      shortDesc: '默认/存量密级，沿用现行空间开关、部门角色与单独授权',
      impactTip: '「普通」沿用现行空间「允许上级成员查看数据」开关、上级管理员默认可见、部门自定义角色与单独授权机制。'
    },
    secret: {
      key: 'secret',
      label: '秘密',
      badge: '🔒 秘密',
      shortDesc: '阻断一切默认穿透（含上级管理员），仅点对点授权可见且禁止下载',
      impactTip: '调整为「秘密」后，空间上级开关、上级管理员及部门角色默认可见权限将立即失效，仅上传者、本部门管理员及点对点被授权人可见，且一刀切禁止下载（免审批即时生效）。'
    }
  };

  var LEVEL_ORDER = ['public', 'normal', 'secret'];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function normalizeDocKey(nameOrId) {
    return String(nameOrId || '').trim().replace(/\s+/g, ' ');
  }

  function loadMap() {
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') return parsed;
      }
    } catch (e) {}
    return {};
  }

  function saveMap(map) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch (e) {}
  }

  // 预设少量典型示例文档为公开/秘密，其余所有存量文档均默认为「普通」
  function defaultLevelFor(name) {
    var n = normalizeDocKey(name);
    if (!n) return 'normal';
    if (/下一步计划模板|标准模板|公开规范|制度汇编/.test(n)) return 'public';
    if (/风险|核心|机密|秘密|合同|报价|薪资|底价/.test(n)) return 'secret';
    return 'normal';
  }

  function getLevel(docName, docId) {
    var map = loadMap();
    var kName = normalizeDocKey(docName);
    var kId = normalizeDocKey(docId);
    if (kName && LEVELS[map[kName]]) return map[kName];
    if (kId && LEVELS[map[kId]]) return map[kId];
    return defaultLevelFor(kName || kId);
  }

  function setLevel(docName, level, docId) {
    if (!LEVELS[level]) return;
    var map = loadMap();
    var kName = normalizeDocKey(docName);
    var kId = normalizeDocKey(docId);
    if (kName) map[kName] = level;
    if (kId) map[kId] = level;
    saveMap(map);
    scheduleEnhance();
  }

  function createBadge(level) {
    var meta = LEVELS[level] || LEVELS.normal;
    var span = document.createElement('span');
    span.className = 'dsl-badge dsl-badge-' + meta.key;
    span.setAttribute('data-dsl-badge', meta.key);
    span.title = '文档密级：' + meta.label + ' — ' + meta.shortDesc;
    span.textContent = meta.badge;
    return span;
  }

  function showToast(msg, isWarn) {
    var old = document.querySelector('.dsl-toast');
    if (old) old.remove();
    var el = document.createElement('div');
    el.className = 'dsl-toast' + (isWarn ? ' warn' : '');
    el.textContent = msg;
    document.body.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.remove();
    }, 2800);
  }

  // 渲染 3 级单选卡片 HTML
  function renderLevelCardsHtml(radioName, currentLevel) {
    return (
      '<div class="dsl-level-cards">' +
      LEVEL_ORDER.map(function (key) {
        var item = LEVELS[key];
        var checked = key === currentLevel;
        return (
          '<label class="dsl-level-card' +
          (checked ? ' active-' + key : '') +
          '" data-dsl-card="' +
          key +
          '">' +
          '<input type="radio" name="' +
          esc(radioName) +
          '" value="' +
          key +
          '"' +
          (checked ? ' checked' : '') +
          '>' +
          '<span class="dsl-level-card-title">' +
          esc(item.badge) +
          (key === 'normal' ? ' <small style="font-weight:400;color:#667085;">(默认)</small>' : '') +
          '</span>' +
          '<span class="dsl-level-card-desc">' +
          esc(item.shortDesc) +
          '</span>' +
          '</label>'
        );
      }).join('') +
      '</div>'
    );
  }

  function bindLevelCards(container, radioName, onChange) {
    function sync(val) {
      container.querySelectorAll('.dsl-level-card').forEach(function (card) {
        var k = card.getAttribute('data-dsl-card');
        card.className = 'dsl-level-card' + (k === val ? ' active-' + k : '');
      });
      var tipEl = container.querySelector('[data-dsl-tip]');
      if (tipEl && LEVELS[val]) {
        tipEl.className = 'dsl-level-tip tip-' + val;
        tipEl.textContent = LEVELS[val].impactTip;
      }
      if (onChange) onChange(val);
    }

    container.querySelectorAll('input[name="' + radioName + '"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        if (radio.checked) sync(radio.value);
      });
    });
  }

  // 独立「调整密级」弹窗（列表更多菜单 & 文档详情页共用）
  function openAdjustModal(docName, docId, onDone) {
    var existing = document.querySelector('.dsl-modal-mask');
    if (existing) existing.remove();

    var current = getLevel(docName, docId);
    var selected = current;

    var mask = document.createElement('div');
    mask.className = 'dsl-modal-mask';
    mask.setAttribute('role', 'dialog');
    mask.setAttribute('aria-modal', 'true');
    mask.innerHTML =
      '<section class="dsl-modal">' +
      '  <header class="dsl-modal-header">' +
      '    <h3>调整文档密级</h3>' +
      '    <button type="button" class="dsl-modal-close" data-dsl-close aria-label="关闭">×</button>' +
      '  </header>' +
      '  <div class="dsl-modal-body">' +
      '    <div class="dsl-modal-doc">' +
      '      <span class="dsl-modal-doc-name" title="' + esc(docName) + '">' + esc(docName) + '</span>' +
      '      <span class="dsl-badge dsl-badge-' + current + '">当前：' + esc(LEVELS[current].badge) + '</span>' +
      '    </div>' +
      renderLevelCardsHtml('dsl-adjust-level', current) +
      '    <div class="dsl-level-tip tip-' + current + '" data-dsl-tip>' + esc(LEVELS[current].impactTip) + '</div>' +
      '  </div>' +
      '  <footer class="dsl-modal-footer">' +
      '    <button type="button" class="dsl-btn" data-dsl-close>取消</button>' +
      '    <button type="button" class="dsl-btn dsl-btn-primary" data-dsl-confirm>确定调整（免审批生效）</button>' +
      '  </footer>' +
      '</section>';

    document.body.appendChild(mask);

    function close() {
      if (mask.parentNode) mask.remove();
    }

    mask.addEventListener('click', function (e) {
      if (e.target === mask || e.target.closest('[data-dsl-close]')) close();
    });

    bindLevelCards(mask, 'dsl-adjust-level', function (val) {
      selected = val;
    });

    mask.querySelector('[data-dsl-confirm]').addEventListener('click', function () {
      setLevel(docName, selected, docId);
      close();
      showToast('已将「' + docName + '」密级调整为【' + LEVELS[selected].label + '】并即时生效');
      if (typeof onDone === 'function') onDone(selected);
    });
  }

  // ==================== 1. 空间与资源页 (portal-resources.html) ====================
  var currentFilterLevel = 'all';

  function extractDocInfoFromRow(row) {
    var link = row.querySelector('.pr2-doc-name a[href*="portal-document-detail.html"]');
    if (!link) return null;
    var name = normalizeDocKey(link.textContent);
    var docId = '';
    try {
      var u = new URL(link.getAttribute('href'), window.location.href);
      docId = u.searchParams.get('doc') || '';
    } catch (e) {}
    return { link: link, name: name, docId: docId };
  }

  function enhanceResourcesList() {
    var page = document.body.getAttribute('data-page');
    if (page !== 'resources') return;

    // 1.1 插入密级筛选下拉框
    var searchForm = document.getElementById('pr2DocSearch');
    if (searchForm && !document.getElementById('dslLevelFilter')) {
      var select = document.createElement('select');
      select.id = 'dslLevelFilter';
      select.className = 'dsl-filter-select';
      select.setAttribute('aria-label', '按密级筛选');
      select.innerHTML =
        '<option value="all">全部密级</option>' +
        '<option value="public">公开</option>' +
        '<option value="normal">普通</option>' +
        '<option value="secret">🔒 秘密</option>';
      select.value = currentFilterLevel;
      select.addEventListener('change', function () {
        currentFilterLevel = select.value;
        applyListFilter();
      });
      searchForm.parentNode.insertBefore(select, searchForm);
    }

    // 1.2 为文档表格注入独立「密级」表头列与数据列（不再挂在文件名后面）
    document.querySelectorAll('.pr2-table').forEach(function (table) {
      if (table.classList.contains('recycle-table')) return;
      var hasDocRows = !!table.querySelector('.pr2-tr .pr2-doc-name a[href*="portal-document-detail.html"]');
      if (!hasDocRows) return;

      table.classList.add('dsl-has-level-col');

      // 表头插入「密级」列（紧跟第 2 列名称列）
      var th = table.querySelector('.pr2-th');
      if (th && !th.querySelector('[data-dsl-col="head"]')) {
        var headCell = document.createElement('span');
        headCell.setAttribute('data-dsl-col', 'head');
        headCell.textContent = '密级';
        var secondChild = th.children[1];
        if (secondChild) secondChild.insertAdjacentElement('afterend', headCell);
        else th.appendChild(headCell);
      }

      // 每一行插入密级单元格（目录行显示 —，文档行显示密级徽章）
      table.querySelectorAll('.pr2-tr').forEach(function (row) {
        var nameCol = row.children[1];
        if (!nameCol) return;

        // 清理可能残留的名称旁徽章
        var inlineBadge = nameCol.querySelector('[data-dsl-badge]');
        if (inlineBadge) inlineBadge.remove();

        var cell = row.querySelector('[data-dsl-col="cell"]');
        if (!cell) {
          cell = document.createElement('span');
          cell.className = 'dsl-col-cell';
          cell.setAttribute('data-dsl-col', 'cell');
          nameCol.insertAdjacentElement('afterend', cell);
        }

        if (row.classList.contains('pr2-folder')) {
          cell.classList.add('dsl-col-empty');
          cell.textContent = '—';
          return;
        }

        var info = extractDocInfoFromRow(row);
        if (!info) {
          cell.classList.add('dsl-col-empty');
          cell.textContent = '—';
          return;
        }

        var level = getLevel(info.name, info.docId);
        row.setAttribute('data-dsl-doc-name', info.name);
        row.setAttribute('data-dsl-doc-id', info.docId);
        row.setAttribute('data-dsl-level', level);

        var oldBadge = cell.querySelector('[data-dsl-badge]');
        if (!oldBadge || oldBadge.getAttribute('data-dsl-badge') !== level) {
          cell.classList.remove('dsl-col-empty');
          cell.innerHTML = '';
          cell.appendChild(createBadge(level));
        }

        // 在行内更多菜单 .pr2-row-menu 插入独立「调整密级」按钮（仅非只读场景）
        var menu = row.querySelector('.pr2-row-menu');
        if (menu) {
          var adjustBtn = menu.querySelector('[data-dsl-adjust]');
          if (!adjustBtn) {
            adjustBtn = document.createElement('button');
            adjustBtn.type = 'button';
            adjustBtn.setAttribute('data-dsl-adjust', '1');
            adjustBtn.textContent = '调整密级';
            adjustBtn.addEventListener('click', function (e) {
              e.stopPropagation();
              menu.classList.remove('open');
              openAdjustModal(info.name, info.docId);
            });
            var authBtn = menu.querySelector('[data-doc-authorize],[data-enterprise-doc-authorize]');
            if (authBtn && authBtn.nextSibling) {
              menu.insertBefore(adjustBtn, authBtn.nextSibling);
            } else {
              menu.insertBefore(adjustBtn, menu.firstChild);
            }
          }

          // 处理行内下载按钮禁用态
          var dlBtn = menu.querySelector('[data-enterprise-doc-download],[data-doc-download]');
          if (dlBtn) {
            if (level === 'secret') {
              dlBtn.classList.add('dsl-download-blocked');
              dlBtn.setAttribute('title', '秘密文档一律禁止下载');
              dlBtn.textContent = '下载（秘密禁止）';
            } else {
              dlBtn.classList.remove('dsl-download-blocked');
              dlBtn.removeAttribute('title');
              dlBtn.textContent = '下载';
            }
          }
        }
      });
    });

    applyListFilter();
  }

  function applyListFilter() {
    var rows = document.querySelectorAll('.pr2-tr[data-dsl-level]');
    rows.forEach(function (row) {
      var lv = row.getAttribute('data-dsl-level');
      if (currentFilterLevel === 'all' || lv === currentFilterLevel) {
        row.style.display = '';
      } else {
        row.style.display = 'none';
      }
    });
  }

  // 1.3 上传弹窗 (.ku-modal) 注入密级单选（默认普通）
  function enhanceUploadModal() {
    document.querySelectorAll('.ku-modal').forEach(function (modal) {
      if (modal.getAttribute('data-dsl-upload-mounted') === '1') return;
      var headerH2 = modal.querySelector('header h2');
      if (!headerH2 || headerH2.textContent.indexOf('上传到部门') === -1) return;

      modal.setAttribute('data-dsl-upload-mounted', '1');
      var selectedLevel = 'normal';

      var block = document.createElement('section');
      block.className = 'dsl-upload-block';
      block.innerHTML =
        '<div class="dsl-upload-head">' +
        '  <b>文档密级（权限前置）</b>' +
        '  <span>默认「普通」，上传人可按需调整</span>' +
        '</div>' +
        renderLevelCardsHtml('dsl-upload-level', 'normal') +
        '<div class="dsl-level-tip tip-normal" data-dsl-tip>' + esc(LEVELS.normal.impactTip) + '</div>';

      var anchor = modal.querySelector('.md-upload') || modal.querySelector('footer');
      if (anchor) anchor.parentNode.insertBefore(block, anchor);

      bindLevelCards(block, 'dsl-upload-level', function (val) {
        selectedLevel = val;
      });

      // 提交上传时记录新上传文件的密级
      var submitBtn = modal.querySelector('.ku-submit');
      if (submitBtn) {
        submitBtn.addEventListener(
          'click',
          function () {
            var fileItems = modal.querySelectorAll('.ku-files strong, .ku-files .ku-file-name, .ku-files b');
            fileItems.forEach(function (el) {
              var fname = normalizeDocKey(el.textContent);
              if (fname) setLevel(fname, selectedLevel);
            });
            // 同时监听输入控件里的 files
            var fileInput = modal.querySelector('input[type="file"]');
            if (fileInput && fileInput.files && fileInput.files.length) {
              Array.prototype.forEach.call(fileInput.files, function (f) {
                if (f && f.name) setLevel(f.name, selectedLevel);
              });
            }
            window.__dslLastUploadLevel = selectedLevel;
          },
          true
        );
      }
    });
  }

  var lastAuthTarget = { name: '', level: '' };

  // 1.4 授权弹窗 (.mine-share-modal) 联动约束
  function enhanceAuthModal() {
    document.querySelectorAll('.mine-share-modal').forEach(function (modal) {
      if (modal.getAttribute('data-dsl-auth-mounted') === '1') return;
      var resName = normalizeDocKey(modal.getAttribute('data-auth-resource-name') || lastAuthTarget.name || '');

      // 批量授权时检查勾选行是否含秘密文档
      var level = 'normal';
      if (!resName || /^已选择\s*\d+\s*个文档$/.test(resName)) {
        var checkedSecret = false;
        document.querySelectorAll('.pr2-tr[data-dsl-level="secret"]').forEach(function (r) {
          var cb = r.querySelector('input[type="checkbox"]');
          if (cb && cb.checked) checkedSecret = true;
        });
        if (checkedSecret) level = 'secret';
        else if (lastAuthTarget.level) level = lastAuthTarget.level;
      } else {
        level = getLevel(resName);
      }

      modal.setAttribute('data-dsl-auth-mounted', '1');

      if (level === 'secret') {
        var banner = document.createElement('div');
        banner.className = 'dsl-auth-banner secret';
        banner.innerHTML =
          '<span>🔒</span><span><b>秘密文档权限约束：</b>仅支持点对点授予「查看」权限，禁止授予下载权限（已自动锁定「查看」）。</span>';
        var header = modal.querySelector('header');
        if (header) header.insertAdjacentElement('afterend', banner);
        else modal.insertBefore(banner, modal.firstChild);

        modal.querySelectorAll('input[type="radio"]').forEach(function (r) {
          var val = String(r.value || '');
          if (val.indexOf('下载') !== -1) {
            r.checked = false;
            r.disabled = true;
            if (r.parentElement) {
              r.parentElement.style.opacity = '0.45';
              r.parentElement.style.cursor = 'not-allowed';
              r.parentElement.title = '秘密文档禁止授予下载权限';
            }
          } else if (val === '查看' || val === '仅查看') {
            r.checked = true;
          }
        });
      } else if (level === 'public') {
        var pubBanner = document.createElement('div');
        pubBanner.className = 'dsl-auth-banner public';
        pubBanner.innerHTML =
          '<span>🌐</span><span><b>公开文档提示：</b>当前文档密级为「公开」，已对全企业成员开放查看与下载，无需额外单独授权。</span>';
        var header2 = modal.querySelector('header');
        if (header2) header2.insertAdjacentElement('afterend', pubBanner);
        else modal.insertBefore(pubBanner, modal.firstChild);
      }
    });
  }

  // ==================== 2. 文档详情页 (portal-document-detail.html) ====================
  function enhanceDocumentDetail() {
    if (document.body.getAttribute('data-page') !== 'document-detail') return;
    var head = document.querySelector('.doc-viewer-head');
    if (!head) return;

    var h1 = head.querySelector('h1');
    if (!h1) return;

    // 读取文档名（去除徽章文本）
    var docName = h1.getAttribute('data-dsl-raw-name');
    if (!docName) {
      docName = normalizeDocKey(h1.textContent);
      h1.setAttribute('data-dsl-raw-name', docName);
    }
    var docId = '';
    try {
      docId = new URLSearchParams(window.location.search).get('doc') || '';
    } catch (e) {}

    var level = getLevel(docName, docId);
    head.setAttribute('data-dsl-doc-name', docName);
    head.setAttribute('data-dsl-doc-id', docId);
    head.setAttribute('data-dsl-level', level);

    // 标题旁密级徽章
    var oldBadge = h1.querySelector('[data-dsl-badge]');
    if (!oldBadge || oldBadge.getAttribute('data-dsl-badge') !== level) {
      if (oldBadge) oldBadge.remove();
      h1.appendChild(createBadge(level));
    }

    // 顶部操作栏独立「调整密级」按钮
    var nav = head.querySelector('nav');
    if (nav && !nav.querySelector('[data-dsl-detail-adjust]')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dsl-detail-btn';
      btn.setAttribute('data-dsl-detail-adjust', '1');
      btn.textContent = '🛡 调整密级';
      btn.addEventListener('click', function () {
        openAdjustModal(docName, docId);
      });
      nav.insertBefore(btn, nav.firstChild);
    }

    // 秘密文档禁用下载按钮
    var dlBtn = head.querySelector('[data-doc-action="download"]');
    if (dlBtn) {
      if (level === 'secret') {
        dlBtn.classList.add('dsl-download-blocked');
        dlBtn.setAttribute('disabled', 'disabled');
        dlBtn.setAttribute('title', '秘密文档一律禁止下载');
        dlBtn.textContent = '🔒 禁止下载';
      } else {
        dlBtn.classList.remove('dsl-download-blocked');
        dlBtn.removeAttribute('disabled');
        dlBtn.removeAttribute('title');
        dlBtn.textContent = '⇩ 下载';
      }
    }
  }

  // ==================== 3. 项目管理页 (portal-projects.html) ====================
  function enhanceProjectsPage() {
    if (document.body.getAttribute('data-page') !== 'projects') return;

    document.querySelectorAll('.pv2-resource-list').forEach(function (list) {
      var head = list.querySelector('.pv2-document-head.owned');
      var rows = list.querySelectorAll('.pv2-document-row.owned');
      if (!head || !rows.length) return;

      list.classList.add('dsl-has-level-col');

      if (!head.querySelector('[data-dsl-col="head"]')) {
        var headCell = document.createElement('span');
        headCell.setAttribute('data-dsl-col', 'head');
        headCell.textContent = '密级';
        var firstHead = head.children[0];
        if (firstHead) firstHead.insertAdjacentElement('afterend', headCell);
        else head.appendChild(headCell);
      }

      rows.forEach(function (row) {
        var firstCol = row.children[0];
        if (!firstCol) return;

        var inlineBadge = firstCol.querySelector('[data-dsl-badge]');
        if (inlineBadge) inlineBadge.remove();

        var cell = row.querySelector('[data-dsl-col="cell"]');
        if (!cell) {
          cell = document.createElement('span');
          cell.className = 'dsl-col-cell';
          cell.setAttribute('data-dsl-col', 'cell');
          firstCol.insertAdjacentElement('afterend', cell);
        }

        var link = row.querySelector('a[href*="portal-document-detail.html"]');
        if (!link) {
          cell.classList.add('dsl-col-empty');
          cell.textContent = '—';
          return;
        }

        var nameSpan = link.querySelector('span');
        var docName = normalizeDocKey(nameSpan ? nameSpan.textContent : link.textContent);
        var docId = '';
        try {
          var u = new URL(link.getAttribute('href'), window.location.href);
          docId = u.searchParams.get('doc') || '';
        } catch (e) {}
        var level = getLevel(docName, docId);

        row.setAttribute('data-dsl-doc-name', docName);
        row.setAttribute('data-dsl-level', level);

        var oldBadge = cell.querySelector('[data-dsl-badge]');
        if (!oldBadge || oldBadge.getAttribute('data-dsl-badge') !== level) {
          cell.classList.remove('dsl-col-empty');
          cell.innerHTML = '';
          cell.appendChild(createBadge(level));
        }

        row.querySelectorAll('button').forEach(function (b) {
          if (b.textContent.indexOf('下载') !== -1) {
            if (level === 'secret') {
              b.classList.add('dsl-download-blocked');
              b.setAttribute('disabled', 'disabled');
              b.setAttribute('title', '秘密文档禁止下载');
            } else {
              b.classList.remove('dsl-download-blocked');
              b.removeAttribute('disabled');
            }
          }
        });
      });
    });
  }

  // ==================== 4. 工作台审批中心 (portal-mine.html) ====================
  function enhanceApprovalModal() {
    if (document.body.getAttribute('data-page') !== 'mine') return;

    document.querySelectorAll('.approval-v2-modal-resources').forEach(function (container) {
      var section = container.closest('.approval-v2-modal-section');
      if (!section) return;

      var editable = !!container.querySelector('.approval-scope-check');
      var hasDoc = false;
      var pendingAdjustments = {};

      Array.prototype.forEach.call(container.children, function (itemEl) {
        // 识别文档类条目（跳过纯数据表/数据库/目录等非文档项）
        var text = itemEl.textContent || '';
        if (/\b数据表\b|数据库|目录\s*·/.test(text) && !/\.(pdf|docx?|xlsx?|pptx?|md|txt)\b/i.test(text)) return;

        var titleEl = itemEl.querySelector('b, strong, .approval-resource-name') || itemEl.querySelector('a');
        if (!titleEl) return;
        var docName = titleEl.getAttribute('data-dsl-raw-name');
        if (!docName) {
          docName = normalizeDocKey(titleEl.textContent);
          if (!docName) return;
          titleEl.setAttribute('data-dsl-raw-name', docName);
        }
        hasDoc = true;

        var level = getLevel(docName);
        if (!itemEl.querySelector('[data-dsl-approval-wrap]')) {
          var wrap = document.createElement('span');
          wrap.className = 'dsl-approval-control';
          wrap.setAttribute('data-dsl-approval-wrap', '1');

          if (editable) {
            wrap.innerHTML =
              '<label>密级：</label>' +
              '<select class="dsl-approval-select level-' + level + '" data-dsl-approval-doc="' + esc(docName) + '">' +
              '  <option value="public"' + (level === 'public' ? ' selected' : '') + '>公开</option>' +
              '  <option value="normal"' + (level === 'normal' ? ' selected' : '') + '>普通</option>' +
              '  <option value="secret"' + (level === 'secret' ? ' selected' : '') + '>🔒 秘密</option>' +
              '</select>';
            var sel = wrap.querySelector('select');
            sel.addEventListener('change', function () {
              var v = sel.value;
              sel.className = 'dsl-approval-select level-' + v;
              pendingAdjustments[docName] = v;
              setLevel(docName, v);
              showToast('审批复核：已将「' + docName + '」密级调整为【' + LEVELS[v].label + '】');
            });
          } else {
            wrap.appendChild(createBadge(level));
          }

          titleEl.insertAdjacentElement('afterend', wrap);
        }
      });

      if (hasDoc && editable && !section.querySelector('.dsl-approval-banner')) {
        var banner = document.createElement('div');
        banner.className = 'dsl-approval-banner';
        banner.innerHTML =
          '<b>文档密级复核：</b>审批人可直接在下方调整每份文档的密级（公开 / 普通 / 秘密），审批通过后将按调整后的密级生效。';
        container.parentNode.insertBefore(banner, container);
      }
    });
  }

  // ==================== 全局下载拦截与授权目标追踪（捕获阶段） ====================
  document.addEventListener(
    'click',
    function (e) {
      // 0. 记录即将打开授权弹窗的目标文档名与密级
      var authTrigger = e.target.closest('[data-enterprise-doc-authorize],[data-doc-authorize],[data-pr2-action="authorize"]');
      if (authTrigger) {
        var authRow = authTrigger.closest('.pr2-tr');
        if (authRow) {
          lastAuthTarget = {
            name: authRow.getAttribute('data-dsl-doc-name') || '',
            level: authRow.getAttribute('data-dsl-level') || 'normal'
          };
        }
      } else if (e.target.closest('[data-batch-action="authorize"]')) {
        lastAuthTarget = { name: '', level: '' };
      }

      // 1. 列表行内下载按钮拦截
      var rowDl = e.target.closest('[data-enterprise-doc-download],[data-doc-download]');
      if (rowDl) {
        var row = rowDl.closest('.pr2-tr');
        if (row && row.getAttribute('data-dsl-level') === 'secret') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          showToast('「' + (row.getAttribute('data-dsl-doc-name') || '该文档') + '」为秘密密级，一律禁止下载', true);
          return;
        }
      }

      // 2. 批量下载按钮拦截
      var batchDl = e.target.closest('[data-batch-more="download"]');
      if (batchDl) {
        var secretNames = [];
        document.querySelectorAll('.pr2-tr[data-dsl-level="secret"]').forEach(function (r) {
          var cb = r.querySelector('input[type="checkbox"]');
          if (cb && cb.checked) secretNames.push(r.getAttribute('data-dsl-doc-name') || '秘密文档');
        });
        if (secretNames.length > 0) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          showToast('已选文档包含秘密密级（' + secretNames[0] + ' 等），秘密文档一律禁止下载', true);
          return;
        }
      }

      // 3. 文档详情页下载按钮拦截
      var detailDl = e.target.closest('[data-doc-action="download"]');
      if (detailDl) {
        var head = document.querySelector('.doc-viewer-head');
        if (head && head.getAttribute('data-dsl-level') === 'secret') {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          showToast('当前文档为「秘密」密级，一律禁止下载', true);
          return;
        }
      }
    },
    true
  );

  // ==================== 调度与观察 ====================
  var rafId = null;
  function runAll() {
    rafId = null;
    enhanceResourcesList();
    enhanceUploadModal();
    enhanceAuthModal();
    enhanceDocumentDetail();
    enhanceProjectsPage();
    enhanceApprovalModal();
  }

  function scheduleEnhance() {
    if (rafId) return;
    rafId = requestAnimationFrame(runAll);
  }

  function init() {
    runAll();
    var observer = new MutationObserver(function () {
      scheduleEnhance();
    });
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

  window.KnoraDocSecurity = {
    LEVELS: LEVELS,
    getLevel: getLevel,
    setLevel: setLevel,
    openAdjustModal: openAdjustModal,
    refresh: runAll
  };
})();
