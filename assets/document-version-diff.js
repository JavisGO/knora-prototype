(function () {
  'use strict';

  var LARGE_DOC_THRESHOLD = 200000;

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

  // Extract normalized Markdown/plain-text lines from a version
  function extractParsedText(v) {
    if (!v) return { ok: false, reason: '未找到版本数据', status: '未解析', text: '' };
    if (v.parseStatus === '未解析' || v.parseStatus === '解析失败' || v.parseStatus === '无提取文本') {
      return {
        ok: false,
        status: v.parseStatus,
        reason: '该版本暂无可对比的解析文本（状态：' + v.parseStatus + '）',
        text: ''
      };
    }
    if (typeof v.parsedText === 'string') {
      var trimmed = v.parsedText.trim();
      if (!trimmed) {
        return {
          ok: false,
          status: v.parseStatus || '无提取文本',
          reason: '该版本暂无可对比的解析文本（状态：' + (v.parseStatus || '无提取文本') + '）',
          text: ''
        };
      }
      return { ok: true, status: '解析成功', text: v.parsedText };
    }
    if (!v.html || !String(v.html).trim()) {
      return {
        ok: false,
        status: '未解析',
        reason: '该版本暂无可对比的解析文本（状态：未解析）',
        text: ''
      };
    }

    // Convert HTML paper snapshot into clean structured lines
    var holder = document.createElement('div');
    holder.innerHTML = v.html;
    var lines = [];

    function walk(node) {
      if (!node) return;
      if (node.nodeType === 3) {
        var t = node.nodeValue.replace(/\s+/g, ' ').trim();
        if (t) lines.push(t);
        return;
      }
      if (node.nodeType !== 1) return;
      var tag = node.tagName.toLowerCase();
      if (tag === 'script' || tag === 'style') return;
      if (/^h[1-6]$/.test(tag)) {
        var prefix = '#'.repeat(Number(tag.charAt(1))) + ' ';
        var txt = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (txt) lines.push(prefix + txt);
        return;
      }
      if (tag === 'tr') {
        var cells = Array.prototype.map.call(node.children, function (c) {
          return (c.textContent || '').replace(/\s+/g, ' ').trim();
        });
        if (cells.some(Boolean)) lines.push('| ' + cells.join(' | ') + ' |');
        return;
      }
      if (tag === 'li') {
        var liTxt = (node.textContent || '').replace(/\s+/g, ' ').trim();
        if (liTxt) lines.push('- ' + liTxt);
        return;
      }
      if (tag === 'p' || tag === 'div' || tag === 'blockquote') {
        var hasBlockChild = Array.prototype.some.call(node.children, function (c) {
          return /^(p|div|h[1-6]|table|ul|ol|section|article)$/i.test(c.tagName);
        });
        if (!hasBlockChild) {
          var pTxt = (node.innerText || node.textContent || '').replace(/\r/g, '').trim();
          if (pTxt) {
            pTxt.split('\n').forEach(function (part) {
              var s = part.trim();
              if (s) lines.push(s);
            });
          }
          return;
        }
      }
      Array.prototype.forEach.call(node.childNodes, walk);
    }

    walk(holder);
    var joined = lines.join('\n').trim();
    if (!joined) {
      return {
        ok: false,
        status: '无提取文本',
        reason: '该版本暂无可对比的解析文本（状态：无提取文本）',
        text: ''
      };
    }
    return { ok: true, status: '解析成功', text: joined };
  }

  // LCS diff on array of strings (fast DP for moderate sizes, greedy fallback if huge)
  function diffSequence(a, b) {
    var m = a.length;
    var n = b.length;
    if (m * n > 2500000) {
      // Fallback linear alignment for very large docs
      var ops = [];
      var maxLen = Math.max(m, n);
      for (var k = 0; k < maxLen; k++) {
        if (k < m && k < n && a[k] === b[k]) {
          ops.push({ type: 'eq', a: a[k], b: b[k] });
        } else {
          if (k < m) ops.push({ type: 'del', a: a[k] });
          if (k < n) ops.push({ type: 'add', b: b[k] });
        }
      }
      return ops;
    }

    var dp = new Array(m + 1);
    for (var i = 0; i <= m; i++) {
      dp[i] = new Int32Array(n + 1);
    }
    for (var i2 = m - 1; i2 >= 0; i2--) {
      for (var j2 = n - 1; j2 >= 0; j2--) {
        if (a[i2] === b[j2]) {
          dp[i2][j2] = dp[i2 + 1][j2 + 1] + 1;
        } else {
          dp[i2][j2] = dp[i2 + 1][j2] >= dp[i2][j2 + 1] ? dp[i2 + 1][j2] : dp[i2][j2 + 1];
        }
      }
    }

    var result = [];
    var x = 0;
    var y = 0;
    while (x < m && y < n) {
      if (a[x] === b[y]) {
        result.push({ type: 'eq', a: a[x], b: b[y] });
        x++;
        y++;
      } else if (dp[x + 1][y] >= dp[x][y + 1]) {
        result.push({ type: 'del', a: a[x] });
        x++;
      } else {
        result.push({ type: 'add', b: b[y] });
        y++;
      }
    }
    while (x < m) {
      result.push({ type: 'del', a: a[x++] });
    }
    while (y < n) {
      result.push({ type: 'add', b: b[y++] });
    }
    return result;
  }

  function tokenizeInline(line) {
    var tokens = String(line || '').match(/[a-zA-Z0-9_]+|[\u4e00-\u9fa5]|\s+|[^\s\w\u4e00-\u9fa5]/g);
    return tokens || [];
  }

  function renderInlineDiff(leftLine, rightLine, skipInline) {
    if (skipInline) {
      return { leftHtml: esc(leftLine), rightHtml: esc(rightLine) };
    }
    var aToks = tokenizeInline(leftLine);
    var bToks = tokenizeInline(rightLine);
    if (aToks.length * bToks.length > 120000) {
      return { leftHtml: esc(leftLine), rightHtml: esc(rightLine) };
    }
    var ops = diffSequence(aToks, bToks);
    var leftParts = [];
    var rightParts = [];
    var delBuf = '';
    var addBuf = '';

    function flush() {
      if (delBuf) {
        leftParts.push('<del>' + esc(delBuf) + '</del>');
        delBuf = '';
      }
      if (addBuf) {
        rightParts.push('<ins>' + esc(addBuf) + '</ins>');
        addBuf = '';
      }
    }

    ops.forEach(function (op) {
      if (op.type === 'eq') {
        flush();
        leftParts.push(esc(op.a));
        rightParts.push(esc(op.b));
      } else if (op.type === 'del') {
        delBuf += op.a;
      } else if (op.type === 'add') {
        addBuf += op.b;
      }
    });
    flush();

    return {
      leftHtml: leftParts.join(''),
      rightHtml: rightParts.join('')
    };
  }

  // Build aligned side-by-side rows and hunk metadata
  function buildAlignedDiff(leftText, rightText, skipInline) {
    var leftLines = leftText.split(/\r?\n/);
    var rightLines = rightText.split(/\r?\n/);
    var ops = diffSequence(leftLines, rightLines);

    var rows = [];
    var hunks = [];
    var addCount = 0;
    var delCount = 0;
    var leftNum = 1;
    var rightNum = 1;
    var i = 0;

    while (i < ops.length) {
      if (ops[i].type === 'eq') {
        rows.push({
          kind: 'eq',
          hunkIndex: -1,
          leftNum: leftNum++,
          rightNum: rightNum++,
          leftHtml: esc(ops[i].a),
          rightHtml: esc(ops[i].b)
        });
        i++;
        continue;
      }

      // Collect contiguous non-eq block as one diff hunk
      var dels = [];
      var adds = [];
      while (i < ops.length && ops[i].type !== 'eq') {
        if (ops[i].type === 'del') dels.push(ops[i].a);
        else adds.push(ops[i].b);
        i++;
      }

      var hunkIdx = hunks.length;
      var startRow = rows.length;
      var pairCount = Math.max(dels.length, adds.length);

      for (var p = 0; p < pairCount; p++) {
        var hasL = p < dels.length;
        var hasR = p < adds.length;
        if (hasL && hasR) {
          var inline = renderInlineDiff(dels[p], adds[p], skipInline);
          rows.push({
            kind: 'mod',
            hunkIndex: hunkIdx,
            leftNum: leftNum++,
            rightNum: rightNum++,
            leftHtml: inline.leftHtml,
            rightHtml: inline.rightHtml
          });
          delCount++;
          addCount++;
        } else if (hasL) {
          rows.push({
            kind: 'del',
            hunkIndex: hunkIdx,
            leftNum: leftNum++,
            rightNum: '',
            leftHtml: '<del>' + esc(dels[p]) + '</del>',
            rightHtml: ''
          });
          delCount++;
        } else if (hasR) {
          rows.push({
            kind: 'add',
            hunkIndex: hunkIdx,
            leftNum: '',
            rightNum: rightNum++,
            leftHtml: '',
            rightHtml: '<ins>' + esc(adds[p]) + '</ins>'
          });
          addCount++;
        }
      }

      hunks.push({
        index: hunkIdx,
        startRow: startRow,
        endRow: rows.length - 1
      });
    }

    return {
      rows: rows,
      hunks: hunks,
      addCount: addCount,
      delCount: delCount
    };
  }

  // Choose default (leftId, rightId) per PRD 3.2.1
  function resolveDefaultPair(versions, effectiveId, clickedVersionId) {
    if (!versions || versions.length < 2) return null;
    // versions are stored oldest -> newest
    var activeIdx = versions.findIndex(function (v) { return v.id === effectiveId; });
    if (activeIdx < 0) activeIdx = versions.length - 1;
    var active = versions[activeIdx];

    if (clickedVersionId) {
      var clickedIdx = versions.findIndex(function (v) { return v.id === clickedVersionId; });
      if (clickedIdx >= 0) {
        if (versions[clickedIdx].id !== active.id) {
          return { leftId: versions[clickedIdx].id, rightId: active.id };
        }
        // Clicked IS the active version: left = previous version
        var prevForClicked = clickedIdx > 0 ? versions[clickedIdx - 1] : versions[clickedIdx + 1];
        return { leftId: prevForClicked.id, rightId: active.id };
      }
    }

    // Triggered from top button: right = active (or latest), left = previous version
    var leftIdx = activeIdx > 0 ? activeIdx - 1 : activeIdx + 1;
    return { leftId: versions[leftIdx].id, rightId: active.id };
  }

  function openVersionDiffModal(options) {
    var meta = options.meta || {};
    var rec = options.rec || {};
    var versions = Array.isArray(rec.versions) ? rec.versions.slice() : [];
    if (versions.length < 2) return;

    var existing = document.getElementById('dvDiffMask');
    if (existing) existing.remove();

    var pair = resolveDefaultPair(versions, rec.effectiveId, options.clickedVersionId);
    var state = {
      leftId: pair.leftId,
      rightId: pair.rightId,
      mode: 'full', // 'full' | 'diff'
      activeHunk: 0,
      expandedFolds: new Set(),
      hunks: []
    };

    var mask = document.createElement('div');
    mask.className = 'dv-diff-mask';
    mask.id = 'dvDiffMask';
    mask.innerHTML =
      '<section class="dv-diff-dialog" role="dialog" aria-modal="true" aria-label="文档版本对比">' +
      '  <header class="dv-diff-header">' +
      '    <div class="dv-diff-header-title">' +
      '      <h2 id="dvDiffDocName">版本对比 · ' + esc(meta.name || '文档') + '</h2>' +
      '      <span class="dv-diff-readonly-badge">两栏对比 · 纯只读</span>' +
      '    </div>' +
      '    <button type="button" class="dv-diff-close" id="dvDiffClose" aria-label="关闭">×</button>' +
      '  </header>' +
      '  <div class="dv-diff-selectors">' +
      '    <div class="dv-diff-side-picker">' +
      '      <div class="dv-diff-side-top">' +
      '        <span class="dv-diff-side-label">基准版本（左）</span>' +
      '        <select id="dvDiffLeftSelect" aria-label="选择左侧对比基准版本"></select>' +
      '      </div>' +
      '      <div class="dv-diff-side-meta" id="dvDiffLeftMeta"></div>' +
      '    </div>' +
      '    <button type="button" class="dv-diff-swap-btn" id="dvDiffSwap" title="互换左右对比版本">⇄ 互换左右</button>' +
      '    <div class="dv-diff-side-picker">' +
      '      <div class="dv-diff-side-top">' +
      '        <span class="dv-diff-side-label">目标版本（右）</span>' +
      '        <select id="dvDiffRightSelect" aria-label="选择右侧目标对比版本"></select>' +
      '      </div>' +
      '      <div class="dv-diff-side-meta" id="dvDiffRightMeta"></div>' +
      '    </div>' +
      '  </div>' +
      '  <div class="dv-diff-notice">' +
      '    <span>ⓘ 基于文档解析文本对比，不含纯排版与图片像素差异</span>' +
      '    <span id="dvDiffLargeNotice" style="color:#b45309;font-weight:600;" hidden></span>' +
      '  </div>' +
      '  <div class="dv-diff-toolbar">' +
      '    <div class="dv-diff-stats" id="dvDiffStats"></div>' +
      '    <div class="dv-diff-controls">' +
      '      <div class="dv-diff-mode-toggle" role="tablist" aria-label="视图模式">' +
      '        <button type="button" data-dv-diff-mode="full" class="active">查看全文</button>' +
      '        <button type="button" data-dv-diff-mode="diff">只看差异</button>' +
      '      </div>' +
      '      <div class="dv-diff-nav">' +
      '        <button type="button" id="dvDiffPrev" title="快捷键 Alt + ↑">↑ 上一处差异</button>' +
      '        <span class="dv-diff-nav-pos" id="dvDiffPos">0 / 0</span>' +
      '        <button type="button" id="dvDiffNext" title="快捷键 Alt + ↓">↓ 下一处差异</button>' +
      '      </div>' +
      '      <span class="dv-diff-sync-tag">同步滚动：已开启</span>' +
      '    </div>' +
      '  </div>' +
      '  <div class="dv-diff-body">' +
      '    <div class="dv-diff-pane-wrap">' +
      '      <div class="dv-diff-pane-head"><span id="dvDiffLeftHead">左侧基准版本</span><span style="color:#c62828;font-weight:500;">红色 = 删除 / 旧内容</span></div>' +
      '      <div class="dv-diff-pane" id="dvDiffLeftPane"></div>' +
      '    </div>' +
      '    <div class="dv-diff-pane-wrap">' +
      '      <div class="dv-diff-pane-head"><span id="dvDiffRightHead">右侧目标版本</span><span style="color:#0f7b3f;font-weight:500;">绿色 = 新增 / 新内容</span></div>' +
      '      <div class="dv-diff-pane" id="dvDiffRightPane"></div>' +
      '    </div>' +
      '  </div>' +
      '</section>';

    document.body.appendChild(mask);

    var leftSelect = mask.querySelector('#dvDiffLeftSelect');
    var rightSelect = mask.querySelector('#dvDiffRightSelect');
    var leftPane = mask.querySelector('#dvDiffLeftPane');
    var rightPane = mask.querySelector('#dvDiffRightPane');

    // Synchronized scrolling between left & right panes
    var syncing = null;
    function onScroll(src, dst, tag) {
      if (syncing && syncing !== tag) return;
      syncing = tag;
      dst.scrollTop = src.scrollTop;
      dst.scrollLeft = src.scrollLeft;
      requestAnimationFrame(function () {
        if (syncing === tag) syncing = null;
      });
    }
    leftPane.addEventListener('scroll', function () { onScroll(leftPane, rightPane, 'L'); });
    rightPane.addEventListener('scroll', function () { onScroll(rightPane, leftPane, 'R'); });

    function close() {
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', alignRowHeights);
      if (mask.parentNode) mask.remove();
    }

    function onKey(e) {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close();
      } else if (e.altKey && e.key === 'ArrowDown') {
        e.preventDefault();
        jumpHunk(1);
      } else if (e.altKey && e.key === 'ArrowUp') {
        e.preventDefault();
        jumpHunk(-1);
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

    function renderMeta(el, v) {
      if (!v) { el.innerHTML = ''; return; }
      var role = versionRoleLabel(v, rec.effectiveId);
      var parsed = extractParsedText(v);
      el.innerHTML =
        '<span class="dv-diff-vbadge ' + role.cls + '">' + esc(role.text) + '</span>' +
        (!parsed.ok ? '<span class="dv-diff-vbadge unparsed">' + esc(parsed.status) + '</span>' : '') +
        '<span>更新：' + esc(v.updatedAt || v.createdAt || '—') + '</span>' +
        '<span>创建人：' + esc(v.creator || '陈宇') + '</span>' +
        (v.note ? '<span title="' + esc(v.note) + '">说明：' + esc(v.note) + '</span>' : '');
    }

    function renderEmptyPane(parsedInfo, v) {
      return (
        '<div class="dv-diff-empty-pane">' +
        '  <div class="dv-diff-empty-icon">!</div>' +
        '  <h3>' + esc(parsedInfo.reason) + '</h3>' +
        '  <p>版本 v' + esc(v.number) + ' 当前状态为「' + esc(parsedInfo.status) + '」，暂无法提取正文用于文本差异对比。请等待文档解析完成，或切换其他已解析版本。</p>' +
        '</div>'
      );
    }

    function renderPlainReadonlyPane(text) {
      return text.split(/\r?\n/).map(function (line, idx) {
        return '<div class="dv-diff-row eq"><span class="dv-diff-ln">' + (idx + 1) + '</span><span class="dv-diff-sign"></span><span class="dv-diff-code">' + esc(line) + '</span></div>';
      }).join('');
    }

    function alignRowHeights() {
      var lRows = leftPane.children;
      var rRows = rightPane.children;
      if (!lRows.length || lRows.length !== rRows.length) return;
      for (var i = 0; i < lRows.length; i++) {
        lRows[i].style.minHeight = '';
        rRows[i].style.minHeight = '';
      }
      for (var j = 0; j < lRows.length; j++) {
        var h = Math.max(lRows[j].offsetHeight, rRows[j].offsetHeight);
        if (h > 0) {
          lRows[j].style.minHeight = h + 'px';
          rRows[j].style.minHeight = h + 'px';
        }
      }
    }

    function highlightActiveHunk(scrollIntoView) {
      mask.querySelectorAll('.dv-diff-row.active-hunk').forEach(function (el) {
        el.classList.remove('active-hunk');
      });
      var posEl = mask.querySelector('#dvDiffPos');
      if (!state.hunks.length) {
        posEl.textContent = '0 / 0';
        return;
      }
      if (state.activeHunk < 0) state.activeHunk = 0;
      if (state.activeHunk >= state.hunks.length) state.activeHunk = state.hunks.length - 1;
      posEl.textContent = (state.activeHunk + 1) + ' / ' + state.hunks.length;

      var selector = '[data-hunk="' + state.activeHunk + '"]';
      var lTargets = leftPane.querySelectorAll(selector);
      var rTargets = rightPane.querySelectorAll(selector);
      lTargets.forEach(function (el) { el.classList.add('active-hunk'); });
      rTargets.forEach(function (el) { el.classList.add('active-hunk'); });

      if (scrollIntoView && lTargets.length) {
        var top = Math.max(0, lTargets[0].offsetTop - 72);
        leftPane.scrollTo({ top: top, behavior: 'smooth' });
        rightPane.scrollTo({ top: top, behavior: 'smooth' });
      }
    }

    function jumpHunk(delta) {
      if (!state.hunks.length) return;
      state.activeHunk = (state.activeHunk + delta + state.hunks.length) % state.hunks.length;
      highlightActiveHunk(true);
    }

    function renderDiff() {
      var leftV = versions.find(function (v) { return v.id === state.leftId; });
      var rightV = versions.find(function (v) { return v.id === state.rightId; });
      if (!leftV || !rightV) return;

      populateSelect(leftSelect, state.leftId, state.rightId);
      populateSelect(rightSelect, state.rightId, state.leftId);
      renderMeta(mask.querySelector('#dvDiffLeftMeta'), leftV);
      renderMeta(mask.querySelector('#dvDiffRightMeta'), rightV);

      mask.querySelector('#dvDiffLeftHead').textContent = 'v' + leftV.number + '（基准版本）';
      mask.querySelector('#dvDiffRightHead').textContent = 'v' + rightV.number + '（目标版本）';

      var leftParsed = extractParsedText(leftV);
      var rightParsed = extractParsedText(rightV);
      var statsEl = mask.querySelector('#dvDiffStats');
      var largeNotice = mask.querySelector('#dvDiffLargeNotice');
      var prevBtn = mask.querySelector('#dvDiffPrev');
      var nextBtn = mask.querySelector('#dvDiffNext');

      largeNotice.hidden = true;

      // AC-A09: Graceful fallback when either side has no parsed text
      if (!leftParsed.ok || !rightParsed.ok) {
        state.hunks = [];
        statsEl.innerHTML = '<span class="dv-diff-stat-warn">⚠ 存在暂无可对比解析文本的版本，无法计算文本差异</span>';
        prevBtn.disabled = true;
        nextBtn.disabled = true;
        mask.querySelector('#dvDiffPos').textContent = '0 / 0';
        leftPane.innerHTML = leftParsed.ok ? renderPlainReadonlyPane(leftParsed.text) : renderEmptyPane(leftParsed, leftV);
        rightPane.innerHTML = rightParsed.ok ? renderPlainReadonlyPane(rightParsed.text) : renderEmptyPane(rightParsed, rightV);
        return;
      }

      var isLarge = leftParsed.text.length > LARGE_DOC_THRESHOLD || rightParsed.text.length > LARGE_DOC_THRESHOLD;
      if (isLarge) {
        largeNotice.textContent = '当前文档解析文本超过 200,000 字符，已自动降级为行级对比以保障流畅度';
        largeNotice.hidden = false;
      }

      var diff = buildAlignedDiff(leftParsed.text, rightParsed.text, isLarge);
      state.hunks = diff.hunks;

      if (!diff.hunks.length) {
        statsEl.innerHTML = '<span class="dv-diff-stat-same">✓ 两个版本解析文本无差异</span>';
        prevBtn.disabled = true;
        nextBtn.disabled = true;
      } else {
        statsEl.innerHTML =
          '<span>共 <b>' + diff.hunks.length + '</b> 处差异</span>' +
          '<span>（<span class="dv-diff-stat-add">+' + diff.addCount + ' 处新增</span> / <span class="dv-diff-stat-del">-' + diff.delCount + ' 处删除</span>）</span>';
        prevBtn.disabled = false;
        nextBtn.disabled = false;
      }

      // Compute visible mask for "只看差异" mode (keep 3 context lines around every diff row)
      var totalRows = diff.rows.length;
      var visible = new Array(totalRows);
      if (state.mode === 'full' || !diff.hunks.length) {
        for (var a = 0; a < totalRows; a++) visible[a] = true;
      } else {
        for (var b = 0; b < totalRows; b++) visible[b] = false;
        diff.rows.forEach(function (r, idx) {
          if (r.kind !== 'eq') {
            for (var c = Math.max(0, idx - 3); c <= Math.min(totalRows - 1, idx + 3); c++) {
              visible[c] = true;
            }
          }
        });
      }

      var leftChunks = [];
      var rightChunks = [];
      var idx = 0;

      while (idx < totalRows) {
        if (!visible[idx]) {
          var foldStart = idx;
          while (idx < totalRows && !visible[idx]) idx++;
          var foldEnd = idx;
          var foldId = foldStart + '-' + foldEnd;
          if (!state.expandedFolds.has(foldId)) {
            var hiddenCount = foldEnd - foldStart;
            var foldHtml = '<div class="dv-diff-fold" data-dv-fold="' + foldId + '">⋯ 展开隐藏的 ' + hiddenCount + ' 行相同上下文 ⋯</div>';
            leftChunks.push(foldHtml);
            rightChunks.push(foldHtml);
            continue;
          }
          // If expanded, rewind and render these lines
          idx = foldStart;
          while (idx < foldEnd) {
            appendRow(diff.rows[idx++], leftChunks, rightChunks);
          }
          continue;
        }
        appendRow(diff.rows[idx++], leftChunks, rightChunks);
      }

      leftPane.innerHTML = leftChunks.join('');
      rightPane.innerHTML = rightChunks.join('');

      mask.querySelectorAll('[data-dv-fold]').forEach(function (el) {
        el.addEventListener('click', function () {
          state.expandedFolds.add(el.dataset.dvFold);
          renderDiff();
        });
      });

      requestAnimationFrame(function () {
        alignRowHeights();
        highlightActiveHunk(false);
      });
    }

    function appendRow(r, leftChunks, rightChunks) {
      var hunkAttr = r.hunkIndex >= 0 ? ' data-hunk="' + r.hunkIndex + '"' : '';
      if (r.kind === 'eq') {
        leftChunks.push('<div class="dv-diff-row eq"><span class="dv-diff-ln">' + r.leftNum + '</span><span class="dv-diff-sign"></span><span class="dv-diff-code">' + r.leftHtml + '</span></div>');
        rightChunks.push('<div class="dv-diff-row eq"><span class="dv-diff-ln">' + r.rightNum + '</span><span class="dv-diff-sign"></span><span class="dv-diff-code">' + r.rightHtml + '</span></div>');
      } else if (r.kind === 'mod') {
        leftChunks.push('<div class="dv-diff-row del"' + hunkAttr + '><span class="dv-diff-ln">' + r.leftNum + '</span><span class="dv-diff-sign">−</span><span class="dv-diff-code">' + r.leftHtml + '</span></div>');
        rightChunks.push('<div class="dv-diff-row add"' + hunkAttr + '><span class="dv-diff-ln">' + r.rightNum + '</span><span class="dv-diff-sign">+</span><span class="dv-diff-code">' + r.rightHtml + '</span></div>');
      } else if (r.kind === 'del') {
        leftChunks.push('<div class="dv-diff-row del"' + hunkAttr + '><span class="dv-diff-ln">' + r.leftNum + '</span><span class="dv-diff-sign">−</span><span class="dv-diff-code">' + r.leftHtml + '</span></div>');
        rightChunks.push('<div class="dv-diff-row placeholder"' + hunkAttr + '><span class="dv-diff-ln"></span><span class="dv-diff-sign"></span><span class="dv-diff-code">&nbsp;</span></div>');
      } else if (r.kind === 'add') {
        leftChunks.push('<div class="dv-diff-row placeholder"' + hunkAttr + '><span class="dv-diff-ln"></span><span class="dv-diff-sign"></span><span class="dv-diff-code">&nbsp;</span></div>');
        rightChunks.push('<div class="dv-diff-row add"' + hunkAttr + '><span class="dv-diff-ln">' + r.rightNum + '</span><span class="dv-diff-sign">+</span><span class="dv-diff-code">' + r.rightHtml + '</span></div>');
      }
    }

    leftSelect.addEventListener('change', function () {
      if (leftSelect.value === state.rightId) return;
      state.leftId = leftSelect.value;
      state.activeHunk = 0;
      state.expandedFolds.clear();
      renderDiff();
    });

    rightSelect.addEventListener('change', function () {
      if (rightSelect.value === state.leftId) return;
      state.rightId = rightSelect.value;
      state.activeHunk = 0;
      state.expandedFolds.clear();
      renderDiff();
    });

    mask.querySelector('#dvDiffSwap').addEventListener('click', function () {
      var tmp = state.leftId;
      state.leftId = state.rightId;
      state.rightId = tmp;
      state.activeHunk = 0;
      state.expandedFolds.clear();
      renderDiff();
    });

    mask.querySelectorAll('[data-dv-diff-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.mode = btn.dataset.dvDiffMode;
        state.expandedFolds.clear();
        mask.querySelectorAll('[data-dv-diff-mode]').forEach(function (b) {
          b.classList.toggle('active', b === btn);
        });
        renderDiff();
      });
    });

    mask.querySelector('#dvDiffPrev').addEventListener('click', function () { jumpHunk(-1); });
    mask.querySelector('#dvDiffNext').addEventListener('click', function () { jumpHunk(1); });
    mask.querySelector('#dvDiffClose').addEventListener('click', close);
    mask.addEventListener('click', function (e) {
      if (e.target === mask) close();
    });
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', alignRowHeights);

    renderDiff();
  }

  window.KnoraDocumentVersionDiff = {
    open: openVersionDiffModal,
    extractParsedText: extractParsedText,
    buildAlignedDiff: buildAlignedDiff
  };
})();
