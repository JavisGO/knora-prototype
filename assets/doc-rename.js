(function () {
  'use strict';

  var ILLEGAL_RE = /[\\/:*?"<>|]/;
  var KNOWN_EXT_RE = /\.(docx?|pdf|xlsx?|csv|pptx?|md|txt|rtf|html?|xml|jpg|jpeg|png|gif|bmp|webp|svg|mp4|avi|mov|mkv|wmv|flv|webm|ts|mp3|wav|m4a|aac|flac|ogg|wma)$/i;
  var VERSION_STORE_KEY = 'knora-document-versions-v2';

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function splitDocName(doc) {
    var raw = String((doc && doc.name) || '');
    var isOnline = !!(doc && (doc.isOnlineDoc || doc.type === '在线文档'));
    if (isOnline) {
      return { stem: raw, ext: '', isOnline: true };
    }
    var match = KNOWN_EXT_RE.exec(raw);
    if (match) {
      return {
        stem: raw.slice(0, match.index),
        ext: match[0],
        isOnline: false
      };
    }
    return { stem: raw, ext: '', isOnline: true };
  }

  function isInApproval(doc, dvKey) {
    if (!doc) return false;
    if (doc.inApproval || doc.approvalStatus === '待审批' || doc.approvalStatus === '审批中') {
      return true;
    }
    // Also check live pending version publication in document-versions-v2
    if (dvKey) {
      try {
        var raw = localStorage.getItem(VERSION_STORE_KEY);
        if (raw) {
          var parsed = JSON.parse(raw);
          var rec = parsed && parsed.documents && parsed.documents[dvKey];
          if (rec && Array.isArray(rec.versions)) {
            if (rec.versions.some(function (v) { return v.publication && v.publication.state === 'pending'; })) {
              return true;
            }
          }
        }
      } catch (e) {}
    }
    return false;
  }

  function validateCandidate(rawStem, ext, doc, siblings) {
    var stem = String(rawStem == null ? '' : rawStem).trim();
    if (!stem) {
      return { ok: false, message: '文档名称不能为空，请输入 1～100 个字符' };
    }
    if (stem.length > 100) {
      return { ok: false, message: '文档名称长度不能超过 100 个字符（当前 ' + stem.length + ' 字符）' };
    }
    if (ILLEGAL_RE.test(stem)) {
      return { ok: false, message: '文档名称不能包含非法字符：/ \\ : * ? " < > |' };
    }
    var fullName = stem + (ext || '');
    if (fullName.length > 100) {
      return { ok: false, message: '包含扩展名后的完整文档名称不能超过 100 个字符（当前 ' + fullName.length + ' 字符）' };
    }
    if (fullName === doc.name) {
      return { ok: true, unchanged: true, fullName: fullName };
    }
    var duplicate = (siblings || []).some(function (other) {
      if (!other || other === doc) return false;
      return String(other.name || '').trim().toLowerCase() === fullName.toLowerCase();
    });
    if (duplicate) {
      return { ok: false, message: '当前目录下已存在同名文档，请修改名称' };
    }
    return { ok: true, unchanged: false, fullName: fullName };
  }

  function openRenameModal(options) {
    var doc = options && options.doc;
    if (!doc) return;
    var existing = document.getElementById('dmRenameMask');
    if (existing) existing.remove();

    var parts = splitDocName(doc);
    var mask = document.createElement('div');
    mask.className = 'dm-rename-mask';
    mask.id = 'dmRenameMask';
    mask.innerHTML =
      '<section class="dm-rename-modal" role="dialog" aria-modal="true" aria-label="重命名文档">' +
      '  <header class="dm-rename-head">' +
      '    <div>' +
      '      <h3>重命名文档</h3>' +
      '      <p>免审批立即生效，并写入操作审计日志</p>' +
      '    </div>' +
      '    <button type="button" class="dm-rename-close" data-dm-close aria-label="关闭">×</button>' +
      '  </header>' +
      '  <div class="dm-rename-body">' +
      '    <label class="dm-rename-label" for="dmRenameStem">' +
      '      <span>' + (parts.isOnline ? '文档标题' : '主文件名（扩展名已锁定）') + '</span>' +
      '      <span class="dm-rename-counter" id="dmRenameCounter">' + parts.stem.length + ' / 100</span>' +
      '    </label>' +
      '    <div class="dm-rename-input-group" id="dmRenameGroup">' +
      '      <input type="text" id="dmRenameStem" value="' + esc(parts.stem) + '" autocomplete="off" placeholder="请输入文档名称">' +
      (parts.ext ? '<span class="dm-rename-ext" id="dmRenameExt" title="扩展名已锁定，不可修改（守住同文档多版本文件类型一致基线）">' + esc(parts.ext) + '</span>' : '') +
      '    </div>' +
      '    <p class="dm-rename-hint">' +
      (parts.ext
        ? '上传型文件仅允许编辑主文件名，扩展名固定只读展示不可修改；禁止包含 / \\ : * ? " < > |。'
        : '平台在线新建文档无文件后缀，可直接编辑完整标题；禁止包含 / \\ : * ? " < > |。') +
      '    </p>' +
      '    <p class="dm-rename-error" id="dmRenameError" role="alert" hidden></p>' +
      '    <div class="dm-rename-sync-box">' +
      '      <b>联动同步说明：</b>重命名后将实时同步至文档列表、文档详情、全部历史版本（v1/v2/v3）及知识文档合集（标签），不触发重新切片解析；历史审批单保留原名称快照。' +
      '    </div>' +
      '  </div>' +
      '  <footer class="dm-rename-foot">' +
      '    <button type="button" class="dm-rename-btn" data-dm-close>取消</button>' +
      '    <button type="button" class="dm-rename-btn primary" id="dmRenameConfirm">确定重命名</button>' +
      '  </footer>' +
      '</section>';

    document.body.appendChild(mask);

    var input = mask.querySelector('#dmRenameStem');
    var group = mask.querySelector('#dmRenameGroup');
    var counter = mask.querySelector('#dmRenameCounter');
    var errEl = mask.querySelector('#dmRenameError');

    function close() {
      document.removeEventListener('keydown', onKey);
      if (mask.parentNode) mask.remove();
    }

    function onKey(e) {
      if (e.key === 'Escape') close();
    }

    function showError(msg) {
      errEl.textContent = msg || '';
      errEl.hidden = !msg;
      group.classList.toggle('invalid', !!msg);
    }

    function updateCounter() {
      var len = input.value.trim().length;
      counter.textContent = len + ' / 100';
      counter.classList.toggle('over', len === 0 || len > 100 || (len + parts.ext.length) > 100);
    }

    function submit() {
      var check = validateCandidate(input.value, parts.ext, doc, options.siblings);
      if (!check.ok) {
        showError(check.message);
        input.focus();
        return;
      }
      if (check.unchanged) {
        close();
        return;
      }
      var oldName = doc.name;
      var newName = check.fullName;
      if (window.KnoraDocMgmt && typeof window.KnoraDocMgmt.applyDocumentRename === 'function') {
        window.KnoraDocMgmt.applyDocumentRename({
          scope: options.scope || 'enterprise',
          space: options.space || '',
          docId: doc.id || '',
          originalName: doc._originalName || oldName,
          oldName: oldName,
          newName: newName,
          dvKey: options.dvKey || '',
          operator: '陈宇'
        });
      }
      close();
      if (typeof options.onRenamed === 'function') {
        options.onRenamed(newName, oldName);
      }
    }

    input.addEventListener('input', function () {
      updateCounter();
      if (!errEl.hidden) showError('');
    });
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });
    mask.querySelector('#dmRenameConfirm').addEventListener('click', submit);
    mask.addEventListener('click', function (e) {
      if (e.target === mask || e.target.closest('[data-dm-close]')) close();
    });
    document.addEventListener('keydown', onKey);

    updateCounter();
    input.focus();
    input.select();
  }

  window.KnoraDocRename = {
    open: openRenameModal,
    splitDocName: splitDocName,
    isInApproval: isInApproval,
    validateCandidate: validateCandidate
  };
})();
