(function () {
  'use strict';

  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  function versionRoleLabel(v, effectiveId) {
    if (v.id === effectiveId || v.status === '已发布') return { text: '当前生效', cls: 'effective' };
    if (v.status === '历史版本' || v.everPublished) return { text: '历史版本', cls: 'history' };
    return { text: '未发布', cls: 'draft' };
  }

  // Render simple Markdown-style structured text as clean read-only HTML
  function markdownToReadonlyHtml(text) {
    var lines = String(text || '').split(/\r?\n/);
    var html = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i].trim();
      if (!line) {
        i++;
        continue;
      }

      // Headings
      if (line.indexOf('### ') === 0) {
        html.push('<h3>' + esc(line.slice(4)) + '</h3>');
        i++;
        continue;
      }
      if (line.indexOf('## ') === 0) {
        html.push('<h2>' + esc(line.slice(3)) + '</h2>');
        i++;
        continue;
      }
      if (line.indexOf('# ') === 0) {
        html.push('<h1>' + esc(line.slice(2)) + '</h1>');
        i++;
        continue;
      }

      // Pipe tables
      if (line.charAt(0) === '|' && line.charAt(line.length - 1) === '|') {
        var tableLines = [];
        while (i < lines.length) {
          var t = lines[i].trim();
          if (t.charAt(0) === '|' && t.charAt(t.length - 1) === '|') {
            tableLines.push(t);
            i++;
          } else {
            break;
          }
        }
        var parsedRows = tableLines
          .map(function (row) {
            return row.slice(1, -1).split('|').map(function (c) { return c.trim(); });
          })
          .filter(function (cells) {
            return !cells.every(function (c) { return /^[-:]+$/.test(c); });
          });
        if (parsedRows.length) {
          var head = parsedRows[0];
          var body = parsedRows.slice(1);
          html.push(
            '<table><thead><tr>' +
            head.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('') +
            '</tr></thead><tbody>' +
            body.map(function (r) {
              return '<tr>' + r.map(function (c) { return '<td>' + esc(c) + '</td>'; }).join('') + '</tr>';
            }).join('') +
            '</tbody></table>'
          );
        }
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(line)) {
        var olItems = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          olItems.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
          i++;
        }
        html.push('<ol>' + olItems.map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('') + '</ol>');
        continue;
      }

      // Unordered list
      if (/^[-*]\s+/.test(line)) {
        var ulItems = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          ulItems.push(lines[i].trim().replace(/^[-*]\s+/, ''));
          i++;
        }
        html.push('<ul>' + ulItems.map(function (item) { return '<li>' + esc(item) + '</li>'; }).join('') + '</ul>');
        continue;
      }

      html.push('<p>' + esc(line) + '</p>');
      i++;
    }

    return html.join('');
  }

  // Sanitize read-only HTML snapshot if a version only has edited HTML
  function sanitizeReadonlyHtml(rawHtml) {
    var holder = document.createElement('div');
    holder.innerHTML = rawHtml;
    holder.querySelectorAll('script, style').forEach(function (el) { el.remove(); });
    holder.querySelectorAll('*').forEach(function (el) {
      Array.prototype.slice.call(el.attributes).forEach(function (attr) {
        if (/^on/i.test(attr.name)) el.removeAttribute(attr.name);
      });
      if (el.hasAttribute('contenteditable')) el.removeAttribute('contenteditable');
    });
    return holder.innerHTML.trim();
  }

  function resolveVersionPreview(v) {
    if (!v) {
      return { ok: false, status: '未解析', reason: '该版本暂无可预览内容（状态：未解析）', html: '' };
    }
    if (v.parseStatus === '未解析' || v.parseStatus === '解析失败' || v.parseStatus === '无可预览内容') {
      return {
        ok: false,
        status: v.parseStatus,
        reason: '该版本暂无可预览内容（状态：' + v.parseStatus + '）',
        html: ''
      };
    }
    if (typeof v.parsedText === 'string') {
      var trimmed = v.parsedText.trim();
      if (!trimmed) {
        var st = v.parseStatus || '无可预览内容';
        return {
          ok: false,
          status: st,
          reason: '该版本暂无可预览内容（状态：' + st + '）',
          html: ''
        };
      }
      return { ok: true, status: '解析成功', html: markdownToReadonlyHtml(trimmed) };
    }
    if (v.html && String(v.html).trim()) {
      var clean = sanitizeReadonlyHtml(v.html);
      if (clean) return { ok: true, status: '解析成功', html: clean };
    }
    return {
      ok: false,
      status: '未解析',
      reason: '该版本暂无可预览内容（状态：未解析）',
      html: ''
    };
  }

  // Default (leftId, rightId) selection per PRD 3.2.1
  function resolveDefaultPair(versions, effectiveId, clickedVersionId) {
    if (!versions || versions.length < 2) return null;
    var activeIdx = versions.findIndex(function (v) { return v.id === effectiveId; });
    if (activeIdx < 0) activeIdx = versions.length - 1;
    var active = versions[activeIdx];

    if (clickedVersionId) {
      var clickedIdx = versions.findIndex(function (v) { return v.id === clickedVersionId; });
      if (clickedIdx >= 0) {
        if (versions[clickedIdx].id !== active.id) {
          return { leftId: versions[clickedIdx].id, rightId: active.id };
        }
        var prevForClicked = clickedIdx > 0 ? versions[clickedIdx - 1] : versions[clickedIdx + 1];
        return { leftId: prevForClicked.id, rightId: active.id };
      }
    }

    var leftIdx = activeIdx > 0 ? activeIdx - 1 : activeIdx + 1;
    return { leftId: versions[leftIdx].id, rightId: active.id };
  }

  function openVersionCompareModal(options) {
    var meta = options.meta || {};
    var rec = options.rec || {};
    var versions = Array.isArray(rec.versions) ? rec.versions.slice() : [];
    if (versions.length < 2) return;

    var existing = document.getElementById('dvDiffMask');
    if (existing) existing.remove();

    var pair = null;
    if (options.leftId && options.rightId && options.leftId !== options.rightId) {
      var leftFound = versions.find(function (v) { return v.id === options.leftId; });
      var rightFound = versions.find(function (v) { return v.id === options.rightId; });
      if (leftFound && rightFound) {
        var leftNum = Number(leftFound.number) || 0;
        var rightNum = Number(rightFound.number) || 0;
        pair = leftNum <= rightNum
          ? { leftId: leftFound.id, rightId: rightFound.id }
          : { leftId: rightFound.id, rightId: leftFound.id };
      }
    }
    if (!pair) {
      pair = resolveDefaultPair(versions, rec.effectiveId, options.clickedVersionId);
    }
    var state = {
      leftId: pair.leftId,
      rightId: pair.rightId
    };

    var mask = document.createElement('div');
    mask.className = 'dv-diff-mask';
    mask.id = 'dvDiffMask';
    mask.innerHTML =
      '<section class="dv-diff-dialog" role="dialog" aria-modal="true" aria-label="文档版本对比">' +
      '  <header class="dv-diff-header">' +
      '    <div class="dv-diff-header-title">' +
      '      <h2 id="dvDiffDocName">版本对比 · ' + esc(meta.name || '文档') + '</h2>' +
      '      <span class="dv-diff-readonly-badge">两栏左右对照 · 纯只读</span>' +
      '    </div>' +
      '    <button type="button" class="dv-diff-close" id="dvDiffClose" aria-label="关闭">×</button>' +
      '  </header>' +
      '  <div class="dv-diff-selectors">' +
      '    <div class="dv-diff-side-picker">' +
      '      <div class="dv-diff-side-top">' +
      '        <span class="dv-diff-side-label">左栏版本</span>' +
      '        <select id="dvDiffLeftSelect" aria-label="选择左栏展示版本"></select>' +
      '      </div>' +
      '      <div class="dv-diff-side-meta" id="dvDiffLeftMeta"></div>' +
      '    </div>' +
      '    <div class="dv-diff-side-picker">' +
      '      <div class="dv-diff-side-top">' +
      '        <span class="dv-diff-side-label">右栏版本</span>' +
      '        <select id="dvDiffRightSelect" aria-label="选择右栏展示版本"></select>' +
      '      </div>' +
      '      <div class="dv-diff-side-meta" id="dvDiffRightMeta"></div>' +
      '    </div>' +
      '  </div>' +
      '  <div class="dv-diff-body">' +
      '    <div class="dv-diff-pane-wrap">' +
      '      <div class="dv-diff-pane" id="dvDiffLeftPane"></div>' +
      '    </div>' +
      '    <div class="dv-diff-pane-wrap">' +
      '      <div class="dv-diff-pane" id="dvDiffRightPane"></div>' +
      '    </div>' +
      '  </div>' +
      '</section>';

    document.body.appendChild(mask);

    var leftSelect = mask.querySelector('#dvDiffLeftSelect');
    var rightSelect = mask.querySelector('#dvDiffRightSelect');
    var leftPane = mask.querySelector('#dvDiffLeftPane');
    var rightPane = mask.querySelector('#dvDiffRightPane');

    function close() {
      document.removeEventListener('keydown', onKey);
      if (mask.parentNode) mask.remove();
    }

    function onKey(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      }
    }

    function populateSelect(sel, selectedId, disabledId) {
      var list = versions.slice().reverse();
      sel.innerHTML = list.map(function (v) {
        var role = versionRoleLabel(v, rec.effectiveId);
        var unparsedSuffix = (v.parseStatus === '未解析' || v.parseStatus === '解析失败') ? ' · ' + v.parseStatus : '';
        var label = 'v' + v.number + ' [' + role.text + unparsedSuffix + '] · ' + (v.updatedAt || v.createdAt || '') + ' · ' + (v.creator || '陈宇');
        return '<option value="' + esc(v.id) + '"' + (v.id === selectedId ? ' selected' : '') + (v.id === disabledId ? ' disabled' : '') + '>' + esc(label) + '</option>';
      }).join('');
    }

    function renderMeta(el, v, preview) {
      if (!v) {
        el.innerHTML = '';
        return;
      }
      var role = versionRoleLabel(v, rec.effectiveId);
      el.innerHTML =
        '<span class="dv-diff-vbadge ' + role.cls + '">' + esc(role.text) + '</span>' +
        (!preview.ok ? '<span class="dv-diff-vbadge unparsed">' + esc(preview.status) + '</span>' : '') +
        '<span>保存时间：' + esc(v.updatedAt || v.createdAt || '—') + '</span>' +
        '<span>创建人：' + esc(v.creator || '陈宇') + '</span>' +
        (v.note ? '<span title="' + esc(v.note) + '">说明：' + esc(v.note) + '</span>' : '');
    }

    function renderPane(paneEl, v, preview) {
      if (!preview.ok) {
        paneEl.innerHTML =
          '<div class="dv-diff-empty-pane">' +
          '  <div class="dv-diff-empty-icon">!</div>' +
          '  <h3>' + esc(preview.reason) + '</h3>' +
          '  <p>版本 v' + esc(v.number) + ' 当前状态为「' + esc(preview.status) + '」，暂无法展示正文预览；另一侧版本仍可正常阅读。</p>' +
          '</div>';
        return;
      }
      paneEl.innerHTML = '<article class="dv-compare-paper">' + preview.html + '</article>';
      paneEl.scrollTop = 0;
    }

    function render() {
      var leftV = versions.find(function (v) { return v.id === state.leftId; });
      var rightV = versions.find(function (v) { return v.id === state.rightId; });
      if (!leftV || !rightV) return;

      populateSelect(leftSelect, state.leftId, state.rightId);
      populateSelect(rightSelect, state.rightId, state.leftId);

      var leftPreview = resolveVersionPreview(leftV);
      var rightPreview = resolveVersionPreview(rightV);

      renderMeta(mask.querySelector('#dvDiffLeftMeta'), leftV, leftPreview);
      renderMeta(mask.querySelector('#dvDiffRightMeta'), rightV, rightPreview);
      renderPane(leftPane, leftV, leftPreview);
      renderPane(rightPane, rightV, rightPreview);
    }

    leftSelect.addEventListener('change', function () {
      if (leftSelect.value === state.rightId) return;
      state.leftId = leftSelect.value;
      render();
    });

    rightSelect.addEventListener('change', function () {
      if (rightSelect.value === state.leftId) return;
      state.rightId = rightSelect.value;
      render();
    });

    mask.querySelector('#dvDiffClose').addEventListener('click', close);
    mask.addEventListener('click', function (e) {
      if (e.target === mask) close();
    });
    document.addEventListener('keydown', onKey);

    render();
  }

  window.KnoraDocumentVersionDiff = {
    open: openVersionCompareModal,
    resolveVersionPreview: resolveVersionPreview
  };
})();
