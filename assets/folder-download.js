/* ==================== 文档目录下载（PRD-文档目录下载 v1.0 · 原型核心模块） ====================
 * 架构：独立模块叠加（与 doc-security-level.js 一致），通过 window.KnoraResourceDownloadContext
 * 与 window.KnoraSpaceRolePerm 只读桥接 portal-resources-v2 / portal-space-management，不改动既有交互。
 * 覆盖：四类预检场景（直接打包 / 确认弹窗 / 全部不可下载拦截 / 超限拦截）、角色三档联动、
 * 未发布与已归档按需勾选、纯前端 store-mode ZIP（UTF-8 文件名 EFS）。
 * 仅作用于 portal-resources.html（body[data-page="resources"]），不改动 portal-projects.html。
 */
(function () {
  'use strict';

  if (document.body.getAttribute('data-page') !== 'resources') return;

  var CTX = window.KnoraResourceDownloadContext;
  var PERM = window.KnoraSpaceRolePerm;
  if (!CTX) return;

  var LIMIT_FILES = 500;
  var LIMIT_MB = 500;
  var EXCLUDE_LIST_CAP = 50;

  var ROLE_OPTIONS = [
    { key: 'admin', label: '本部门管理员' },
    { key: 'member-download', label: '普通成员 · 允许查看、下载' },
    { key: 'member-view', label: '普通成员 · 查看' },
    { key: 'member-assign', label: '普通成员 · 按管理员分配' }
  ];

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function levelLabel(level) {
    return level === 'public' ? '公开' : level === 'secret' ? '秘密' : '普通';
  }

  function roleLabel(key) {
    var found = ROLE_OPTIONS.filter(function (o) { return o.key === key; })[0];
    return found ? found.label : key;
  }

  function permToRoleKey(perm) {
    return perm === 'download' ? 'member-download' : perm === 'assign' ? 'member-assign' : 'member-view';
  }

  function roleKeyToPerm(key) {
    return key === 'member-download' ? 'download' : key === 'member-assign' ? 'assign' : 'view';
  }

  /* ---------- Toast / 进度 ---------- */
  function toast(msg, warn) {
    var old = document.querySelector('.fddl-toast');
    if (old) old.remove();
    var el = document.createElement('div');
    el.className = 'fddl-toast' + (warn ? ' warn' : '');
    el.textContent = msg;
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.classList.add('show'); });
    setTimeout(function () { if (el.parentNode) el.remove(); }, 3200);
  }

  function showProgress(text) {
    hideProgress();
    var el = document.createElement('div');
    el.className = 'fddl-progress';
    el.id = 'fddlProgress';
    el.innerHTML = '<i class="fddl-spinner"></i><span>' + esc(text) + '</span>';
    document.body.appendChild(el);
  }

  function hideProgress() {
    var el = document.getElementById('fddlProgress');
    if (el) el.remove();
  }

  /* ---------- 大小解析 ---------- */
  function parseSizeMB(size) {
    var m = String(size == null ? '' : size).replace(/,/g, '').match(/([\d.]+)\s*(GB|MB|KB|TB|B)?/i);
    if (!m) return 0;
    var v = parseFloat(m[1]) || 0;
    var unit = (m[2] || 'MB').toUpperCase();
    if (unit === 'TB') return v * 1024 * 1024;
    if (unit === 'GB') return v * 1024;
    if (unit === 'KB') return v / 1024;
    if (unit === 'B') return v / 1024 / 1024;
    return v;
  }

  function fmtSize(mb) {
    if (mb >= 1024) return (mb / 1024).toFixed(2) + ' GB';
    if (mb >= 1) return mb.toFixed(2) + ' MB';
    return Math.max(1, Math.round(mb * 1024)) + ' KB';
  }

  function sumMB(items) {
    return items.reduce(function (s, it) { return s + (it.sizeMB || 0); }, 0);
  }

  /* ---------- 演示身份 ---------- */
  function identity(scope, space) {
    if (scope === 'personal') return { personal: true, admin: false, perm: 'download', label: '个人空间所有者' };
    var key = PERM ? PERM.getActiveDemoRole(space) : 'admin';
    if (key === 'admin') return { personal: false, admin: true, perm: 'download', label: '本部门管理员', key: key };
    return { personal: false, admin: false, perm: roleKeyToPerm(key), label: roleLabel(key), key: key };
  }

  /* ---------- 目录树扫描 ---------- */
  function folderLeaf(value) {
    var parts = String(value || '').split(' / ');
    return value ? parts[parts.length - 1] : '';
  }

  function collectSubtree(scope, space, rootName) {
    var parents = scope === 'personal' ? CTX.personalFolderParents() : CTX.enterpriseFolderParents(space);
    var all = scope === 'personal' ? CTX.personalFolders() : CTX.enterpriseFolders(space);
    var set = {}, queue = [rootName];
    var candidates = all.concat(Object.keys(parents));
    while (queue.length) {
      var cur = queue.pop();
      if (set[cur]) continue;
      set[cur] = true;
      candidates.forEach(function (name) { if (parents[name] === cur && !set[name]) queue.push(name); });
    }
    return set;
  }

  function trailToRoot(scope, space, leafName, rootName) {
    var parents = scope === 'personal' ? CTX.personalFolderParents() : CTX.enterpriseFolderParents(space);
    var trail = [], cur = leafName, guard = 0;
    while (cur && cur !== rootName && guard++ < 20) { trail.unshift(cur); cur = parents[cur] || ''; }
    return trail;
  }

  /* ---------- 预检：按 PRD 3.1 顺序递归过滤 ---------- */
  function precheck(roots, scope, space) {
    var id = identity(scope, space), user = CTX.currentUser();
    var result = {
      scope: scope, space: space, id: id, roots: roots,
      default: [], unpublished: [], archived: [],
      excludedSecret: [], excludedNoPerm: [],
      hiddenCount: 0, visibleCount: 0
    };
    var seenDocs = [];

    function pushHidden() { result.hiddenCount++; }

    function classify(doc, root, synthetic) {
      if (seenDocs.indexOf(doc) > -1) return;
      seenDocs.push(doc);
      var level = synthetic ? 'normal' : CTX.securityLevel(doc);
      var sizeMB = synthetic ? doc._sizeMB : parseSizeMB(doc.size);
      var entry = { doc: doc, name: doc.name, level: level, sizeMB: sizeMB, sizeLabel: doc.size || '—', root: root, synthetic: !!synthetic };
      entry.statusLabel = CTX.isArchived(doc) ? '已归档' : CTX.isUnpublished(doc) ? '定时发布中' : '已发布';
      var visible;
      if (level === 'secret') {
        /* 步骤 1 可见性：秘密文档仅上传者 / 本部门管理员 / 点对点被授权人可见；其余彻底忽略 */
        visible = id.admin || doc.owner === user || CTX.hasUserGrant(doc, user, false);
        if (!visible) { pushHidden(); return; }
        result.visibleCount++;
        /* 步骤 2 密级前置：秘密一刀切禁止下载 */
        result.excludedSecret.push(entry);
        return;
      }
      result.visibleCount++;
      /* 步骤 2 密级前置：公开绕过角色与空间限制，全员放行 */
      /* 步骤 3 普通文档下载权：管理员 / 角色允许下载 / 单独授予查看+下载，满足其一 */
      var downloadable = level === 'public' || id.admin || id.perm === 'download' || CTX.hasUserGrant(doc, user, true);
      if (!downloadable) { result.excludedNoPerm.push(entry); return; }
      /* 步骤 4 状态拆分：公共空间拆默认/未发布/已归档；个人空间全部直接纳入 */
      if (scope === 'enterprise' && CTX.isArchived(doc)) result.archived.push(entry);
      else if (scope === 'enterprise' && CTX.isUnpublished(doc)) result.unpublished.push(entry);
      else result.default.push(entry);
    }

    roots.forEach(function (root, ri) {
      root.index = ri;
      if (root.type === 'doc') { classify(root.doc, root); return; }
      var subtree = collectSubtree(scope, space, root.name);
      CTX.docs(scope, space).forEach(function (doc) {
        if (!subtree[folderLeaf(doc.folder)]) return;
        classify(doc, root);
      });
      /* 超限演示夹：通过元数据模拟 >500 个文件 / >500 MB */
      var vs = CTX.folderVirtualStats(root.name);
      if (vs) {
        for (var i = 1; i <= vs.files; i++) {
          var n = String(i); while (n.length < 3) n = '0' + n;
          classify({ id: 'fdl-virtual-' + root.name + '-' + i, name: '历史归档文件_' + n + '.dat', owner: 'sailisi', size: (vs.sizeMB / vs.files).toFixed(2) + ' MB', _sizeMB: vs.sizeMB / vs.files }, root, true);
        }
      }
    });
    return result;
  }

  function totalAvail(result) {
    return result.default.length + result.unpublished.length + result.archived.length;
  }

  /* ---------- 拦截 / 确认 / 打包 决策 ---------- */
  function pad2(n) { return n < 10 ? '0' + n : String(n); }
  function todayStamp() { var d = new Date(); return '' + d.getFullYear() + pad2(d.getMonth() + 1) + pad2(d.getDate()); }

  function zipNameFor(result) {
    if (result.roots.length === 1 && result.roots[0].type === 'folder') {
      return sanitizeName(result.roots[0].name) + '_' + todayStamp() + '.zip';
    }
    var d = new Date();
    return '批量下载_' + todayStamp() + '_' + pad2(d.getHours()) + pad2(d.getMinutes()) + '.zip';
  }

  function scopePathLabel(result) {
    var spaceLabel = result.scope === 'personal' ? '个人空间' : result.space;
    var parts = result.roots.map(function (r) { return r.type === 'folder' ? r.name : r.doc.name; });
    return spaceLabel + ' / ' + parts.join('、');
  }

  function decide(result) {
    var avail = totalAvail(result);
    /* 场景 3：全部不可下载 */
    if (avail === 0) {
      var excluded = result.excludedSecret.length + result.excludedNoPerm.length;
      if (excluded === 0 && result.visibleCount === 0) {
        toast('当前目录为空，暂无可下载文件', true);
      } else if (result.excludedSecret.length === 0) {
        openBlockModal('无法下载此目录', '当前所在角色未开启文档下载权限，且目录下无单独授权可下载或<b>公开</b>文档，无法下载。<br><span style="color:#8590a9">可联系空间管理员调整角色「文档资源权限」，或对具体文档单独授权「查看+下载」。</span>');
      } else {
        openBlockModal('无法下载此目录', '当前目录下所有文件均无下载权限或为<b>「秘密」</b>密级，无法下载。<br><span style="color:#8590a9">「秘密」密级文档一律禁止下载；如需内容请单独联系管理员。</span>');
      }
      return;
    }
    var needModal = (result.excludedSecret.length + result.excludedNoPerm.length) > 0 ||
      (result.scope === 'enterprise' && (result.unpublished.length > 0 || result.archived.length > 0));
    if (needModal) { openConfirmModal(result); return; }
    /* 场景 1 → 场景 4：直接打包前校验上限 */
    var mb = sumMB(result.default);
    if (result.default.length > LIMIT_FILES || mb > LIMIT_MB) {
      openOverLimitModal(result.default.length, mb);
      return;
    }
    packSelected(result, result.default.slice());
  }

  /* ---------- 场景 2：目录下载确认弹窗 ---------- */
  function openConfirmModal(result) {
    var existing = document.querySelector('.fddl-modal-mask');
    if (existing) existing.remove();
    var includeUnpub = false, includeArch = false;

    var mask = document.createElement('div');
    mask.className = 'fddl-modal-mask';
    mask.setAttribute('role', 'dialog');
    mask.setAttribute('aria-modal', 'true');

    function extraCheckbox(key, count, items, label) {
      if (!count) return '';
      return '<label><input type="checkbox" data-fdl-extra="' + key + '"> <span>' + esc(label) + '（' + count + ' 个，约 ' + fmtSize(sumMB(items)) + '）</span><span class="fddl-extra-meta">默认不勾选</span></label>';
    }

    function excludeGroup(title, items, tone) {
      if (!items.length) return '';
      var names = items.slice(0, EXCLUDE_LIST_CAP).map(function (it) {
        return esc(it.name) + ' <em>（' + levelLabel(it.level) + ' · ' + (it.statusLabel || '已发布') + '）</em>';
      }).join('<br>') + (items.length > EXCLUDE_LIST_CAP ? '<br><em>… 等 ' + items.length + ' 个文件</em>' : '');
      return '<details class="fddl-exclude-group"><summary>' + esc(title) + '：<b style="color:' + tone + '">' + items.length + ' 个</b></summary><div class="fddl-exclude-list">' + names + '</div></details>';
    }

    mask.innerHTML =
      '<section class="fddl-modal">' +
      '  <header><h3>目录下载确认</h3><button type="button" class="fddl-close" data-fdl-close aria-label="关闭">×</button></header>' +
      '  <div class="fddl-modal-path">下载目录：<b>' + esc(scopePathLabel(result)) + '</b></div>' +
      '  <span class="fddl-role-tag">当前下载视角（演示）：' + esc(result.id.label) + '</span>' +
      '  <div class="fddl-summary" data-fdl-summary></div>' +
      '  <div class="fddl-extra-group">' +
          extraCheckbox('unpublished', result.unpublished.length, result.unpublished, '包含未发布（定时发布中）文档') +
          extraCheckbox('archived', result.archived.length, result.archived, '包含已归档文档') +
      '  </div>' +
      '  <div class="fddl-limit-warn" data-fdl-limit-warn></div>' +
      ((result.excludedSecret.length + result.excludedNoPerm.length) ?
      '  <div class="fddl-exclude"><div class="fddl-exclude-title">受限排除说明：共排除 <b>' + (result.excludedSecret.length + result.excludedNoPerm.length) + '</b> 个文件</div>' +
          excludeGroup('秘密密级禁止下载', result.excludedSecret, '#d93025') +
          excludeGroup('无下载权限（仅查看）', result.excludedNoPerm, '#ed8a12') +
      '  </div>' : '') +
      '  <footer class="fddl-modal-foot"><span class="fddl-foot-hint" data-fdl-foot-hint></span>' +
      '    <button type="button" class="fddl-btn" data-fdl-close>取消</button>' +
      '    <button type="button" class="fddl-btn fddl-btn-primary" data-fdl-confirm>确认下载</button>' +
      '  </footer>' +
      '</section>';

    document.body.appendChild(mask);
    var summaryEl = mask.querySelector('[data-fdl-summary]');
    var warnEl = mask.querySelector('[data-fdl-limit-warn]');
    var hintEl = mask.querySelector('[data-fdl-foot-hint]');
    var confirmBtn = mask.querySelector('[data-fdl-confirm]');

    function currentSelection() {
      var sel = result.default.slice();
      if (includeUnpub) sel = sel.concat(result.unpublished);
      if (includeArch) sel = sel.concat(result.archived);
      return sel;
    }

    function recalc() {
      var sel = currentSelection(), files = sel.length, mb = sumMB(sel);
      var over = files > LIMIT_FILES || mb > LIMIT_MB;
      var zero = files === 0;
      summaryEl.innerHTML = '本次预计打包 <b>' + files + '</b> 个文件（约 <b>' + fmtSize(mb) + '</b>）' +
        '<br><span style="color:#8590a9">单次打包上限：' + LIMIT_FILES + ' 个文件 / ' + LIMIT_MB + ' MB；秘密密级文档始终排除。</span>' +
        (over ? '<br><span class="fddl-summary-warn">已超出单次打包上限，请取消部分附加项或进入子目录分批下载。</span>' : '');
      warnEl.className = 'fddl-limit-warn' + (over ? ' show' : '');
      if (over) warnEl.innerHTML = '⚠ 当前勾选可下载文件共 <b>' + files + '</b> 个（约 ' + fmtSize(mb) + '），超出单次打包上限（最多 ' + LIMIT_FILES + ' 个文件 / ' + LIMIT_MB + ' MB），请取消部分附加项或进入子目录分批下载。';
      hintEl.textContent = zero ? '请至少勾选一项包含范围' : '';
      hintEl.className = 'fddl-foot-hint' + (zero ? ' show' : '');
      confirmBtn.disabled = over || zero;
    }

    mask.querySelectorAll('[data-fdl-extra]').forEach(function (box) {
      box.addEventListener('change', function () {
        if (box.dataset.fdlExtra === 'unpublished') includeUnpub = box.checked;
        if (box.dataset.fdlExtra === 'archived') includeArch = box.checked;
        recalc();
      });
    });

    function close() {
      if (mask.parentNode) mask.remove();
      document.removeEventListener('keydown', onKey);
    }
    function onKey(e) { if (e.key === 'Escape') close(); }
    mask.addEventListener('click', function (e) {
      if (e.target === mask || e.target.closest('[data-fdl-close]')) close();
    });
    document.addEventListener('keydown', onKey);

    confirmBtn.addEventListener('click', function () {
      var sel = currentSelection();
      if (!sel.length || sel.length > LIMIT_FILES || sumMB(sel) > LIMIT_MB) return;
      close();
      packSelected(result, sel);
    });

    recalc();
  }

  /* ---------- 场景 3 / 4：拦截弹窗 ---------- */
  function openBlockModal(title, messageHtml) {
    var old = document.querySelector('.fddl-modal-mask');
    if (old) old.remove();
    var mask = document.createElement('div');
    mask.className = 'fddl-modal-mask';
    mask.innerHTML = '<section class="fddl-modal fddl-block-modal"><div class="fddl-block-head"><span class="fddl-block-icon">!</span><div><h3>' + esc(title) + '</h3><p>' + messageHtml + '</p></div></div><footer class="fddl-block-foot"><button type="button" class="fddl-btn fddl-btn-primary" data-fdl-close>我知道了</button></footer></section>';
    document.body.appendChild(mask);
    mask.addEventListener('click', function (e) {
      if (e.target === mask || e.target.closest('[data-fdl-close]')) mask.remove();
    });
  }

  function openOverLimitModal(files, mb) {
    openBlockModal('超出单次打包上限', '当前目录可下载文件共 <b>' + files + '</b> 个（约 ' + fmtSize(mb) + '），超出单次打包上限（最多 ' + LIMIT_FILES + ' 个文件 / ' + LIMIT_MB + ' MB），请取消部分附加项或<b>进入子目录分批下载</b>。');
  }

  /* ---------- 打包与 ZIP 生成（store-mode · UTF-8 EFS · 无外部依赖） ---------- */
  var busy = false;

  function sanitizeName(name) {
    return String(name == null ? '' : name).replace(/[\\/:*?"<>|]/g, '_');
  }

  function prepareEntries(result, selected) {
    var seen = {}, out = [];
    selected.forEach(function (it) {
      var rootPrefix = it.root && it.root.type === 'folder' ? sanitizeName(it.root.name) : '';
      var sub = [];
      if (rootPrefix && !it.synthetic && it.doc.folder) {
        sub = trailToRoot(result.scope, result.space, folderLeaf(it.doc.folder), it.root.name).map(sanitizeName);
      }
      var base = (rootPrefix ? [rootPrefix].concat(sub) : []).join('/');
      var fname = sanitizeName(it.name);
      var path = base ? base + '/' + fname : fname;
      if (seen[path]) {
        var m = fname.match(/^(.*?)(\.[^.]+)?$/), stem = m[1], ext = m[2] || '', n = 1;
        while (seen[path]) path = (base ? base + '/' : '') + stem + '(' + n + ')' + ext, n++;
      }
      seen[path] = true;
      out.push({ item: it, path: path });
    });
    return out;
  }

  function docFileText(it, pathLabel) {
    var d = it.doc;
    return 'Knora 知识门户 · 目录下载原型演示文件\n' +
      '========================================\n' +
      '文档名称：' + it.name + '\n' +
      '所在路径：' + pathLabel + '\n' +
      '文档密级：' + levelLabel(it.level) + '\n' +
      '发布状态：' + (it.statusLabel || '已发布') + '\n' +
      '原始大小：' + (it.sizeLabel || '—') + '\n' +
      '上传人：' + (d.owner || '—') + '\n' +
      '来源：' + (d.sourceType || '本地上传') + '\n' +
      '说明：本文件为前端原型生成的演示占位内容；实际产品中此处为对象存储中的原始文件流，并保留真实相对目录层级。\n';
  }

  function manifestText(result, prepared) {
    var lines = prepared.map(function (p) {
      var it = p.item;
      return p.path + '\t' + (it.sizeLabel || '—') + '\t' + levelLabel(it.level) + '\t' + (it.statusLabel || '已发布');
    }).join('\n');
    return 'Knora 知识门户 · 目录下载清单（原型演示）\n' +
      '========================================\n' +
      '下载目录：' + scopePathLabel(result) + '\n' +
      '下载视角（演示）：' + result.id.label + '\n' +
      '打包时间：' + new Date().toLocaleString('zh-CN', { hour12: false }) + '\n' +
      '文件数：' + prepared.length + ' 个（约 ' + fmtSize(sumMB(prepared.map(function (p) { return p.item; }))) + '）\n' +
      '密级规则：公开直接下载；秘密一律排除；普通按角色/单独授权判定。\n' +
      '\n相对路径\t原始大小\t密级\t状态\n' +
      '----------------------------------------\n' + lines + '\n';
  }

  var crcTable = (function () {
    var t = [], c, n, k;
    for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
    return t;
  })();

  function crc32(bytes) {
    var c = 0xFFFFFFFF;
    for (var i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }

  function utf8Bytes(s) { return new TextEncoder().encode(s); }

  function u16(v) { return [v & 255, (v >>> 8) & 255]; }
  function u32(v) { return [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]; }

  function buildZip(files) {
    var d = new Date();
    var dTime = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF;
    var dDate = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
    var parts = [], central = [], offset = 0;
    files.forEach(function (f) {
      var name = utf8Bytes(f.path), data = f.data, crc = crc32(data), size = data.length;
      var local = [].concat(u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(dTime), u16(dDate), u32(crc), u32(size), u32(size), u16(name.length), u16(0));
      var localHead = new Uint8Array(local);
      parts.push(localHead, name, data);
      var cen = [].concat(u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(dTime), u16(dDate), u32(crc), u32(size), u32(size), u16(name.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset));
      central.push(new Uint8Array(cen), name);
      offset += localHead.length + name.length + size;
    });
    var cdSize = central.reduce(function (s, p) { return s + p.length; }, 0);
    var eocd = new Uint8Array([].concat(u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length), u32(cdSize), u32(offset), u16(0)));
    return new Blob(parts.concat(central, [eocd]), { type: 'application/zip' });
  }

  function triggerDownload(blob, filename) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
  }

  function packSelected(result, selected) {
    if (busy) { toast('当前已有目录正在打包下载，请稍后再试', true); return; }
    /* 打包前复核（TOCTOU 演示）：再次校验密级与下载权，实时剔除受限文件 */
    var id = result.id, user = CTX.currentUser();
    var finalList = selected.filter(function (it) {
      if (it.synthetic) return false;
      if (CTX.securityLevel(it.doc) === 'secret') return false;
      if (!id.admin && id.perm !== 'download' && !CTX.hasUserGrant(it.doc, user, true)) return false;
      return true;
    });
    if (!finalList.length) { toast('打包前复核未发现可下载文件，已取消本次下载', true); return; }
    busy = true;
    var zipName = zipNameFor(result);
    var label = result.roots.length === 1 && result.roots[0].type === 'folder' ? result.roots[0].name : '所选 ' + finalList.length + ' 项';
    showProgress('正在打包《' + label + '》，请稍候…');
    setTimeout(function () {
      try {
        var prepared = prepareEntries(result, finalList);
        var files = prepared.map(function (p) {
          return { path: p.path, data: utf8Bytes(docFileText(p.item, scopePathLabel(result) + ' / ' + p.path)) };
        });
        files.push({ path: (result.roots.length === 1 && result.roots[0].type === 'folder' ? sanitizeName(result.roots[0].name) + '/' : '') + '下载清单.txt', data: utf8Bytes(manifestText(result, prepared)) });
        triggerDownload(buildZip(files), zipName);
        hideProgress();
        toast('下载已完成：' + zipName + '，已记录 ' + finalList.length + ' 篇文档下载统计');
      } catch (e) {
        hideProgress();
        toast('打包失败，请稍后重试', true);
      }
      busy = false;
    }, 700);
  }

  /* ---------- 入口 ---------- */
  function start(roots, scope) {
    if (!roots || !roots.length) return;
    scope = scope || CTX.currentScope();
    if (scope !== 'personal' && scope !== 'enterprise') return;
    var space = scope === 'personal' ? '个人空间' : CTX.currentSpace();
    var result = precheck(roots, scope, space);
    decide(result);
  }

  function handlePersonalBatch() {
    var sel = CTX.selection();
    var roots = sel.folders.filter(function (f) { return f.scope === 'personal'; })
      .map(function (f) { return { type: 'folder', name: f.name }; })
      .concat(sel.docs.filter(function (d) { return d.scope === 'personal'; })
        .map(function (d) { return { type: 'doc', doc: d.doc }; }));
    if (!roots.length) return false;
    start(roots, 'personal');
    return true;
  }

  function handleEnterpriseBatch() {
    var sel = CTX.selection();
    var roots = sel.folders.filter(function (f) { return f.scope === 'enterprise'; })
      .map(function (f) { return { type: 'folder', name: f.name }; })
      .concat(sel.docs.filter(function (d) { return d.scope === 'enterprise'; })
        .map(function (d) { return { type: 'doc', doc: d.doc }; }));
    if (!roots.length) { toast('请先勾选要下载的文件夹或文档', true); return; }
    start(roots, 'enterprise');
  }

  /* 行内「更多」菜单开合与「下载」点击（捕获阶段统一接管，空白点击自动收起） */
  function closeAllMenus() {
    document.querySelectorAll('.pr2-dropdown.open').forEach(function (menu) { menu.classList.remove('open'); });
  }

  document.addEventListener('click', function (e) {
    var dl = e.target.closest('[data-fdl-download]');
    if (dl) {
      e.preventDefault();
      e.stopPropagation();
      closeAllMenus();
      start([{ type: 'folder', name: dl.dataset.fdlFolder }], dl.dataset.fdlDownload);
      return;
    }
    var trigger = e.target.closest('[data-fdl-menu]');
    if (trigger) {
      e.preventDefault();
      e.stopPropagation();
      var menu = trigger.nextElementSibling;
      var willOpen = menu && !menu.classList.contains('open');
      closeAllMenus();
      if (willOpen) menu.classList.add('open');
      return;
    }
    if (!e.target.closest('.pr2-dropdown')) closeAllMenus();
  }, true);

  /* ---------- 「当前下载视角（演示）」切换器 ---------- */
  function ensureDemoBar() {
    var bar = document.getElementById('fddlDemoBar');
    var table = document.querySelector('.pr2-main .pr2-table.enterprise-table');
    if (CTX.currentScope() !== 'enterprise' || !table) {
      if (bar) bar.remove();
      return;
    }
    var space = CTX.currentSpace();
    var key = PERM ? PERM.getActiveDemoRole(space) : 'admin';
    if (!ROLE_OPTIONS.some(function (o) { return o.key === key; })) key = 'admin';
    if (!bar) {
      bar = document.createElement('div');
      bar.id = 'fddlDemoBar';
      bar.className = 'fddl-demo-bar';
      bar.innerHTML = '<span class="fddl-demo-label">当前下载视角（演示）</span><select id="fddlRoleSelect" aria-label="切换演示下载视角">' +
        ROLE_OPTIONS.map(function (o) { return '<option value="' + o.key + '">' + esc(o.label) + '</option>'; }).join('') +
        '</select><small>目录下载入口始终可见，可下载范围由点击后预检裁决</small>';
      table.parentNode.insertBefore(bar, table);
      bar.querySelector('#fddlRoleSelect').addEventListener('change', function () {
        if (PERM) PERM.setActiveDemoRole(space, this.value);
        toast('已切换下载视角：' + roleLabel(this.value));
      });
    }
    var sel = bar.querySelector('#fddlRoleSelect');
    if (sel && sel.value !== key) sel.value = key;
  }

  var rafPending = false;
  function scheduleDemoBar() {
    if (rafPending) return;
    rafPending = true;
    var run = function () { if (!rafPending) return; rafPending = false; ensureDemoBar(); };
    if (window.requestAnimationFrame) requestAnimationFrame(run);
    /* 后台/被遮挡标签页 rAF 可能被节流，用短延时兜底保证渲染后必跑一次 */
    setTimeout(run, 80);
  }

  var content = document.getElementById('content');
  if (content) {
    new MutationObserver(scheduleDemoBar).observe(content, { childList: true, subtree: true });
  }
  ensureDemoBar();

  /* 与空间管理弹窗双向同步：角色权限变化时，成员视角自动跟随最新配置 */
  window.addEventListener('knora:role-perm-changed', function (e) {
    if (!e.detail || e.detail.space !== CTX.currentSpace()) return;
    if (!PERM) return;
    var cur = PERM.getActiveDemoRole(e.detail.space);
    if (cur && cur.indexOf('member-') === 0) {
      var mapped = permToRoleKey(PERM.getRolePermission(e.detail.space, '普通成员'));
      if (mapped !== cur) {
        PERM.setActiveDemoRole(e.detail.space, mapped);
        toast('演示视角已同步空间角色最新配置：' + roleLabel(mapped));
      }
    }
    scheduleDemoBar();
  });

  window.addEventListener('knora:demo-role-changed', scheduleDemoBar);

  /* ---------- 对外最小接口（供列表批量下载桥接调用） ---------- */
  window.KnoraFolderDownload = {
    handlePersonalBatch: handlePersonalBatch,
    handleEnterpriseBatch: handleEnterpriseBatch,
    start: start,
    refresh: ensureDemoBar
  };
})();
