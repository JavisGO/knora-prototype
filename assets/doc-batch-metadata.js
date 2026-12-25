/* ==================== 批量修改元数据（PRD-文档批量更新与存量兼容 v1.0 · §2.1 / §2.3 · 原型模块） ====================
 * 架构：独立模块叠加（与 folder-download.js / doc-rename.js 一致），通过 window.KnoraResourceDownloadContext
 * 只读桥接 portal-resources-v2 的勾选与列表，不改动既有交互；字段定义、取值存储与控件样式复用
 * document-metadata.js / .css——单篇文档「编辑信息」与上传弹窗写读的是同一份字段与取值。
 * 覆盖：批量操作栏入口（勾选含文件夹 / 无管理权限时置灰）→ 增量覆盖弹窗（逐字段勾选，只校验已勾选字段）
 * → 逐篇校验回执（全部成功轻提示 / 部分跳过按类列明 / 全部不可操作不改动任何文档）。
 * 仅作用于组织视图的单空间文档列表（portal-resources.html）；标签视图、个人空间、回收站不提供入口。
 * 在文档详情页只导出补足字段的定义，供「自定义信息」展示批量写入的取值。
 * 批量操作栏本身沿用页面顶部工具栏（portal-resources-optimize.js 的 opt-selecting）：勾选文档或文件夹后，
 * 本模块把工具栏停靠到紧贴表头上方并吸顶，按可视宽度收起筛选 / 压缩间距，保证「修改元数据」一眼可见。
 */
(function () {
  'use strict';

  var M = window.KnoraDocumentMetadata;
  if (!M) return;
  var esc = M.esc;
  /* 与 document-metadata.js 的 storeKey() 同一存储键，只在下面一次性补选项时写入 */
  var STORE_PREFIX = 'knora-document-metadata-v1:';

  var TYPE_LABEL = { text: '文本', single: '单选', multi: '多选', number: '数字', date: '日期' };
  /* 回执里跳过原因的排列顺序（PRD §2.3「跳过范围」） */
  var SKIP_ORDER = ['在途审批中', '无权操作'];

  /* 现有原型默认只配置了「知识类型 / 适用用户 / 适用产品」3 个字段，这里补足 5 个典型字段，覆盖单选 / 多选 /
   * 文本 / 日期，其中 2 个必填。补足字段只用于批量弹窗与详情展示，不写入全局元数据配置：全局一旦多出必填字段，
   * 上传、单篇编辑与版本发布都会被连带拦截（存量兼容见 PRD §3，不在本模块范围）。
   * 管理员已在「元数据管理」里建了同名或同 id 字段时，以全局配置为准，不重复列出。 */
  var EXTRA_FIELDS = [
    { id: 'bm-importance', name: '重要程度', type: 'single', required: true, options: ['高', '中', '低'], description: '用于排定维护与复审的优先级', placeholder: '请选择重要程度' },
    { id: 'bm-domain', name: '业务领域', type: 'multi', required: false, options: ['供应商管理', '寻源采购', '合同管理', '质量管理', '合规风控'], description: '可多选，用于按领域筛选文档', placeholder: '请选择业务领域' },
    { id: 'bm-doc-no', name: '文档编号', type: 'text', required: false, options: [], description: '制度或文件的正式编号', placeholder: '例如：KNORA-CG-2026-018' },
    { id: 'bm-effective-date', name: '生效日期', type: 'date', required: true, options: [], description: '文档正式生效的日期', placeholder: '请选择生效日期' },
    { id: 'bm-expire-date', name: '失效日期', type: 'date', required: false, options: [], description: '留空表示长期有效', placeholder: '请选择失效日期' }
  ];

  /* 现有两个种子字段（知识类型 / 适用用户）在默认演示配置里没有选项，单篇编辑、上传弹窗与这里都会显示
   * 「暂无选项」。每个存储只补一次典型选项，且仅当该字段一个选项都没有；之后以管理员配置为准。 */
  var SEED_OPTIONS = {
    'knowledge-type': ['管理制度', '技术标准', '业务流程', '操作手册', '案例经验', '培训材料'],
    'audience': ['采购人员', '供应商', '部门管理者', '新员工']
  };

  /* ---------- 通用 ---------- */
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function nonempty(v) { return Array.isArray(v) ? v.length > 0 : v !== '' && v != null; }
  function emptyOf(f) { return f.type === 'multi' ? [] : ''; }
  function nowStamp() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* ---------- 字段清单 ---------- */
  function normalizeExtra(f) {
    var out = copy(f);
    out.active = true;
    out.options = (f.options || []).map(function (label, i) { return { id: f.id + '-' + i, label: label, active: true }; });
    return out;
  }

  function extraFields(s) {
    var taken = {};
    (s.fields || []).forEach(function (f) { taken[f.id] = taken[f.name] = true; });
    return EXTRA_FIELDS.filter(function (f) { return !taken[f.id] && !taken[f.name]; }).map(normalizeExtra);
  }

  /* 批量弹窗的字段清单：当前空间（目录）已启用的全局字段 + 补足的典型字段，顺序与单篇表单一致 */
  function fieldsForBatch(context) {
    var s = M.load();
    return M.fieldsFor(s, context).filter(function (f) { return f.active; }).concat(extraFields(s));
  }

  /* 文档详情「自定义信息」里补足字段已有取值的行（document-metadata-detail.js 调用） */
  function detailFields(s, record) {
    var values = (record && record.values) || {};
    return extraFields(s).filter(function (f) { return nonempty(values[f.id]); });
  }

  function ensureSeedOptions() {
    var s = M.load();
    if (s.bmSeedOptions) return;
    var changed = false;
    Object.keys(SEED_OPTIONS).forEach(function (id) {
      var f = (s.fields || []).find(function (x) { return x.id === id; });
      if (!f || (f.options || []).length) return;
      f.options = SEED_OPTIONS[id].map(function (label, i) { return { id: 'bm-' + id + '-' + i, label: label, active: true }; });
      changed = true;
    });
    s.bmSeedOptions = true;
    if (!changed) return;
    try { localStorage.setItem(STORE_PREFIX + M.tenant(), JSON.stringify(s)); } catch (e) {}
  }

  window.KnoraDocBatchMetadata = { fields: fieldsForBatch, detailFields: detailFields };

  if (document.body.getAttribute('data-page') !== 'resources') return;

  var CTX = window.KnoraResourceDownloadContext;
  var content = document.getElementById('content');
  if (!CTX || !content) return;

  /* ---------- 取值读写（与 document-metadata.js 的 control / collect 同一结构） ---------- */
  function controlHtml(f) {
    if (f.type === 'multi' || f.type === 'single') {
      var ops = (f.options || []).filter(function (o) { return o.active; });
      if (f.type === 'single') {
        return '<select data-bm-value="' + esc(f.id) + '" aria-label="' + esc(f.name) + '"><option value="">' + esc(f.placeholder || '请选择') + '</option>' + ops.map(function (o) {
          return '<option value="' + esc(o.id) + '">' + esc(o.label) + '</option>';
        }).join('') + '</select>';
      }
      return '<div class="md-multi" data-bm-value="' + esc(f.id) + '"><input type="search" data-bm-option-search placeholder="搜索选项" aria-label="搜索' + esc(f.name) + '选项"><div class="md-check-options">' + ops.map(function (o) {
        return '<label data-bm-option-label="' + esc(o.label) + '"><input type="checkbox" value="' + esc(o.id) + '"> ' + esc(o.label) + '</label>';
      }).join('') + (ops.length ? '' : '<small>暂无选项，请先在元数据管理中添加</small>') + '</div></div>';
    }
    var type = f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text';
    return '<input data-bm-value="' + esc(f.id) + '" aria-label="' + esc(f.name) + '" type="' + type + '"' + (f.type === 'number' ? ' step="any"' : '') + ' value="" placeholder="' + esc(f.placeholder || '请输入') + '">';
  }

  function valueHost(row, f) {
    return row.querySelector('[data-bm-value="' + (window.CSS && CSS.escape ? CSS.escape(f.id) : f.id) + '"]');
  }

  function readField(row, f) {
    var host = valueHost(row, f);
    if (!host) return emptyOf(f);
    if (f.type === 'multi') return Array.prototype.map.call(host.querySelectorAll('input[type="checkbox"]:checked'), function (x) { return x.value; });
    return host.value;
  }

  /* 逐字段校验，口径与提示语沿用 document-metadata.js 的 validate()；这里只校验传入（已勾选）的字段 */
  function validateField(f, v) {
    if (f.required && !nonempty(v)) return '请填写“' + f.name + '”';
    if (!nonempty(v)) return '';
    if (f.type === 'number' && !Number.isFinite(Number(v))) return '“' + f.name + '”请输入有效数字';
    if (f.type === 'date' && !/^\d{4}-\d{2}-\d{2}$/.test(v)) return '“' + f.name + '”请选择日期';
    if (f.type === 'single' || f.type === 'multi') {
      var a = Array.isArray(v) ? v : [v];
      for (var i = 0; i < a.length; i++) {
        var o = (f.options || []).find(function (x) { return x.id === a[i]; });
        if (!o || !o.active) return '“' + f.name + '”包含不可用选项，请重新选择';
      }
      if (f.type === 'single' && a.length > 1) return '“' + f.name + '”只允许选择一项';
    }
    return '';
  }

  /* ---------- 文档定位：元数据记录键与版本键，格式分别同 documentMetadataEntries() / documentVersionKey() ---------- */
  function metaKeyFor(doc, space) {
    var key = 'metadata:enterprise:' + space + ':' + doc.id + ':' + doc.name;
    var records = M.load().documents;
    if (records[key]) return key;
    var index = CTX.docs('enterprise', space).indexOf(doc);
    var versionKey = 'public:' + space + ':' + index + ':' + doc.id;
    var hit = Object.keys(records).find(function (k) { return records[k].versionKey === versionKey; });
    return hit || key;
  }

  /* 逐篇校验（PRD §2.1）：在途审批中、无权操作的文档跳过。审批中沿用重命名 / 打标同一判定；
   * 飞书同步文档在平台侧只读（重命名、打标同样不可操作），按「无权操作」跳过。 */
  function checkDoc(doc, space) {
    var index = CTX.docs('enterprise', space).indexOf(doc);
    if (window.KnoraDocRename && window.KnoraDocRename.isInApproval(doc, 'public:' + space + ':' + index + ':' + doc.id)) {
      return { ok: false, code: 'approval', category: '在途审批中', reason: '文档存在在途审批单，审批完成前不可修改' };
    }
    if (doc.sourceType === '飞书同步') {
      return { ok: false, code: 'no-perm', category: '无权操作', reason: '飞书同步只读文档，当前账号无权修改' };
    }
    return { ok: true, code: '', category: '', reason: '' };
  }

  /* 只覆盖本次勾选的字段，其余字段保留文档原有取值 */
  function applyPatch(doc, space, patch) {
    var key = metaKeyFor(doc, space);
    var s = M.load();
    var record = s.documents[key];
    var values = Object.assign({}, (record && record.values) || {});
    patch.forEach(function (p) { values[p.field.id] = copy(p.value); });
    if (record) return M.saveRecord(key, { values: values });
    return M.saveRecord(key, {
      key: key,
      info: {
        metadataScope: M.contextFor(s, key), name: doc.name, kind: doc.type, size: doc.size,
        uploader: doc.owner || '陈宇', source: doc.sourceType || '本地上传', paths: [], owners: [],
        created: '未明确', updated: doc.updated, scope: 'enterprise', space: space
      },
      values: values
    });
  }

  /* 每次批量修改写 1 条审计日志（PRD §2.1）：操作人、时间、对象清单与数量、变更字段 */
  function writeAudit(space, updated, patch, skipped) {
    var DM = window.KnoraDocMgmt;
    if (!DM || typeof DM.loadState !== 'function' || typeof DM.saveState !== 'function') return;
    var state = DM.loadState();
    var viewer = typeof DM.getViewer === 'function' ? DM.getViewer() : null;
    state.audits = state.audits || [];
    state.audits.unshift({
      id: 'audit-' + Date.now().toString(36),
      action: '批量修改元数据',
      operator: viewer && viewer.name || '陈宇',
      at: nowStamp(),
      space: space,
      count: updated.length,
      docs: updated.map(function (d) { return d.name; }),
      fields: patch.map(function (p) { return p.field.name; }),
      skippedCount: skipped.length
    });
    if (state.audits.length > 50) state.audits.length = 50;
    DM.saveState(state);
  }

  /* ---------- 弹窗 ---------- */
  var lastTrigger = null;

  function rowHtml(f) {
    return '<div class="bm-row" data-bm-row="' + esc(f.id) + '">' +
      '<label class="bm-pick"><input type="checkbox" data-bm-check="' + esc(f.id) + '" aria-label="修改' + esc(f.name) + '">' +
        '<span class="bm-fname">' + esc(f.name) + (f.required ? '<em>*</em>' : '') + '</span>' +
        '<span class="bm-ftype">' + (TYPE_LABEL[f.type] || '') + '</span></label>' +
      '<div class="bm-control"><div class="md-field-control md-values"><fieldset class="bm-fieldset" data-bm-fieldset disabled>' + controlHtml(f) + '</fieldset>' +
        (f.description ? '<small>' + esc(f.description) + '</small>' : '') + '<p class="bm-row-error" role="alert" hidden></p></div></div>' +
      '<span class="bm-keep">保持原值</span>' +
    '</div>';
  }

  function openDialog(trigger) {
    if (document.getElementById('bmMask')) return;
    var space = CTX.currentSpace();
    var docs = CTX.selection().docs.filter(function (d) { return d.scope === 'enterprise'; }).map(function (d) { return d.doc; });
    if (!docs.length) { CTX.toast('请选择文档'); return; }
    var fields = fieldsForBatch(M.contextFor(M.load(), metaKeyFor(docs[0], space)));

    var mask = document.createElement('div');
    mask.className = 'bm-mask';
    mask.id = 'bmMask';
    mask.innerHTML =
      '<section class="bm-dialog" role="dialog" aria-modal="true" aria-labelledby="bmTitle">' +
        '<header class="bm-head"><h2 id="bmTitle">批量修改元数据</h2><button type="button" class="bm-close" data-bm-close aria-label="关闭">×</button></header>' +
        '<p class="bm-hint">已选 <b>' + docs.length + '</b> 篇文档 · 仅更新本次勾选的字段，未勾选字段保持各文档原值</p>' +
        '<div class="bm-body" data-bm-body>' +
          '<div class="bm-grid-head"><span>字段</span><span>修改为</span><span></span></div>' +
          fields.map(rowHtml).join('') +
        '</div>' +
        '<div class="bm-receipt" data-bm-receipt hidden></div>' +
        '<footer class="bm-foot"><small class="bm-foot-note" data-bm-note></small>' +
          '<div class="bm-actions" data-bm-form-actions><button type="button" class="bm-btn" data-bm-close>取消</button>' +
            '<button type="button" class="bm-btn primary" data-bm-submit disabled>确认修改</button></div>' +
          '<div class="bm-actions" data-bm-receipt-actions hidden><button type="button" class="bm-btn primary" data-bm-done>完成</button></div>' +
        '</footer>' +
      '</section>';
    document.body.appendChild(mask);
    lastTrigger = trigger || null;

    var bodyEl = mask.querySelector('[data-bm-body]');
    var receiptEl = mask.querySelector('[data-bm-receipt]');
    var noteEl = mask.querySelector('[data-bm-note]');
    var submitBtn = mask.querySelector('[data-bm-submit]');
    var formActions = mask.querySelector('[data-bm-form-actions]');
    var receiptActions = mask.querySelector('[data-bm-receipt-actions]');
    var doneBtn = mask.querySelector('[data-bm-done]');
    var receiptShown = false;

    function rowOf(f) { return mask.querySelector('[data-bm-row="' + (window.CSS && CSS.escape ? CSS.escape(f.id) : f.id) + '"]'); }
    function isChecked(f) { var box = mask.querySelector('[data-bm-check="' + (window.CSS && CSS.escape ? CSS.escape(f.id) : f.id) + '"]'); return !!(box && box.checked); }
    function checkedFields() { return fields.filter(isChecked); }

    function setRowError(f, message) {
      var row = rowOf(f);
      if (!row) return;
      var el = row.querySelector('.bm-row-error');
      row.classList.toggle('has-error', !!message);
      el.textContent = message || '';
      el.hidden = !message;
    }

    /* 提交按钮：未勾选任何字段时置灰，并在左侧提示 */
    function syncFooter() {
      var count = checkedFields().length;
      submitBtn.disabled = !count;
      noteEl.textContent = count ? '在途审批中、无权操作的文档将被跳过' : '请至少勾选一个要修改的字段';
      noteEl.classList.toggle('is-warn', !count);
    }

    function close() {
      document.removeEventListener('keydown', onKey, true);
      if (mask.parentNode) mask.remove();
      var back = lastTrigger && lastTrigger.querySelector('[data-bm-entry]');
      if (back && back.isConnected && !back.disabled) back.focus();
      lastTrigger = null;
    }

    function onKey(e) {
      if (e.key === 'Escape') { e.stopPropagation(); close(); return; }
      if (e.key !== 'Tab') return;
      var nodes = Array.prototype.filter.call(mask.querySelectorAll('button,input,select'), function (n) { return !n.disabled && n.getClientRects().length; });
      if (!nodes.length) return;
      var first = nodes[0], last = nodes[nodes.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }

    mask.addEventListener('change', function (e) {
      var box = e.target.closest('[data-bm-check]');
      if (box) {
        var picked = fields.find(function (x) { return x.id === box.dataset.bmCheck; });
        var pickedRow = box.closest('.bm-row');
        if (!picked || !pickedRow) return;
        pickedRow.classList.toggle('is-checked', box.checked);
        pickedRow.querySelector('[data-bm-fieldset]').disabled = !box.checked;
        setRowError(picked, '');
        syncFooter();
        if (box.checked) {
          var first = pickedRow.querySelector('[data-bm-fieldset] select, [data-bm-fieldset] input');
          if (first) first.focus();
        }
        return;
      }
      var row = e.target.closest('.bm-row');
      var field = row && fields.find(function (x) { return x.id === row.dataset.bmRow; });
      /* 已提示错误后，取值一变就即时复校，改对即清除 */
      if (field && row.classList.contains('has-error')) setRowError(field, validateField(field, readField(row, field)));
    });
    mask.addEventListener('input', function (e) {
      var row = e.target.closest('.bm-row');
      var field = row && fields.find(function (x) { return x.id === row.dataset.bmRow; });
      if (field && row.classList.contains('has-error')) setRowError(field, validateField(field, readField(row, field)));
    });
    /* 多选项搜索，与单篇表单同一交互 */
    mask.querySelectorAll('[data-bm-option-search]').forEach(function (input) {
      input.addEventListener('input', function () {
        var word = input.value.toLowerCase();
        input.parentElement.querySelectorAll('[data-bm-option-label]').forEach(function (l) {
          l.hidden = l.dataset.bmOptionLabel.toLowerCase().indexOf(word) < 0;
        });
      });
    });

    function showReceipt(updated, skipped) {
      var allSkip = !updated.length;
      var groups = [];
      skipped.forEach(function (s) {
        var g = groups.find(function (x) { return x.category === s.category; });
        if (!g) { g = { category: s.category, items: [] }; groups.push(g); }
        g.items.push(s);
      });
      /* 按 PRD「跳过范围」的顺序排列；范围外的原因（如存储写入失败）排在最后 */
      var rank = function (category) { var i = SKIP_ORDER.indexOf(category); return i < 0 ? SKIP_ORDER.length : i; };
      groups.sort(function (a, b) { return rank(a.category) - rank(b.category); });
      receiptEl.innerHTML =
        '<div class="bm-receipt-box' + (allSkip ? ' all-skip' : '') + '" role="region" aria-label="修改结果回执" tabindex="-1">' +
          '<div class="bm-receipt-head"><span class="bm-receipt-icon" aria-hidden="true">' + (allSkip ? '×' : '!') + '</span>' +
            '<b>' + (allSkip ? '未更新任何文档，所选 ' + skipped.length + ' 篇均不可修改' : '已更新 ' + updated.length + ' 篇，跳过 ' + skipped.length + ' 篇') + '</b></div>' +
          (updated.length
            ? '<section class="bm-receipt-sec ok"><h5>已更新（' + updated.length + '）</h5><ul>' + updated.map(function (d) { return '<li><b>' + esc(d.name) + '</b></li>'; }).join('') + '</ul></section>'
            : '') +
          '<section class="bm-receipt-sec skip"><h5>跳过（' + skipped.length + '）</h5>' + groups.map(function (g) {
            return '<div class="bm-receipt-group"><h6>' + esc(g.category) + '<em>' + g.items.length + ' 篇</em></h6><ul>' + g.items.map(function (it) {
              return '<li><b>' + esc(it.doc.name) + '</b><span class="bm-receipt-reason">' + esc(it.reason) + '</span></li>';
            }).join('') + '</ul></div>';
          }).join('') + '</section>' +
        '</div>';
      bodyEl.hidden = true;
      formActions.hidden = true;
      noteEl.hidden = true;
      receiptEl.hidden = false;
      receiptActions.hidden = false;
      doneBtn.textContent = allSkip ? '知道了' : '完成';
      receiptShown = true;
      receiptEl.querySelector('.bm-receipt-box').focus({ preventScroll: true });
    }

    function submit() {
      var checked = checkedFields();
      if (!checked.length) return;
      var patch = [], errors = [];
      checked.forEach(function (f) {
        var row = rowOf(f);
        var value = row ? readField(row, f) : emptyOf(f);
        var message = validateField(f, value);
        if (message) errors.push({ field: f, message: message });
        else patch.push({ field: f, value: value });
      });
      fields.forEach(function (f) { setRowError(f, ''); });
      if (errors.length) {
        errors.forEach(function (e) { setRowError(e.field, e.message); });
        var firstRow = rowOf(errors[0].field);
        if (firstRow) {
          firstRow.scrollIntoView({ block: 'center' });
          var control = firstRow.querySelector('[data-bm-fieldset] select, [data-bm-fieldset] input');
          if (control) control.focus();
        }
        return;
      }
      /* 逐篇校验：符合的生效，不符合的跳过且不改动 */
      var updated = [], skipped = [];
      docs.forEach(function (doc) {
        var check = checkDoc(doc, space);
        if (!check.ok) { skipped.push({ doc: doc, category: check.category, reason: check.reason }); return; }
        if (applyPatch(doc, space, patch)) updated.push(doc);
        else skipped.push({ doc: doc, category: '写入失败', reason: '元数据保存失败，请检查浏览器存储空间后重试' });
      });
      if (updated.length) {
        afterUpdate(updated, patch);
        writeAudit(space, updated, patch, skipped);
      }
      if (!skipped.length) {
        close();
        CTX.toast('已更新 ' + updated.length + ' 篇');
        return;
      }
      showReceipt(updated, skipped);
    }

    mask.addEventListener('click', function (e) {
      if (e.target === mask) { if (receiptShown || !checkedFields().length) close(); return; }
      if (e.target.closest('[data-bm-close]')) { close(); return; }
      if (e.target.closest('[data-bm-submit]')) { submit(); return; }
      if (e.target.closest('[data-bm-done]')) close();
    });
    document.addEventListener('keydown', onKey, true);

    syncFooter();
    var firstBox = mask.querySelector('[data-bm-check]');
    if (firstBox) firstBox.focus();
  }

  /* ---------- 提交后：列表即时可见 ---------- */
  /* 本次会话内已更新的文档：名称旁标记「元数据已更新」（悬停看本次写入的值），更新时间同步为「刚刚」 */
  var sessionUpdates = {};

  function afterUpdate(updated, patch) {
    updated.forEach(function (doc) {
      sessionUpdates[doc.id + '|' + doc.name] = {
        prev: doc.updated,
        changes: patch.map(function (p) { return { name: p.field.name, value: M.shown(p.field, p.value) || '（清空）' }; })
      };
      doc.updated = '刚刚';
    });
    /* 与其它批量操作一致：处理完成后清空勾选 */
    content.querySelectorAll('.enterprise-table input[data-pr2-select]:checked').forEach(function (i) {
      i.checked = false;
      i.dispatchEvent(new Event('change', { bubbles: true }));
    });
    decorateRows();
  }

  function inOrgDocList() {
    return !document.body.hasAttribute('data-kc-tag-view');
  }

  function decorateRows() {
    if (!inOrgDocList()) return;
    var space = CTX.currentSpace();
    var source = CTX.docs('enterprise', space);
    content.querySelectorAll('.enterprise-table .pr2-tr:not(.pr2-folder-row)').forEach(function (row) {
      var marker = row.querySelector('[data-enterprise-doc-tag]');
      var doc = marker ? source[Number(marker.dataset.enterpriseDocTag)] : null;
      var record = doc && sessionUpdates[doc.id + '|' + doc.name];
      if (!record) return;
      var title = row.querySelector('.pr2-doc-title-line');
      if (title && !title.querySelector('.bm-updated-pill')) {
        var pill = document.createElement('span');
        pill.className = 'bm-updated-pill';
        pill.textContent = '元数据已更新';
        pill.title = '本次更新：' + record.changes.map(function (c) { return c.name + '：' + c.value; }).join('；');
        title.appendChild(pill);
      }
      /* 每行只改一次：再次批量更新同一篇文档时更新时间已是「刚刚」，不重复改写，避免触发观察器循环 */
      if (record.prev === '刚刚' || row.dataset.bmTimePatched) return;
      Array.prototype.some.call(row.children, function (cell) {
        if (cell.tagName !== 'SPAN' || cell.textContent.trim() !== record.prev) return false;
        cell.textContent = '刚刚';
        return true;
      });
      row.dataset.bmTimePatched = '1';
    });
  }

  /* ---------- 入口：批量操作栏「修改元数据」 ---------- */
  function toolbar() { return inOrgDocList() ? content.querySelector('.pr2-command.enterprise') : null; }

  /* 右侧搜索框的最小可用宽度：留不出这个宽度时，整组筛选与搜索在勾选期间收起 */
  var SEARCH_MIN = 120;
  /* 压缩间距时每个按钮左右各减 5px、按钮间距减 4px（与样式表里的 bm-compact 保持一致） */
  var COMPACT_BUTTON_DELTA = 10;
  var COMPACT_GAP_DELTA = 4;

  /* classList 的 add / toggle / remove 即使不改变结果也会写一次 class 属性并惊动其它观察器，所以先判断再改 */
  function setClass(node, name, on) {
    if (node.classList.contains(name) !== !!on) node.classList.toggle(name, !!on);
  }

  /* 「修改元数据」排在「已选 N 项 · 取消」之后、其它批量操作之前：宽度不足时靠后的按钮会被裁切，本迭代主推的操作要稳定可见 */
  function placeEntry(bar, wrap) {
    var anchor = bar.querySelector('.opt-selbar') || bar.querySelector('[data-selection-action]');
    if (anchor && anchor.parentNode === bar && anchor.nextElementSibling !== wrap) anchor.after(wrap);
  }

  /* 批量操作栏的显隐由 portal-resources-optimize.js 的 opt-selecting 统一控制；这里只监听它的切换和主区宽度变化 */
  function observeBar(bar) {
    if (bar.dataset.bmWatched) return;
    bar.dataset.bmWatched = '1';
    new MutationObserver(function () {
      var on = bar.classList.contains('opt-selecting');
      if ((bar.dataset.bmSelecting === '1') !== on) schedule();
    }).observe(bar, { attributes: true, attributeFilter: ['class'] });
    var main = bar.closest('.pr2-main');
    if (main && window.ResizeObserver) new ResizeObserver(function () { schedule(); }).observe(main);
  }

  function ensureEntry() {
    var bar = toolbar();
    if (!bar) return;
    observeBar(bar);
    var wrap = bar.querySelector('[data-bm-entry-wrap]');
    if (!wrap) {
      wrap = document.createElement('span');
      wrap.className = 'bm-entry-wrap';
      wrap.setAttribute('data-bm-entry-wrap', '');
      wrap.innerHTML = '<button type="button" class="bm-entry" data-bm-entry disabled>修改元数据</button>';
      bar.appendChild(wrap);
    }
    placeEntry(bar, wrap);
  }

  /* 勾选后把工具栏（此时即批量操作栏）停靠到紧贴表头上方并吸顶：往下翻列表勾选文档时，栏始终留在可视区内。
   * 表格在文档流里的位置不变（工具栏与上方面包屑、演示条互换位置），勾选过程中行不会跳动。 */
  function dockBar(bar, selecting) {
    var table = content.querySelector('.enterprise-table');
    if (!table || table.parentNode !== bar.parentNode) return;
    /* 工作区最小宽度 960px：屏幕更窄时整行右侧会被裁掉，停靠后把栏收窄到主区可视宽度，保证整条栏都在视口内 */
    var main = bar.closest('.pr2-main');
    var fit = main && main.clientWidth < bar.parentNode.clientWidth ? main.clientWidth + 'px' : '';
    if (selecting) {
      if (bar.nextElementSibling !== table) table.parentNode.insertBefore(bar, table);
      setClass(bar, 'bm-batchbar', true);
      if (bar.style.width !== fit) bar.style.width = fit;
      return;
    }
    if (bar.style.width) bar.style.width = '';
    if (bar.dataset.bmFit) {
      setClass(bar, 'bm-compact', false);
      setClass(bar, 'bm-filters-hidden', false);
      delete bar.dataset.bmFit;
    }
    if (!bar.classList.contains('bm-batchbar')) return;
    var crumb = content.querySelector('.pr2-doc-breadcrumb') || content.querySelector('#fddlDemoBar');
    if (crumb && crumb.parentNode === bar.parentNode) crumb.parentNode.insertBefore(bar, crumb);
    setClass(bar, 'bm-batchbar', false);
  }

  /* 宽度适配：工具栏自身最小宽度 960px，1440 宽的屏幕上右侧会被裁掉，所以按主区的可视宽度判断。
   * 放不下时先收起右侧筛选与搜索，仍放不下再压缩按钮间距；只在状态变化时改类名，避免反复触发观察器。 */
  function fitBar(bar, selecting) {
    var main = bar.closest('.pr2-main');
    if (!selecting || !main) return;
    var style = getComputedStyle(bar);
    var compact = bar.classList.contains('bm-compact');
    var avail = main.clientWidth - (parseFloat(style.paddingLeft) || 0);
    var gap = (parseFloat(style.columnGap) || 0) + (compact ? COMPACT_GAP_DELTA : 0);
    var left = 0, leftCount = 0, filters = SEARCH_MIN, filterCount = 0, past = false;
    Array.prototype.forEach.call(bar.children, function (node) {
      if (node.classList.contains('pr2-command-spacer')) { past = true; return; }
      var width = node.getBoundingClientRect().width;
      if (past) {
        /* 搜索框按最小可用宽度计；筛选下拉已收起时量不到宽度，用上次量到的值，保证判断结果稳定 */
        if (node.id === 'pr2DocSearch') return;
        if (width) { if (node.dataset.bmWidth !== String(width)) node.dataset.bmWidth = String(width); }
        else width = parseFloat(node.dataset.bmWidth) || 0;
        filters += width;
        filterCount++;
        return;
      }
      if (!width) return;
      var isButton = !node.classList.contains('opt-selbar');
      left += width + (compact && isButton ? COMPACT_BUTTON_DELTA : 0);
      leftCount++;
    });
    left += gap * Math.max(0, leftCount - 1);
    filters += gap * filterCount;
    var needCompact = left > avail;
    var needHideFilters = left + gap + filters > avail;
    var state = (needHideFilters ? 'f' : '') + (needCompact ? 'c' : '');
    if (bar.dataset.bmFit === state) return;
    setClass(bar, 'bm-filters-hidden', needHideFilters);
    setClass(bar, 'bm-compact', needCompact);
    bar.dataset.bmFit = state;
  }

  /* 置灰规则：勾选项含文件夹（含只勾文件夹）→ 请仅勾选文档；当前空间无管理权限（普通成员）→ 仅管理员可操作 */
  function syncEntry() {
    var bar = toolbar();
    var wrap = bar && bar.querySelector('[data-bm-entry-wrap]');
    if (!wrap) return;
    var selection = CTX.selection();
    var docs = selection.docs.filter(function (d) { return d.scope === 'enterprise'; });
    var folders = selection.folders.filter(function (f) { return f.scope === 'enterprise'; });
    var authorize = bar.querySelector('[data-enterprise-batch="authorize"]');
    var reason = folders.length ? '请仅勾选文档' : (docs.length && authorize && authorize.disabled) ? '仅空间管理员可修改元数据' : '';
    var button = wrap.querySelector('[data-bm-entry]');
    button.disabled = !docs.length || !!reason;
    if (reason) wrap.setAttribute('data-tip', reason);
    else wrap.removeAttribute('data-tip');
    /* 勾选了对象但批量栏还没切换到位（文件夹勾选的同步在下一拍）时，按实际勾选先行停靠 */
    var selecting = bar.classList.contains('opt-selecting') || (docs.length + folders.length > 0);
    bar.dataset.bmSelecting = selecting ? '1' : '0';
    dockBar(bar, selecting);
    fitBar(bar, selecting);
  }

  function decorate() {
    ensureEntry();
    syncEntry();
    decorateRows();
  }

  content.addEventListener('click', function (e) {
    var wrap = e.target.closest('[data-bm-entry-wrap]');
    if (!wrap) return;
    /* 置灰时点击同样给出提示（按钮不响应鼠标，提示由外层承接） */
    if (wrap.hasAttribute('data-tip')) { e.preventDefault(); CTX.toast(wrap.getAttribute('data-tip')); return; }
    openDialog(wrap);
  });
  document.addEventListener('change', function (e) {
    if (e.target && e.target.matches && e.target.matches('.enterprise-table input[type="checkbox"]')) setTimeout(syncEntry, 0);
  }, true);
  window.addEventListener('resize', schedule);

  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    setTimeout(function () { scheduled = false; decorate(); }, 30);
  }
  /* 只在批量操作栏或文档列表被重新渲染时重算；列表内其它模块的高频装饰（密级徽标等）不触发 */
  var RENDERED = '.pr2-command.enterprise, .enterprise-table';
  function listRerendered(mutations) {
    for (var i = 0; i < mutations.length; i++) {
      var added = mutations[i].addedNodes, removed = mutations[i].removedNodes, node, j;
      for (j = 0; j < added.length; j++) { node = added[j]; if (node.nodeType === 1 && (node.matches(RENDERED) || node.querySelector(RENDERED))) return true; }
      for (j = 0; j < removed.length; j++) { node = removed[j]; if (node.nodeType === 1 && node.matches(RENDERED)) return true; }
    }
    return false;
  }
  new MutationObserver(function (mutations) { if (listRerendered(mutations)) schedule(); }).observe(content, { childList: true, subtree: true });

  ensureSeedOptions();
  decorate();
})();
