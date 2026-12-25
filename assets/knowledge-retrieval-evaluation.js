(function () {
  'use strict';

  const knowledgeHead = document.querySelector('#listPage .kb-more-wrap');
  if (!knowledgeHead) return;

  const E = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  })[char]);
  function uid() {
    // HTTP previews on a LAN may only expose getRandomValues.
    if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
    return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
  }
  const project = () => new URLSearchParams(location.search).get('project') || 'personal';
  const grades = ['基本一致', '高度相似', '基本相似', '不相似'];
  const answered = result => Boolean(String(result.answer || '').trim());

  function emptyDatabase() {
    return { sets: [], tasks: [] };
  }

  function normalizeRow(row) {
    return {
      id: row.id || uid(),
      question: String(row.question || ''),
      answer: String(row.answer || '')
    };
  }

  function normalizeLibrary(library) {
    if (!library) return null;
    return {
      id: String(library.id),
      name: String(library.name || '未命名知识库'),
      type: String(library.type || '')
    };
  }

  function normalizeSettings(settings) {
    return {
      krtMode: String(settings?.krtMode || 'SEMANTIC'),
      krtTopK: String(settings?.krtTopK ?? 20),
      krtScore: String(settings?.krtScore ?? '.4'),
      krtModel: String(settings?.krtModel || '')
    };
  }

  function retrievalModeLabel(value) {
    return ({
      SEMANTIC: '语义检索',
      FULL_TEXT: '全文检索',
      MIX: '混合检索',
      INTERSECTION: '交集检索'
    })[value] || value || '';
  }

  function normalizeResult(result) {
    const parts = Array.isArray(result.parts) ? result.parts.map(part => String(part)) : [];
    const referenceFiles = Array.isArray(result.referenceFiles)
      ? result.referenceFiles.map(file => String(file))
      : [];
    return {
      ...result,
      parts,
      recallAnswer: String(result.recallAnswer || parts.join('\n') || ''),
      referenceFiles,
      source: String(result.source || ''),
      note: String(result.note || '')
    };
  }

  function read() {
    try {
      const value = JSON.parse(localStorage.getItem('knora:retrieval-evaluation:' + project())) || emptyDatabase();
      value.sets = (value.sets || []).map(set => ({
        ...set,
        settings: normalizeSettings(set.settings),
        libraries: (set.libraries || []).map(normalizeLibrary).filter(Boolean),
        rows: (set.rows || []).map(normalizeRow)
      }));
      value.tasks = (value.tasks || []).map(task => {
        const mode = task.mode || (task.setName && !task.setName.startsWith('未使用') ? 'set' : 'retrieval');
        task.results = (task.results || []).map(normalizeResult);
        return { ...task, mode };
      }).filter(task => task.mode === 'set');
      return value;
    } catch {
      return emptyDatabase();
    }
  }

  let db = read();
  let draft = [];
  let editing = null;
  let activeTab = 'sets';

  function persist() {
    try {
      localStorage.setItem('knora:retrieval-evaluation:' + project(), JSON.stringify(db));
      return true;
    } catch {
      alert('保存失败，浏览器存储空间不足。');
      return false;
    }
  }

  const dialog = document.createElement('dialog');
  dialog.className = 'kre-dialog';
  document.body.append(dialog);

  const entry = document.createElement('button');
  entry.className = 'btn primary';
  entry.id = 'knowledgeEvaluationManager';
  entry.textContent = '测评管理';
  entry.onclick = () => {
    db = read();
    activeTab = 'sets';
    manager();
    dialog.showModal();
  };
  const retrievalEntry = document.getElementById('knowledgeRetrievalTest');
  if (retrievalEntry?.parentNode === knowledgeHead) {
    retrievalEntry.after(entry);
  } else {
    knowledgeHead.prepend(entry);
  }

  function shell(title, body, footer = '', back = 'manager') {
    dialog.innerHTML = `
      <header>
        <div class="kre-title-group">
          ${back ? '<button class="kre-back" data-do="' + back + '" aria-label="返回" title="返回">←</button>' : ''}
          <div><h2>${E(title)}</h2><small>知识库检索测评</small></div>
        </div>
        <button data-do="close" aria-label="关闭测评">×</button>
      </header>
      <main>${body}</main>
      ${footer === null ? '' : '<footer>' + footer + '</footer>'}
    `;
  }

  function error(text) {
    const alert = dialog.querySelector('[role="alert"]');
    if (alert) {
      alert.textContent = text;
    } else if (text) {
      window.alert(text);
    }
  }

  const icons = {
    view: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6Z M13 6l5 5"/></svg>',
    remove: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>',
    download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>',
    evaluate: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M10 8.5 16 12l-6 3.5Z"/></svg>'
  };

  const isDataLibrary = library => /数据知识库|STRUCT/.test(library.type || '');
  const taskStatus = task => task.status || 'completed';

  function statusLabel(task) {
    return ({ running: '测评中', completed: '已完成', failed: '失败' })[taskStatus(task)] || '失败';
  }

  function modeLabel(task) {
    return '测评集测评';
  }

  function libraryMeta(library) {
    return isDataLibrary(library)
      ? '数据知识库 · ' + (library.rows ?? '—') + ' 条记录'
      : (library.docs ?? 0) + ' 篇文档';
  }

  function libraryTags(libraries, emptyText = '未绑定知识库') {
    if (!libraries?.length) return '<span class="kre-legacy">' + E(emptyText) + '</span>';
    return '<div class="kre-library-tags">' + libraries.map(library =>
      '<span class="kre-library-tag">' + E(library.name) + '</span>'
    ).join('') + '</div>';
  }

  function normalize(value) {
    return String(value).replace(/\s/g, '').toLowerCase();
  }

  function resultGrade(result) {
    if (grades.includes(result.grade)) return result.grade;
    if (!answered(result)) return '';

    const answer = normalize(result.answer);
    const content = normalize(result.parts.join(' '));
    if (content.includes(answer)) return '基本一致';

    const grams = value => new Set(Array.from(
      { length: Math.max(value.length - 1, 0) },
      (_, index) => value.slice(index, index + 2)
    ));
    const answerGrams = grams(answer);
    const contentGrams = grams(content);
    const coverage = answerGrams.size
      ? [...answerGrams].filter(item => contentGrams.has(item)).length / answerGrams.size
      : 0;
    return coverage >= 0.8 ? '高度相似' : coverage >= 0.45 ? '基本相似' : '不相似';
  }

  function gradeBadge(result) {
    if (!answered(result)) return '<span class="kre-grade kre-grade-skip">——</span>';
    const grade = resultGrade(result);
    const index = grades.indexOf(grade);
    return '<span class="kre-grade ' + (index >= 0 ? 'kre-grade-' + index : 'kre-grade-skip') + '">' + grade + '</span>';
  }

  function comparisonSummary(task) {
    if (taskStatus(task) !== 'completed') return '—';
    return grades.map((grade, index) => {
      const count = task.results.filter(result => answered(result) && resultGrade(result) === grade).length;
      return '<div class="kre-result-line"><span class="kre-grade kre-grade-' + index + '">' + grade + '</span><b>' + count + '</b></div>';
    }).join('');
  }

  function manager() {
    const setRows = db.sets.map(set => `
      <tr>
        <td>${E(set.name)}</td>
        <td>${libraryTags(set.libraries)}</td>
        <td>${set.rows.length}</td>
        <td>${E(set.time)}</td>
        <td>
          <div class="kre-actions">
          <button class="kre-icon" data-edit="${E(set.id)}" title="编辑" aria-label="编辑">${icons.edit}</button>
          <button class="kre-icon" data-delete="${E(set.id)}" title="删除" aria-label="删除">${icons.remove}</button>
          <button class="kre-icon" data-evaluate="${E(set.id)}" title="测评" aria-label="测评">${icons.evaluate}</button>
          </div>
        </td>
      </tr>
    `).join('');

    const taskRows = db.tasks.map(task => `
      <tr>
        <td>${E(task.name)}</td>
        <td>${E(task.setName)}</td>
        <td><span class="kre-status kre-status-${taskStatus(task)}">${statusLabel(task)}</span>${task.failure ? '<small>' + E(task.failure) + '</small>' : ''}</td>
        <td>${comparisonSummary(task)}</td>
        <td>
          <div class="kre-actions">
            <button class="kre-icon" data-report="${E(task.id)}" title="查看报告" aria-label="查看报告">${icons.view}</button>
            <button class="kre-icon" data-download="${E(task.id)}" title="下载表格" aria-label="下载表格" ${taskStatus(task) === 'running' ? 'disabled' : ''}>${icons.download}</button>
          </div>
        </td>
      </tr>
    `).join('');

    const body = `
      <div class="kre-toolbar">
        <nav>
          <button data-do="sets" class="${activeTab === 'sets' ? 'active' : ''}">测评集管理（${db.sets.length}）</button>
          <button data-do="tasks" class="${activeTab === 'tasks' ? 'active' : ''}">测评任务（${db.tasks.length}）</button>
        </nav>
        <div>${activeTab === 'sets' ? '<button class="primary" data-do="new-set">＋ 新建测评集</button>' : '<button class="primary" data-do="new-task">＋ 新建测评任务</button>'}</div>
      </div>
      ${activeTab === 'sets' ? `
        <table>
          <thead><tr><th>测评集名称</th><th>关联知识库</th><th>用例数</th><th>更新时间</th><th>操作</th></tr></thead>
          <tbody>${setRows}</tbody>
        </table>
      ` : `
        <table>
          <thead><tr><th>任务名称</th><th>测评集</th><th>结果</th><th>比对结果</th><th>操作</th></tr></thead>
          <tbody>${taskRows}</tbody>
        </table>
      `}
      <p class="kre-muted">${(activeTab === 'sets' ? db.sets : db.tasks).length ? '同一测评集可创建多次任务；任务保存当次测评集、知识库、召回设置和结果快照。' : activeTab === 'tasks' ? '暂无测评任务，可点击右上角「新建测评任务」。' : '暂无记录，请先新建测评集或上传测评数据。'}</p>
    `;
    shell('测评管理', body, null, null);
    if (activeTab === 'tasks') window.mountTaskDeletion({root: dialog, store: db, save: persist, refresh: manager, status: taskStatus, icon: icons.remove});
  }

  function csvParse(text) {
    const rows = [];
    let row = [];
    let cell = '';
    let quoted = false;

    for (let index = 0; index < text.length; index++) {
      const char = text[index];
      if (char === '"') {
        if (quoted && text[index + 1] === '"') {
          cell += '"';
          index++;
        } else {
          quoted = !quoted;
        }
      } else if (char === ',' && !quoted) {
        row.push(cell);
        cell = '';
      } else if ((char === '\n' || char === '\r') && !quoted) {
        if (char === '\r' && text[index + 1] === '\n') index++;
        row.push(cell);
        rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += char;
      }
    }

    if (quoted) throw Error('CSV 引号未闭合');
    if (cell || row.length) {
      row.push(cell);
      rows.push(row);
    }
    return rows.filter(item => item.some(value => value.trim()));
  }

  function casesFromRows(input) {
    const rows = input.map(row => Array.from(row, value => String(value ?? '')))
      .filter(row => row.some(value => value.trim()));
    if (!rows.length) throw Error('文件为空');

    const header = rows.shift().map(value => value.trim());
    const questionIndex = header.indexOf('问题');
    const answerIndex = header.indexOf('正确答案');
    if (questionIndex < 0) throw Error('模板必须包含问题列');
    if (!rows.length || rows.length > 500) throw Error('请上传 1～500 条用例');

    return rows.map((row, index) => {
      if (!row[questionIndex]?.trim()) throw Error('第 ' + (index + 2) + ' 行缺少问题');
      return {
        id: uid(),
        question: row[questionIndex].trim(),
        answer: answerIndex >= 0 ? (row[answerIndex] || '').trim() : ''
      };
    });
  }

  async function readCasesFile(file) {
    if (!/\.(csv|xlsx)$/i.test(file.name) || file.size > 5 * 1024 * 1024) {
      throw Error('请选择不超过 5 MB 的 CSV 或 XLSX 文件');
    }
    if (/\.csv$/i.test(file.name)) {
      return casesFromRows(csvParse((await file.text()).replace(/^\uFEFF/, '')));
    }
    if (!window.XLSX) throw Error('表格组件加载失败，请刷新后重试');

    let book;
    try {
      book = XLSX.read(await file.arrayBuffer(), { type: 'array', sheetRows: 502 });
    } catch {
      throw Error('无法读取 XLSX，请上传有效且未加密的 Excel 文件');
    }
    const sheet = book.Sheets[book.SheetNames[0]];
    if (!sheet) throw Error('文件中没有工作表');
    return casesFromRows(XLSX.utils.sheet_to_json(sheet, {
      header: 1,
      defval: '',
      raw: false,
      blankrows: false
    }));
  }

  function joined(values) {
    return (values || []).filter(Boolean).join('、');
  }

  function taskWorkbook(task) {
    const book = XLSX.utils.book_new();
    const results = task.results || [];

    function sheet(name, rows, widths) {
      const worksheet = XLSX.utils.aoa_to_sheet(rows);
      worksheet['!cols'] = widths.map(width => ({ wch: width }));
      XLSX.utils.book_append_sheet(book, worksheet, name);
    }

    sheet('任务信息', [
      ['项目', '内容'],
      ['任务名称', task.name],
      ['结果', statusLabel(task)],
      ['创建时间', task.time],
      ['测评方式', modeLabel(task)],
      ['测评集', task.setName],
      ['关联知识库', joined(task.snapshot?.libraries?.map(library => library.name))],
      ['召回模式', retrievalModeLabel(task.snapshot?.settings?.krtMode)],
      ['召回分片数量', task.snapshot?.settings?.krtTopK || ''],
      ['最低得分', task.snapshot?.settings?.krtScore || ''],
      ['重排模型', task.snapshot?.settings?.krtModel || '不使用'],
      ['失败原因', task.failure || ''],
      ['说明', '原型模拟结果，未调用真实 LLM']
    ], [22, 90]);

    const statistics = [
      ['用例总数', results.length],
      ...grades.map(grade => [grade, results.filter(result => answered(result) && resultGrade(result) === grade).length])
    ];
    sheet('结果统计', [['统计项', '数量'], ...(taskStatus(task) === 'completed' ? statistics : [])], [24, 18]);

    const detailRows = results.map(result => [
      result.question,
      result.answer || '',
      result.recallAnswer || result.parts.join('\n'),
      joined(result.referenceFiles),
      answered(result) ? resultGrade(result) : '——'
    ]);
    sheet('逐条结果', [
      ['问题', '正确答案', '召回分片', '引用文档', '比对结果'],
      ...detailRows
    ], [40, 36, 50, 28, 16]);
    return book;
  }

  function downloadTask(id) {
    const task = db.tasks.find(item => item.id === id);
    if (!task || taskStatus(task) === 'running') return;
    if (!window.XLSX) return error('表格组件加载失败，请刷新后重试');
    const safeName = task.name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || '测评任务';
    XLSX.writeFile(taskWorkbook(task), safeName + '.xlsx');
  }

  function recallSettingsPanel(prefix, settings) {
    const value = normalizeSettings(settings);
    return `
      <div class="kre-settings">
        <label>召回模式
          <select id="${prefix}Mode">
            <option value="SEMANTIC" ${value.krtMode === 'SEMANTIC' ? 'selected' : ''}>语义检索</option>
            <option value="FULL_TEXT" ${value.krtMode === 'FULL_TEXT' ? 'selected' : ''}>全文检索</option>
            <option value="MIX" ${value.krtMode === 'MIX' ? 'selected' : ''}>混合检索</option>
            <option value="INTERSECTION" ${value.krtMode === 'INTERSECTION' ? 'selected' : ''}>交集检索</option>
          </select>
        </label>
        <label>召回分片数量<input id="${prefix}TopK" type="number" min="1" max="100" value="${E(value.krtTopK)}"></label>
        <label>最低得分<input id="${prefix}Score" type="number" min="0" step="0.01" value="${E(value.krtScore)}"></label>
        <label>重排模型
          <select id="${prefix}Rerank">
            <option value="">不使用重排</option>
            <option value="bge-reranker-v2-m3" ${value.krtModel === 'bge-reranker-v2-m3' ? 'selected' : ''}>BGE 重排</option>
          </select>
        </label>
      </div>
    `;
  }

  function readSettings(prefix) {
    return normalizeSettings({
      krtMode: dialog.querySelector(`#${prefix}Mode`).value,
      krtTopK: dialog.querySelector(`#${prefix}TopK`).value,
      krtScore: dialog.querySelector(`#${prefix}Score`).value,
      krtModel: dialog.querySelector(`#${prefix}Rerank`).value
    });
  }

  function validateSettings(settings) {
    const top = Number(settings.krtTopK);
    const score = Number(settings.krtScore);
    const fullText = settings.krtMode === 'FULL_TEXT' && !settings.krtModel;
    if (!Number.isSafeInteger(top) || top < 1 || top > 100) return '召回分片数量需为 1～100 的整数';
    if (settings.krtScore === '' || !Number.isFinite(score) || score < 0 || (!fullText && score > 1)) {
      return '最低得分需非负；相似度不能超过 1';
    }
    return '';
  }

  function uploadSection() {
    return `
      <div class="kre-toolbar">
        <h3>测评数据</h3>
        <button data-do="template">↓ 下载模板</button>
      </div>
      <label class="kre-upload">
        <span class="kre-upload-icon">⇧</span>
        <strong>上传测评数据</strong>
        <span>XLSX / UTF-8 CSV · 最多 500 条 · 不超过 5 MB</span>
        <input id="kreFile" type="file" accept=".xlsx,.csv,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet">
      </label>
      <p class="kre-muted">模板字段：问题、正确答案（选填）。XLSX 读取第一个工作表，首行为列名。</p>
      <div id="krePreview"></div>
    `;
  }

  function kbPickerPanel(selectedCount) {
    return `
      <section class="kre-kb-panel">
        <div class="kre-toolbar">
          <h3>知识库选择</h3>
          <span data-role="set-count">已选 ${selectedCount} 个</span>
        </div>
        <div class="kre-scope-tabs">
          <button type="button" data-picker="set" data-kb-tab="document">文档知识库</button>
          <button type="button" data-picker="set" data-kb-tab="data">数据知识库</button>
        </div>
        <div class="kre-kb-controls">
          <input data-kb-search="set" placeholder="搜索知识库名称" aria-label="搜索知识库名称">
          <button data-picker="set" data-do="kb-all">全选当前列表</button>
        </div>
        <div data-kb-list="set" class="kre-kb-list"></div>
      </section>
    `;
  }

  function visibleKnowledge() {
    const query = (dialog.querySelector('[data-kb-search="set"]')?.value || '').trim();
    const tab = dialog._setKbTab;
    const libraries = dialog._setAvailable;
    return libraries.filter(library =>
      isDataLibrary(library) === (tab === 'data') && library.name.includes(query)
    );
  }

  function drawKnowledge() {
    const list = visibleKnowledge();
    const selected = dialog._setKbSelected;
    const count = dialog.querySelector('[data-role="set-count"]');
    if (count) count.textContent = '已选 ' + selected.size + ' 个';
    dialog.querySelectorAll('[data-picker="set"][data-kb-tab]').forEach(button => {
      button.classList.toggle('active', button.dataset.kbTab === dialog._setKbTab);
    });

    dialog.querySelector('[data-kb-list="set"]').innerHTML = list.map(library => `
      <label class="kre-library ${selected.has(library.id) ? 'selected' : ''}">
        <input type="checkbox" data-picker="set" data-kb-choice="${E(library.id)}" ${selected.has(library.id) ? 'checked' : ''}>
        <span><b>${E(library.name)}</b><small>${E(libraryMeta(library))}</small></span>
      </label>
    `).join('') || '<p class="kre-empty">暂无匹配的知识库</p>';

    const allButton = dialog.querySelector('[data-picker="set"][data-do="kb-all"]');
    const allSelected = list.length && list.every(library => selected.has(library.id));
    allButton.disabled = !list.length;
    allButton.textContent = allSelected ? '取消全选' : '全选当前列表';
  }

  function drawTaskKbSummary(libraries) {
    const root = dialog.querySelector('#kreTaskKbSummary');
    if (!root) return;
    root.innerHTML = libraryTags(libraries, '该测评集未绑定知识库');
  }

  function drawTaskSettingsSummary(settings) {
    const root = dialog.querySelector('#kreTaskSettingsSummary');
    if (!root) return;
    const value = normalizeSettings(settings);
    root.innerHTML = `
      <div class="kre-settings-summary">
        <span>召回模式</span><b>${E(retrievalModeLabel(value.krtMode))}</b>
        <span>召回分片数量</span><b>${E(value.krtTopK)}</b>
        <span>最低得分</span><b>${E(value.krtScore)}</b>
        <span>重排模型</span><b>${E(value.krtModel || '不使用')}</b>
      </div>
    `;
  }

  function previewSetData() {
    const root = dialog.querySelector('#krePreview');
    if (!root) return;
    root.innerHTML = `
      <p>已加载 ${draft.length} 条用例 · 正确答案已填写 ${draft.filter(row => row.answer.trim()).length} 条</p>
      <table>
        <thead><tr><th>问题</th><th>正确答案（选填）</th><th>操作</th></tr></thead>
        <tbody>
          ${draft.map((row, index) => `
            <tr>
              <td><textarea data-case="${index}" data-field="question">${E(row.question)}</textarea></td>
              <td><textarea data-case="${index}" data-field="answer" placeholder="可留空">${E(row.answer)}</textarea></td>
              <td><button data-remove="${index}">移除</button></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `;
  }

  function setEditor(id) {
    editing = db.sets.find(set => set.id === id) || null;
    draft = structuredClone(editing?.rows || []);
    const snapshot = window.KnoraRetrievalEvaluationContext.snapshot();
    dialog._setAvailable = window.KnoraRetrievalEvaluationContext.list();
    dialog._setKbTab = 'document';
    dialog._setKbSelected = new Set((editing?.libraries || snapshot.libraries).map(library => library.id));
    const setSettings = editing?.settings || snapshot.settings;

    shell(editing ? '编辑测评集' : '新建测评集', `
      <label>测评集名称 <input id="kreSetName" maxlength="80" value="${E(editing?.name || '')}" placeholder="例如：售后知识检索测评集"></label>
      ${uploadSection()}
      <button data-do="add-case">＋ 添加用例</button>
      ${kbPickerPanel(dialog._setKbSelected.size)}
      <section class="kre-kb-panel">
        <div class="kre-toolbar"><h3>召回设置</h3></div>
        ${recallSettingsPanel('set', setSettings)}
      </section>
      <p role="alert"></p>
    `, '<button data-do="manager">取消</button><button class="primary" data-do="save-set">保存测评集</button>');
    drawKnowledge();
    previewSetData();
  }

  function taskForm(preselectSetId = '') {
    const selectedSet = db.sets.find(set => set.id === preselectSetId) || null;
    draft = structuredClone(selectedSet?.rows || []);

    shell('测评配置', `
      <h3>任务信息</h3>
      <label>任务名称 <input id="kreTaskName" maxlength="80" value="检索测评_${new Date().toLocaleString('zh-CN')}"></label>
      <label>选择测评集
        <select id="kreSet">
          <option value="">请选择测评集</option>
          ${db.sets.map(set => '<option value="' + E(set.id) + '"' + (set.id === selectedSet?.id ? ' selected' : '') + '>' + E(set.name) + '（' + set.rows.length + ' 条）</option>').join('')}
        </select>
      </label>
      <h3>运行设置</h3>
      <section class="kre-kb-panel">
        <div class="kre-toolbar"><h3>测评集关联知识库</h3><span id="kreTaskKbCount"></span></div>
        <p class="kre-muted">知识库由所选测评集决定，任务不能扩展到测评集范围外。</p>
        <div id="kreTaskKbSummary"></div>
      </section>
      <section class="kre-kb-panel">
        <div class="kre-toolbar"><h3>测评集召回设置</h3><span>任务继承</span></div>
        <div id="kreTaskSettingsSummary"></div>
      </section>
      <div>
        <label>LLM 测评模型
          <select id="kreJudgeModel">
            <option value="mock-judge">平台默认测评模型（模拟）</option>
          </select>
        </label>
        <p class="kre-muted">对照问题、正确答案、召回分片和引用文档判断比对结果。正确答案为空的用例保留召回结果，比对结果为 ——。</p>
      </div>
      <p class="kre-muted">每次任务都会生成独立结果快照，不会覆盖同一测评集的历史报告。当前召回为模拟数据。</p>
      <p role="alert"></p>
    `, '<button data-do="manager">取消</button><button class="primary" data-do="run">开始运行</button>');

    syncTaskRunSummary();
  }

  function syncTaskRunSummary(selectedSet = db.sets.find(set => set.id === dialog.querySelector('#kreSet')?.value) || null) {
    draft = structuredClone(selectedSet?.rows || []);
    const libraries = selectedSet?.libraries || [];
    drawTaskSettingsSummary(selectedSet?.settings);
    dialog.querySelector('#kreTaskKbCount').textContent = libraries.length + ' 个';
    drawTaskKbSummary(libraries);
  }

  const corpus = [
    { key: '投诉', text: '登记投诉，核实问题，分派责任人，反馈处理结果并回访。', file: '客户投诉处理制度.docx' },
    { key: '设备', text: '停止设备运行，通知维修人员，维修后验收。', file: '设备故障维修管理办法.docx' },
    { key: '采购', text: '采购订单需经部门负责人审核后提交财务复核。', file: '采购审批管理规范.docx' }
  ];

  function evaluate(rows, snapshot) {
    const libraries = snapshot.libraries.filter(library => !isDataLibrary(library));
    const score = Number(snapshot.settings.krtScore);
    const fullText = snapshot.settings.krtMode === 'FULL_TEXT' && !snapshot.settings.krtModel;

    return rows.map(row => {
      const hit = corpus.find(item => row.question.includes(item.key));
      const hasHit = libraries.length && Number(snapshot.settings.krtTopK) > 0 && score <= (fullText ? 7.8 : 0.9) && hit;
      const parts = hasHit ? [hit.text] : [];
      const source = hasHit ? libraries[0].name + ' · ' + hit.file + ' · 模拟分片' : '未召回';
      const reason = !answered(row)
        ? '正确答案为空，本次只输出召回结果，不做答案比对。'
        : !parts.length
          ? '未召回可支持正确答案的内容。'
          : '模拟判断：召回内容可作为正确答案的来源，待接入 LLM 后输出语义判断依据。';

      return {
        ...row,
        answer: row.answer,
        parts,
        recallAnswer: parts.join('\n'),
        referenceFiles: hasHit ? [hit.file] : [],
        reason,
        source,
        note: !libraries.length
          ? '未选择文档知识库，未接入数据知识库模拟召回'
          : parts.length
            ? '模拟召回'
            : '无匹配的模拟分片或低于阈值'
      };
    });
  }

  function run() {
    const name = dialog.querySelector('#kreTaskName').value.trim();
    const setId = dialog.querySelector('#kreSet').value;
    if (!name) return error('请填写任务名称');
    if (!setId) return error('请选择测评集');
    if (!draft.length) return error('所选测评集没有用例');
    if (draft.some(row => !row.question.trim())) return error('测评数据中的问题不能为空');

    const set = db.sets.find(item => item.id === setId);
    if (!set) return error('测评集已不存在，请重新选择');
    const libraries = set.libraries;
    if (!libraries.length) return error('所选测评集未绑定知识库');

    const settings = normalizeSettings(set.settings);
    const settingsError = validateSettings(settings);
    if (settingsError) return error(settingsError);

    const snapshot = {
      libraries: libraries.map(library => ({ id: library.id, name: library.name, type: library.type })),
      settings
    };

    const oldDatabase = structuredClone(db);
    const rows = structuredClone(draft);
    const task = {
      id: uid(),
      name,
      mode: 'set',
      setName: set.name,
      setId: set.id,
      snapshot,
      judgeModel: dialog.querySelector('#kreJudgeModel').value,
      results: [],
      status: 'running',
      caseCount: rows.length,
      time: new Date().toLocaleString('zh-CN')
    };
    db.tasks.unshift(task);
    if (!persist()) {
      db = oldDatabase;
      return;
    }

    activeTab = 'tasks';
    manager();
    setTimeout(() => {
      try {
        task.results = evaluate(rows, snapshot);
        task.status = 'completed';
      } catch (failure) {
        task.status = 'failed';
        task.failure = failure.message || '测评运行失败';
      }
      persist();
      if (dialog.open && dialog.querySelector('[data-do="new-task"]')) manager();
    }, 900);
  }

  function statCard(label, value, suffix = '', extraClass = '') {
    return '<div class="' + extraClass + '">' + label + '<strong>' + value + '</strong>' + suffix + '</div>';
  }

  function report(id) {
    const task = db.tasks.find(item => item.id === id);
    if (!task) return;
    if (taskStatus(task) !== 'completed') {
      shell(task.name, '<p>' + statusLabel(task) + '</p><p>' + E(task.failure || '任务正在运行，请稍后返回列表查看结果。') + '</p>', null, 'tasks');
      return;
    }

    const results = task.results;
    const answeredCount = results.filter(answered).length;
    const statistics = statCard('用例总数', results.length)
      + grades.map((grade, index) => {
          const count = results.filter(result => answered(result) && resultGrade(result) === grade).length;
          const percent = answeredCount ? Math.round(count / answeredCount * 100) : 0;
          return statCard(grade, count, '<small>占已填写 ' + percent + '%</small>', 'kre-stat-grade kre-stat-' + index);
        }).join('');

    const tableRows = results.map(result => `
      <tr>
        <td>${E(result.question)}</td>
        <td>${result.answer ? E(result.answer) : '<span class="kre-grade kre-grade-skip">未填写</span>'}</td>
        <td>${E(result.recallAnswer || result.parts.join('\n') || '未召回')}</td>
        <td>${result.referenceFiles.length ? E(joined(result.referenceFiles)) : '—'}</td>
        <td>${gradeBadge(result)}<small>${E(result.reason)}</small></td>
      </tr>
    `).join('');

    const body = `
      <p class="kre-muted">${E(task.time)} · ${modeLabel(task)} · 模拟结果</p>
      <div class="kre-stats kre-stats-five">${statistics}</div>
      <p>测评集：${E(task.setName)}</p>
      <details>
        <summary>查看运行配置</summary>
        <p>关联知识库：${E(joined(task.snapshot.libraries.map(library => library.name)))}</p>
        <p>召回模式：${E(retrievalModeLabel(task.snapshot.settings.krtMode))}；召回分片数量：${E(task.snapshot.settings.krtTopK)}；最低得分：${E(task.snapshot.settings.krtScore)}；重排：${E(task.snapshot.settings.krtModel || '不使用')}</p>
      </details>
      <p class="kre-muted">四类比对结果只统计正确答案非空的用例；空答案保留召回分片，比对结果显示 ——。</p>
      <table>
        <thead>
          <tr>
            <th>问题</th>
            <th>正确答案</th>
            <th>召回分片</th>
            <th>引用文档</th>
            <th>比对结果与原因</th>
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    `;
    shell(task.name, body, null, 'tasks');
  }

  dialog.addEventListener('input', event => {
    if (event.target.dataset.case !== undefined) {
      draft[Number(event.target.dataset.case)][event.target.dataset.field] = event.target.value;
      return;
    }
    if (event.target.dataset.kbSearch) drawKnowledge();
  });

  dialog.addEventListener('change', async event => {
    if (event.target.dataset.kbChoice) {
      const selected = dialog._setKbSelected;
      if (event.target.checked) selected.add(event.target.dataset.kbChoice);
      else selected.delete(event.target.dataset.kbChoice);
      drawKnowledge();
      return;
    }

    if (event.target.id === 'kreSet') {
      syncTaskRunSummary();
      error('');
      return;
    }

    if (event.target.id === 'kreFile') {
      const file = event.target.files[0];
      if (!file) return;
      try {
        draft = await readCasesFile(file);
        previewSetData();
        error('');
      } catch (failure) {
        error(failure.message);
      }
      event.target.value = '';
    }
  });

  dialog.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const action = button.dataset.do;

    if (button.dataset.kbTab) {
      dialog._setKbTab = button.dataset.kbTab;
      drawKnowledge();
    }

    if (action === 'kb-all') {
      const selected = dialog._setKbSelected;
      const list = visibleKnowledge();
      const allSelected = list.every(library => selected.has(library.id));
      list.forEach(library => allSelected ? selected.delete(library.id) : selected.add(library.id));
      drawKnowledge();
    }

    if (action === 'add-case') {
      if (draft.length >= 500) return error('最多支持 500 条用例');
      draft.push({ id: uid(), question: '', answer: '' });
      previewSetData();
    }

    if (button.dataset.download) downloadTask(button.dataset.download);
    if (button.dataset.evaluate) taskForm(button.dataset.evaluate);
    if (action === 'close') dialog.close();
    if (action === 'manager') manager();
    if (action === 'sets' || action === 'tasks') {
      activeTab = action;
      manager();
    }
    if (action === 'new-set') setEditor();
    if (action === 'new-task') taskForm();
    if (action === 'run') run();

    if (action === 'template') {
      const csv = '\uFEFF问题,正确答案\r\n';
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = '知识库检索测评模板.csv';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    if (action === 'save-set') {
      const name = dialog.querySelector('#kreSetName').value.trim();
      const libraries = dialog._setAvailable.filter(library => dialog._setKbSelected.has(library.id));
      const settings = readSettings('set');
      const settingsError = validateSettings(settings);
      if (!name) return error('请填写测评集名称');
      if (!libraries.length) return error('请至少选择一个知识库');
      if (!draft.length) return error('请至少添加一条用例');
      if (draft.some(row => !row.question.trim())) return error('每条用例的问题不能为空');
      if (settingsError) return error(settingsError);

      const oldDatabase = structuredClone(db);
      const set = {
        id: editing?.id || uid(),
        name,
        libraries: libraries.map(library => ({ id: library.id, name: library.name, type: library.type })),
        rows: structuredClone(draft),
        settings,
        time: new Date().toLocaleString('zh-CN')
      };
      db.sets = db.sets.filter(item => item.id !== set.id);
      db.sets.unshift(set);
      if (persist()) manager();
      else db = oldDatabase;
    }

    if (button.dataset.edit) setEditor(button.dataset.edit);
    if (button.dataset.report) report(button.dataset.report);
    if (button.dataset.delete && confirm('删除此测评集？已有测评报告将保留。')) {
      const oldDatabase = structuredClone(db);
      db.sets = db.sets.filter(item => item.id !== button.dataset.delete);
      if (persist()) manager();
      else db = oldDatabase;
    }
    if (button.dataset.remove !== undefined) {
      draft.splice(Number(button.dataset.remove), 1);
      previewSetData();
    }
  });
})();
