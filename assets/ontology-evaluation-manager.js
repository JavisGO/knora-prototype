(function () {
  'use strict';

  const elementTypes = { entity: '实体', relation: '关系', event: '事件' };
  const scopeTypes = ['entity', 'relation', 'event'];
  const defaultElements = [
    { name: '客户主体', type: 'entity' },
    { name: '服务工单', type: 'entity' },
    { name: '工单关联客户', type: 'relation' },
    { name: '工单升级事实', type: 'event' }
  ];
  // 早期种子数据中的事件「工单状态变更」不在本体目录中，读取时归一为目录中的事件。
  const legacyElementNames = new Map([['工单状态变更', '工单升级事实']]);
  const icons = {
    view: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6Z M13 6l5 5"/></svg>',
    remove: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>',
    download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></svg>',
    evaluate: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M10 8.5 16 12l-6 3.5Z"/></svg>',
    back: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    upload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3m-5 5 5-5 5 5M4 15v6h16v-6"/></svg>'
  };
  const uid = () => (window.crypto?.randomUUID ? crypto.randomUUID() : 'oe-' + Math.random().toString(16).slice(2));
  const project = () => new URLSearchParams(location.search).get('project') || 'personal';
  const pad = value => String(value).padStart(2, '0');
  const now = () => {
    const date = new Date();
    const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(pad).join('-');
    const time = [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':');
    return `${day} ${time}`;
  };
  const stamp = () => {
    const date = new Date();
    const day = [date.getMonth() + 1, date.getDate()].map(pad).join('');
    const time = [date.getHours(), date.getMinutes()].map(pad).join('');
    return `${day}_${time}`;
  };
  const E = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  function elementCatalog() {
    const types = scopeTypes;
    const modelItems = types.flatMap(type => (window.KnoraOntologyModelCatalog?.(type) || []).map(row => ({
      name: row[0],
      api: row[1],
      type
    })));
    if (modelItems.length) return modelItems;
    const nodes = Array.from(document.querySelectorAll('.semantic-graph-page [data-graph-name]'));
    const items = nodes.map(node => ({
      name: node.dataset.graphName,
      api: node.dataset.graphApi || '',
      type: node.dataset.graphType || 'entity'
    }));
    return items.length ? items : defaultElements;
  }

  function elementKey(element) {
    const item = typeof element === 'string' ? { name: element, type: 'entity' } : element;
    return `${item.type || 'entity'}::${item.api || item.name || ''}`;
  }

  function elementsFromKeys(keys) {
    return [...(keys || new Set())].map(key => {
      const [type, identity] = key.split('::');
      return panel._catalog.find(item => elementKey(item) === key) || { name: identity, type: type || 'entity' };
    }).filter(item => item.name);
  }

  function emptyDatabase() {
    return { sets: [], tasks: [] };
  }

  function normalizeRow(row) {
    return {
      id: row.id || uid(),
      question: String(row.question ?? row.sample ?? '').trim(),
    };
  }

  // 测评集只保存本体目录中的对象：已存数据缺少标识或使用旧名称时，按目录名称补全和归一。
  function normalizeElement(element) {
    const item = typeof element === 'string' ? { name: element, type: 'entity' } : element;
    if (!item?.name) return null;
    const name = legacyElementNames.get(item.name) || String(item.name);
    const matched = elementCatalog().find(entry => entry.name === name);
    return matched
      ? { name: matched.name, api: matched.api, type: matched.type }
      : { name, api: String(item.api || ''), type: String(item.type || 'entity') };
  }

  function normalizeSet(set) {
    const elements = (set.elements || []).map(normalizeElement).filter(Boolean);
    const seen = new Set();
    const normalized = {
      ...set,
      // 旧名称归一后可能与已选的同一对象重复，按对象标识去重。
      elements: elements.filter(item => {
        const key = elementKey(item);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      }),
      rows: (set.rows || []).map(normalizeRow)
    };
    delete normalized.settings;
    return normalized;
  }

  function normalizeResult(result) {
    const legacyAnswer = String(result.answer ?? result.actual ?? '');
    return {
      id: result.id || uid(),
      question: String(result.question ?? result.sample ?? ''),
      // 旧版原型用固定文案表示未作答，统一按空答案处理；是否已生成答案以答案是否有内容为准。
      answer: legacyAnswer.includes('未匹配到可回答的示例数据') ? '' : legacyAnswer
    };
  }

  function normalizeTime(value) {
    const text = String(value || '').trim();
    const match = text.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})\s+(\d{1,2}):(\d{2}):(\d{2})$/);
    if (!match) return text;
    const [, year, month, day, hour, minute, second] = match;
    return `${year}-${pad(month)}-${pad(day)} ${pad(hour)}:${minute}:${second}`;
  }

  function read() {
    const key = 'knora:ontology-evaluation:' + project();
    try {
      const value = JSON.parse(localStorage.getItem(key));
      if (!value) return seed();
      value.sets = (value.sets || []).map(set => normalizeSet({ ...set, time: normalizeTime(set.time) }));
      value.tasks = (value.tasks || []).map(task => ({
        ...task,
        time: normalizeTime(task.time),
        results: (task.results || []).map(normalizeResult)
      }));
      return value;
    } catch {
      return seed();
    }
  }

  // 原型用关键词模拟智能体作答：每条规则声明问题特征、作答所依赖的本体对象和答案。
  // 问题依赖的对象未选入测评范围时无法作答；未命中规则的问题，按问题中提到的本体对象判断。
  const referenceRules = [
    { keywords: ['华东制造集团', '客户等级'], elements: ['客户主体'], answer: '客户主体：华东制造集团；客户等级：重点客户；负责人：陈宇。' },
    { keywords: ['WO-20261102', '哪个客户'], elements: ['服务工单', '工单关联客户', '客户主体'], answer: '服务工单 WO-20261102：客户主体 C001；状态：处理中；优先级：高。' },
    { keywords: ['报修客户'], elements: ['工单关联客户'], answer: '工单关联客户：WO-20261102 -> C001；关联类型：报修客户。' },
    { keywords: ['状态变更'], elements: ['工单升级事实'], answer: '工单升级事实：WO-20261102；升级原因：处理超时；变更前：待受理；变更后：处理中。' }
  ];
  // 种子问题中的「供应商」不在本体目录中，固定模拟为无法作答。
  const unansweredKeywords = ['供应商'];

  function mockAnswer(question, elements = []) {
    const text = String(question || '');
    const inScope = name => elements.some(item => item.name === name);
    if (unansweredKeywords.some(keyword => text.includes(keyword))) return '';
    const rule = referenceRules.find(item => item.keywords.every(keyword => text.includes(keyword)));
    if (rule) return rule.elements.every(inScope) ? rule.answer : '';
    const mentioned = elementCatalog().filter(item => text.includes(item.name));
    return mentioned.every(item => inScope(item.name)) ? `基于已选本体对象生成：${text.replace(/[?？。]+$/u, '')}。` : '';
  }

  function buildResult(row, elements) {
    return { ...row, answer: mockAnswer(row.question, elements) };
  }

  function seed() {
    const set = {
      id: uid(),
      name: '客户服务本体示例测评集',
      elements: defaultElements.map(normalizeElement),
      time: '2026-12-10 10:20:00',
      rows: [
        {
          id: uid(),
          question: '客户主体华东制造集团的客户等级和负责人是什么？'
        },
        {
          id: uid(),
          question: '服务工单 WO-20261102 属于哪个客户，当前状态和优先级是什么？'
        },
        {
          id: uid(),
          question: '工单 WO-20261102 的报修客户编号和关联类型是什么？'
        },
        {
          id: uid(),
          question: '工单 WO-20261102 的状态变更前后分别是什么？'
        },
        {
          id: uid(),
          question: '供应商的结算账期是多久？'
        }
      ]
    };
    const results = set.rows.map(row => buildResult(row, set.elements));
    const task = {
      id: uid(),
      name: '客户服务示例数据测评_1210',
      setId: set.id,
      setName: set.name,
      status: 'completed',
      time: '2026-12-10 10:26:00',
      results
    };
    return { sets: [set], tasks: [task] };
  }

  let db = read();
  let draft = [];
  let editing = null;
  let activeTab = 'sets';
  let pendingDelete = null;
  let previousFocus = null;

  function persist() {
    try {
      localStorage.setItem('knora:ontology-evaluation:' + project(), JSON.stringify(db));
      return true;
    } catch {
      toast('保存失败，浏览器存储空间不足。');
      return false;
    }
  }

  function taskStatus(task) {
    return task.status || 'completed';
  }

  function statusLabel(task) {
    return ({ completed: '已完成', running: '测评中', failed: '失败' })[taskStatus(task)] || '失败';
  }

  function elementTags(elements, emptyText = '未选择本体对象', limit = 4) {
    if (!elements?.length) return `<span class="oe-tag">${E(emptyText)}</span>`;
    const tags = elements.slice(0, limit).map(item => `
      <span class="oe-tag" title="${E(elementLabel(item))}"><i>${E(elementTypes[item.type] || '实体')}</i><span class="oe-tag-name">${E(item.name)}</span></span>
    `);
    if (elements.length > limit) tags.push(`<span class="oe-tag muted">+${elements.length - limit}</span>`);
    return `<div class="oe-tags">${tags.join('')}</div>`;
  }

  function joined(values) {
    return (values || []).map(item => item.name || item).filter(Boolean).join('、');
  }

  function shell(title, body, footer = '', back = 'manager') {
    const backIcon = back
      ? '<button type="button" class="oe-button oe-back" data-do="' + back + '" aria-label="返回" title="返回">' + icons.back + '</button>'
      : '<button type="button" class="oe-close" data-do="close" aria-label="关闭测评集管理" title="关闭">' + icons.close + '</button>';
    panel.innerHTML = `
      <header>
        <div class="oe-title-group">
          ${backIcon}
          <div><h2>${E(title)}</h2><small>本体示例数据 · 模拟评测</small></div>
        </div>
      </header>
      <main>${body}</main>
      ${footer ? '<footer>' + footer + '</footer>' : ''}
    `;
  }

  function error(message) {
    const item = panel.querySelector('[role="alert"]');
    if (item) item.textContent = message || '';
    else if (message) toast(message);
  }

  function toast(message) {
    const item = document.createElement('div');
    item.className = 'oe-toast';
    item.setAttribute('role', 'status');
    item.textContent = message;
    panel.appendChild(item);
    setTimeout(() => item.remove(), 3200);
  }

  function manager() {
    const setRows = db.sets.map(set => `
      <tr>
        <td>
          ${E(set.name)}
          ${set.id === pendingDelete ? '<small class="oe-cell-help">删除后历史测评任务和报告仍保留</small>' : ''}
        </td>
        <td>${elementTags(set.elements)}</td>
        <td>${set.rows.length}</td>
        <td>${E(set.time)}</td>
        <td>
          ${set.id === pendingDelete ? `
            <div class="oe-confirm">
              <span>确认删除？</span>
              <button type="button" class="oe-button oe-button-sm" data-do="cancel-delete">取消</button>
              <button type="button" class="oe-button oe-button-sm danger" data-do="confirm-delete" data-id="${E(set.id)}">删除</button>
            </div>
          ` : `
            <div class="oe-actions">
              <button type="button" class="oe-icon" data-edit="${E(set.id)}" title="编辑" aria-label="编辑">${icons.edit}</button>
              <button type="button" class="oe-icon" data-delete="${E(set.id)}" title="删除" aria-label="删除">${icons.remove}</button>
              <button type="button" class="oe-icon" data-evaluate="${E(set.id)}" title="测评" aria-label="测评">${icons.evaluate}</button>
            </div>
          `}
        </td>
      </tr>
    `).join('') || '<tr><td colspan="5"><div class="oe-table-empty">暂无测评集，点击右上角「新建测评集」开始创建</div></td></tr>';
    const taskRows = db.tasks.map(task => `
      <tr>
        <td>${E(task.name)}</td>
        <td>${E(task.setName)}</td>
        <td>
          <span class="oe-status ${taskStatus(task)}">${statusLabel(task)}</span>
          ${task.failure ? `<small class="oe-cell-note">${E(task.failure)}</small>` : ''}
        </td>
        <td>
          <div class="oe-actions">
            <button type="button" class="oe-icon" data-report="${E(task.id)}" title="查看报告" aria-label="查看报告" ${taskStatus(task) !== 'completed' ? 'disabled' : ''}>${icons.view}</button>
            <button type="button" class="oe-icon" data-download="${E(task.id)}" title="下载" aria-label="下载" ${taskStatus(task) !== 'completed' ? 'disabled' : ''}>${icons.download}</button>
          </div>
        </td>
      </tr>
    `).join('') || '<tr><td colspan="4"><div class="oe-table-empty">暂无测评任务，点击右上角「新建测评任务」或对测评集发起测评</div></td></tr>';
    const body = `
      <div class="oe-toolbar">
        <nav>
          <button type="button" data-do="sets" class="${activeTab === 'sets' ? 'active' : ''}">测评集管理<b>${db.sets.length}</b></button>
          <button type="button" data-do="tasks" class="${activeTab === 'tasks' ? 'active' : ''}">测评任务<b>${db.tasks.length}</b></button>
        </nav>
        <button type="button" class="oe-button primary" data-do="${activeTab === 'sets' ? 'new-set' : 'new-task'}">${icons.plus}${activeTab === 'sets' ? '新建测评集' : '新建测评任务'}</button>
      </div>
      ${activeTab === 'sets' ? `
        <table>
          <thead><tr><th style="width:22%">测评集名称</th><th style="width:30%">本体范围</th><th style="width:10%">示例数据</th><th style="width:18%">更新时间</th><th style="width:20%">操作</th></tr></thead>
          <tbody>${setRows}</tbody>
        </table>
        <p class="oe-hint">测评集用于维护本体对象范围和测评问题；同一测评集可创建多次测评任务。</p>
      ` : `
        <table>
          <thead><tr><th style="width:28%">任务名称</th><th style="width:30%">测评集</th><th style="width:16%">结果</th><th style="width:20%">操作</th></tr></thead>
          <tbody>${taskRows}</tbody>
        </table>
        <p class="oe-hint">每次任务保存独立结果快照，统计与逐条结果可在报告中查看；下载表格包含任务配置、结果统计和逐条结果。</p>
      `}
    `;
    shell('测评集管理', body, '', null);
    if (activeTab === 'tasks') window.mountTaskDeletion({root: panel, store: db, save: persist, refresh: manager, status: taskStatus, icon: icons.remove});
  }

  function elementLabel(item) {
    return item.api ? `${item.name}（${item.api}）` : item.name;
  }

  function scopeVisible() {
    const state = panel._scope;
    if (!state) return [];
    const query = state.query.trim().toLowerCase();
    return panel._catalog.filter(item => item.type === state.type && item.name.toLowerCase().includes(query));
  }

  function renderScopeList() {
    const root = panel.querySelector('#oeScopeList');
    if (!root) return;
    const visible = scopeVisible();
    root.innerHTML = visible.map(item => {
      const key = elementKey(item);
      const checked = panel._elementKeys.has(key);
      return `
        <label class="oe-scope-item ${checked ? 'selected' : ''}">
          <input type="checkbox" data-scope-element="${E(key)}" ${checked ? 'checked' : ''}>
          <span class="oe-scope-text">
            <b>${E(item.name)}</b>
            ${item.api && item.api !== item.name ? `<small>${E(item.api)}</small>` : ''}
          </span>
        </label>
      `;
    }).join('') || `<p class="oe-scope-empty">${panel._scope.query ? `没有匹配“${E(panel._scope.query)}”的本体对象` : '当前分类下暂无本体对象'}</p>`;
    syncScopeSelection();
  }

  function syncScopeSelection() {
    const root = panel.querySelector('#oeElementScope');
    if (!root) return;
    const selected = panel._elementKeys;
    const visible = scopeVisible();
    const selectedVisible = visible.filter(item => selected.has(elementKey(item))).length;
    const allButton = root.querySelector('#oeScopeAll');
    allButton.disabled = !visible.length;
    allButton.textContent = visible.length && selectedVisible === visible.length ? '取消全选' : '全选当前列表';
    panel.querySelector('#oeScopeCount').textContent = `已选 ${selected.size} 项`;
    root.querySelectorAll('[data-scope-tab]').forEach(tab => {
      const items = panel._catalog.filter(item => item.type === tab.dataset.scopeTab);
      const count = items.filter(item => selected.has(elementKey(item))).length;
      const active = panel._scope.type === tab.dataset.scopeTab;
      tab.classList.toggle('active', active);
      tab.setAttribute('aria-selected', String(active));
      tab.querySelector('.oe-scope-tab-count').textContent = `${count}/${items.length}`;
    });
  }

  function drawCases() {
    const root = panel.querySelector('#oeCases');
    if (!root) return;
    root.innerHTML = draft.length ? draft.map((row, index) => `
      <tr>
        <td><textarea data-case="${index}" data-field="question" placeholder="输入测评问题">${E(row.question)}</textarea></td>
        <td><button type="button" class="oe-button oe-button-sm" data-remove="${index}">移除</button></td>
      </tr>
    `).join('') : '<tr><td colspan="2"><div class="oe-table-empty">暂无示例数据，可下载模板填写后通过下方上传区导入，或点击「添加示例数据」逐条录入</div></td></tr>';
    const preview = panel.querySelector('#oePreview');
    if (preview) preview.textContent = `共 ${draft.length} 条`;
  }

  function setEditor(id) {
    editing = db.sets.find(set => set.id === id) || null;
    draft = structuredClone(editing?.rows || []);
    panel._catalog = elementCatalog();
    panel._elementKeys = new Set((editing?.elements || []).map(elementKey));
    const selectedTypes = new Set(elementsFromKeys(panel._elementKeys).map(item => item.type));
    panel._scope = { type: scopeTypes.find(type => selectedTypes.has(type)) || 'entity', query: '' };
    shell(editing ? '编辑测评集' : '新建测评集', `
      <section class="oe-card">
        <div class="oe-card-head">
          <div><h3>测评集信息</h3></div>
        </div>
        <div class="oe-form-grid">
          <label>测评集名称<input id="oeSetName" maxlength="80" value="${E(editing?.name || '')}" placeholder="例如：客户服务本体示例测评集"></label>
        </div>
      </section>
      <section class="oe-card">
        <div class="oe-card-head">
          <div><h3>本体对象范围</h3><p class="oe-desc">直接勾选参与测评的实体、关系、事件，可跨分类多选</p></div>
          <span class="oe-scope-count" id="oeScopeCount">已选 0 项</span>
        </div>
        <div class="oe-scope" id="oeElementScope">
          <div class="oe-scope-tabs" id="oeScopeTabs">
            ${scopeTypes.map(type => `
              <button type="button" class="oe-scope-tab ${panel._scope.type === type ? 'active' : ''}" data-scope-tab="${type}" role="tab" aria-selected="${panel._scope.type === type}">
                <span>${elementTypes[type]}</span><span class="oe-scope-tab-count">0/0</span>
              </button>
            `).join('')}
          </div>
          <div class="oe-scope-controls">
            <input id="oeScopeSearch" type="search" placeholder="搜索本体对象名称" aria-label="搜索本体对象名称">
            <button type="button" class="oe-button" data-do="scope-all" id="oeScopeAll">全选当前列表</button>
          </div>
          <div class="oe-scope-list" id="oeScopeList"></div>
        </div>
      </section>
      <section class="oe-card">
        <div class="oe-card-head">
          <div><h3>示例数据</h3><p class="oe-desc">只需维护问题，测评时智能体基于已选本体对象生成答案</p></div>
          <div class="oe-card-actions">
            <span class="oe-scope-count" id="oePreview"></span>
            <button type="button" class="oe-button" data-do="add-case">${icons.plus}添加示例数据</button>
          </div>
        </div>
        <div class="oe-table-scroll">
          <table class="oe-case-table">
            <thead><tr><th>问题</th><th style="width:11%">操作</th></tr></thead>
            <tbody id="oeCases"></tbody>
          </table>
        </div>
        <div class="oe-upload" id="oeUploadZone">
          <input id="oeFile" type="file" accept=".xlsx,.csv" hidden>
          <button type="button" class="oe-upload-trigger" data-do="upload">
            <span class="oe-upload-icon">${icons.upload}</span>
            <strong>将模板文件拖到此处，或<i>点击上传</i></strong>
            <small>支持 XLSX、CSV 格式，单文件不超过 5 MB，最多 500 条，导入后替换当前示例数据</small>
          </button>
          <button type="button" class="oe-upload-template" data-do="template">下载模板</button>
        </div>
      </section>
      <p class="oe-hint">原型使用本体示例数据模拟智能体答案，不调用真实模型。</p>
      <p role="alert"></p>
    `, '<button type="button" class="oe-button" data-do="manager">取消</button><button type="button" class="oe-button primary" data-do="save-set">保存测评集</button>');
    renderScopeList();
    drawCases();
  }

  function taskForm(setId = '') {
    const selected = db.sets.find(set => set.id === setId) || null;
    shell('新建测评任务', `
      <section class="oe-card">
        <div class="oe-card-head"><div><h3>任务信息</h3></div></div>
        <div class="oe-form-grid">
          <label>任务名称<input id="oeTaskName" maxlength="80" value="本体示例测评_${stamp()}"></label>
          <label>选择测评集
            <select id="oeSet">
              <option value="">请选择测评集</option>
              ${db.sets.map(set => `<option value="${E(set.id)}" ${set.id === selected?.id ? 'selected' : ''}>${E(set.name)}（${set.rows.length} 条）</option>`).join('')}
            </select>
          </label>
        </div>
      </section>
      <section class="oe-card">
        <div class="oe-card-head"><div><h3>运行内容</h3><p class="oe-desc">由所选测评集决定，任务中不可修改</p></div></div>
        <div id="oeTaskSummary"></div>
      </section>
      <p class="oe-hint">智能体根据问题生成答案，完成后可查看逐条结果并下载。</p>
      <p role="alert"></p>
    `, '<button type="button" class="oe-button" data-do="manager">取消</button><button type="button" class="oe-button primary" data-do="run">开始测评</button>');
    syncTaskSummary();
  }

  function syncTaskSummary() {
    const set = db.sets.find(item => item.id === panel.querySelector('#oeSet')?.value) || null;
    const root = panel.querySelector('#oeTaskSummary');
    if (!root) return;
    root.innerHTML = set ? `
      <div class="oe-settings-summary">
        <div><span>本体对象</span><b>${set.elements.length} 个</b></div>
        <div><span>问题</span><b>${set.rows.length} 条</b></div>
      </div>
      <div class="oe-settings-tags">${elementTags(set.elements, '未选择本体对象', 8)}</div>
    ` : '<p class="oe-hint">请选择测评集。</p>';
  }

  function run() {
    const name = panel.querySelector('#oeTaskName').value.trim();
    const setId = panel.querySelector('#oeSet').value;
    const set = db.sets.find(item => item.id === setId);
    if (!name) return error('请填写任务名称');
    if (!set) return error('请选择测评集');
    if (!set.rows.length) return error('测评集中没有示例数据');
    if (set.rows.some(row => !row.question)) return error('示例数据中的问题不能为空');

    const oldDatabase = structuredClone(db);
    const task = {
      id: uid(),
      name,
      setId: set.id,
      setName: set.name,
      status: 'running',
      time: now(),
      results: []
    };
    db.tasks.unshift(task);
    if (!persist()) {
      db = oldDatabase;
      return;
    }
    activeTab = 'tasks';
    manager();
    setTimeout(() => {
      // 面板若在测评期间关闭后重新打开，db 会重新读取，需按任务编号定位当前数据。
      const running = db.tasks.find(item => item.id === task.id);
      if (!running) return;
      try {
        running.results = structuredClone(set.rows).map(row => buildResult(row, set.elements));
        running.status = 'completed';
      } catch (failure) {
        running.status = 'failed';
        running.failure = failure.message || '测评运行失败';
      }
      persist();
      const onTaskList = !mask.hidden && panel.querySelector('.oe-toolbar nav button.active[data-do="tasks"]');
      if (onTaskList) manager();
    }, 900);
  }

  function answeredCount(task) {
    return task.results.filter(result => result.answer).length;
  }

  function report(id) {
    const task = db.tasks.find(item => item.id === id);
    if (!task) return manager();
    if (taskStatus(task) !== 'completed') {
      shell(task.name, `<p class="oe-hint">${statusLabel(task)}。${E(task.failure || '请稍后返回任务列表查看结果。')}</p>`, '', 'tasks');
      return;
    }
    const total = task.results.length;
    const answered = answeredCount(task);
    const unanswered = total - answered;
    const percent = count => (total ? Math.round(count / total * 100) : 0);
    const statistics = [
      ['total', '用例总数', total, ''],
      ['answered', '已生成答案', answered, `占 ${percent(answered)}%`],
      ['unanswered', '未生成答案', unanswered, `占 ${percent(unanswered)}%`]
    ].map(([tone, label, count, note]) => `
      <div data-tone="${tone}"><span>${label}</span><strong>${count}</strong>${note ? `<small>${note}</small>` : ''}</div>
    `).join('');
    const rows = task.results.map(result => `
      <tr>
        <td>${E(result.question)}</td>
        <td class="${result.answer ? '' : 'oe-report-empty'}">${E(result.answer || '未生成答案')}</td>
      </tr>
    `).join('');
    shell(task.name, `
      <div class="oe-report-meta">
        <span>测评集<b>${E(task.setName)}</b></span>
        <span>运行时间<b>${E(task.time)}</b></span>
        <span class="oe-report-tag">本体示例数据模拟结果</span>
      </div>
      <div class="oe-stats">${statistics}</div>
      <table class="oe-report-table">
        <thead><tr><th style="width:38%">问题</th><th style="width:62%">智能体答案</th></tr></thead>
        <tbody>${rows}</tbody>
      </table>
    `, '', 'tasks');
  }

  function workbook(task) {
    if (!window.XLSX) throw Error('表格组件加载失败，请刷新后重试');
    const book = XLSX.utils.book_new();
    const sheet = (name, rows, widths) => {
      const worksheet = XLSX.utils.aoa_to_sheet(rows);
      worksheet['!cols'] = widths.map(width => ({ wch: width }));
      XLSX.utils.book_append_sheet(book, worksheet, name);
    };
    sheet('任务信息', [
      ['项目', '内容'], ['任务名称', task.name], ['结果', statusLabel(task)], ['创建时间', task.time],
      ['测评集', task.setName],
      ['说明', '本体示例数据模拟评测，未调用真实模型']
    ], [22, 80]);
    sheet('结果统计', [
      ['统计项', '数量'],
      ['用例总数', task.results.length],
      ['已生成答案', answeredCount(task)],
      ['未生成答案', task.results.length - answeredCount(task)]
    ], [24, 18]);
    sheet('逐条结果', [
      ['问题', '智能体答案'],
      ...task.results.map(result => [result.question, result.answer || '未生成答案'])
    ], [46, 64]);
    return book;
  }

  function downloadTask(id) {
    const task = db.tasks.find(item => item.id === id);
    if (!task || taskStatus(task) !== 'completed') return;
    try {
      const safeName = task.name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || '本体示例测评';
      XLSX.writeFile(workbook(task), safeName + '.xlsx');
    } catch (failure) {
      error(failure.message);
    }
  }

  function downloadTemplate() {
    if (!window.XLSX) {
      error('表格组件加载失败，请刷新后重试');
      return;
    }
    const book = XLSX.utils.book_new();
    const worksheet = XLSX.utils.aoa_to_sheet([
      ['问题'],
      ['客户主体华东制造集团的客户等级和负责人是什么？']
    ]);
    worksheet['!cols'] = [{ wch: 64 }];
    XLSX.utils.book_append_sheet(book, worksheet, '示例数据模板');
    XLSX.writeFile(book, '本体示例数据测评模板.xlsx');
  }

  // 把模板文件读成表格。CSV 先按 UTF-8 文本解析（兼容带/不带 BOM）；
  // 表头识别不到「问题」时再按 GBK 解析，兼容中文系统 Excel/WPS 导出的 ANSI 编码 CSV。
  async function readBook(file) {
    const buffer = await file.arrayBuffer();
    if (!/\.csv$/i.test(file.name)) return XLSX.read(buffer, { type: 'array', sheetRows: 502 });
    const options = { type: 'string', sheetRows: 502 };
    const book = XLSX.read(new TextDecoder('utf-8').decode(buffer), options);
    return hasQuestionColumn(book) ? book : XLSX.read(new TextDecoder('gbk').decode(buffer), options);
  }

  function templateRows(book) {
    const worksheet = book.Sheets[book.SheetNames[0]];
    if (!worksheet) return null;
    return XLSX.utils.sheet_to_json(worksheet, { header: 1, defval: '', raw: false, blankrows: false })
      .map(row => Array.from(row, value => String(value ?? '')))
      .filter(row => row.some(value => value.trim()));
  }

  function hasQuestionColumn(book) {
    const rows = templateRows(book);
    return !!rows?.[0]?.some(value => value.trim() === '问题');
  }

  async function readTemplate(file) {
    if (!/\.(xlsx|csv)$/i.test(file.name) || file.size > 5 * 1024 * 1024) throw Error('请选择不超过 5 MB 的 XLSX 或 CSV 文件');
    if (!window.XLSX) throw Error('表格组件加载失败，请刷新后重试');
    const rows = templateRows(await readBook(file));
    if (!rows) throw Error('文件中没有工作表');
    if (!rows.length) throw Error('文件中没有示例数据');
    const header = (rows.shift() || []).map(value => value.trim());
    const questionIndex = header.indexOf('问题');
    if (questionIndex < 0) throw Error('模板必须包含问题列');
    if (!rows.length || rows.length > 500) throw Error('请上传 1～500 条示例数据');
    return rows.map((row, index) => {
      const item = normalizeRow({
        question: row[questionIndex]
      });
      if (!item.question) throw Error('第 ' + (index + 2) + ' 行问题不能为空');
      return item;
    });
  }

  async function importTemplate(file) {
    const zone = panel.querySelector('#oeUploadZone');
    zone?.setAttribute('aria-busy', 'true');
    try {
      // 上传为整体替换：以文件内容为准覆盖当前示例数据。
      draft = await readTemplate(file);
      error('');
      drawCases();
      toast(`已导入 ${draft.length} 条示例数据`);
    } catch (failure) {
      error(failure.message);
    } finally {
      zone?.removeAttribute('aria-busy');
    }
  }

  function deleteSet(id) {
    const set = db.sets.find(item => item.id === id);
    if (!set) return;
    db.sets = db.sets.filter(item => item.id !== id);
    pendingDelete = null;
    persist();
    manager();
    toast(`已删除「${set.name}」`);
  }

  function saveSet() {
    const name = panel.querySelector('#oeSetName').value.trim();
    const elements = elementsFromKeys(panel._elementKeys);
    if (!name) return error('请填写测评集名称');
    if (!elements.length) return error('请选择至少一个本体对象');
    if (!draft.length) return error('请维护至少一条示例数据');
    if (draft.some(row => !row.question)) return error('示例数据中的问题不能为空');
    const oldDatabase = structuredClone(db);
    const creating = !editing;
    if (editing) {
      Object.assign(editing, { name, elements, rows: structuredClone(draft), time: now() });
      delete editing.settings;
    } else {
      db.sets.unshift({ id: uid(), name, elements, rows: structuredClone(draft), time: now() });
    }
    if (!persist()) {
      db = oldDatabase;
      return;
    }
    editing = null;
    activeTab = 'sets';
    manager();
    toast(`${creating ? '已新建' : '已保存'}测评集「${name}」`);
  }

  const mask = document.createElement('div');
  mask.className = 'ontology-evaluation-mask';
  mask.hidden = true;
  mask.innerHTML = '<section class="ontology-evaluation-panel" role="dialog" aria-modal="true" aria-label="本体测评集管理"></section>';
  const panel = mask.querySelector('.ontology-evaluation-panel');
  document.body.appendChild(mask);

  function open() {
    db = read();
    editing = null;
    activeTab = 'sets';
    pendingDelete = null;
    previousFocus = document.activeElement;
    manager();
    mask.hidden = false;
    panel.querySelector('.oe-toolbar nav button.active')?.focus();
  }

  function close() {
    mask.hidden = true;
    previousFocus?.focus();
  }

  mask.addEventListener('click', event => {
    // 表单页点击遮罩不关闭，避免误触丢失未保存内容。
    if (event.target === mask && !panel.querySelector('input, textarea, select')) close();
  });
  mask.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      // 表单页按 Esc 只退出当前输入，不关闭面板，避免丢失未保存内容。
      if (panel.querySelector('input, textarea, select')) return;
      event.stopPropagation();
      close();
    }
    if (event.key !== 'Tab') return;
    const items = Array.from(panel.querySelectorAll('button,input,select,textarea')).filter(item => !item.disabled && item.offsetParent !== null);
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  });

  panel.addEventListener('input', async event => {
    if (event.target.id === 'oeScopeSearch') {
      panel._scope.query = event.target.value;
      renderScopeList();
      return;
    }
    // 用户修改表单内容后清除上一次提交的校验提示，提交时重新校验。
    if (event.target.id === 'oeSetName' || event.target.id === 'oeTaskName' || event.target.dataset.case !== undefined) error('');
    if (event.target.dataset.case !== undefined) {
      draft[Number(event.target.dataset.case)][event.target.dataset.field] = event.target.value;
    }
    if (event.target.id === 'oeFile') {
      const file = event.target.files[0];
      // 先清空已选文件，确保重新选择同一文件时仍会触发 input 事件。
      event.target.value = '';
      if (file) await importTemplate(file);
    }
  });

  panel.addEventListener('change', event => {
    if (event.target.id === 'oeSet') {
      error('');
      syncTaskSummary();
    }
    const key = event.target.dataset.scopeElement;
    if (!key || !panel._elementKeys) return;
    error('');
    if (event.target.checked) panel._elementKeys.add(key);
    else panel._elementKeys.delete(key);
    event.target.closest('.oe-scope-item')?.classList.toggle('selected', event.target.checked);
    syncScopeSelection();
  });

  panel.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    const action = button.dataset.do;
    if (button.dataset.scopeTab) {
      panel._scope.type = button.dataset.scopeTab;
      renderScopeList();
      return;
    }
    if (action === 'close') return close();
    if (action === 'scope-all') {
      const visible = scopeVisible();
      const deselect = visible.every(item => panel._elementKeys.has(elementKey(item)));
      visible.forEach(item => {
        const key = elementKey(item);
        if (deselect) panel._elementKeys.delete(key);
        else panel._elementKeys.add(key);
      });
      renderScopeList();
      return;
    }
    if (action === 'manager') return manager();
    if (action === 'sets' || action === 'tasks') {
      activeTab = action;
      pendingDelete = null;
      return manager();
    }
    if (action === 'new-set') return setEditor();
    if (action === 'new-task') return taskForm();
    if (action === 'save-set') return saveSet();
    if (action === 'run') return run();
    if (action === 'upload') return panel.querySelector('#oeFile')?.click();
    if (action === 'add-case') {
      if (draft.length >= 500) return error('最多支持 500 条示例数据');
      draft.push({ id: uid(), question: '' });
      drawCases();
      return;
    }
    if (action === 'template') return downloadTemplate();
    if (button.dataset.edit) return setEditor(button.dataset.edit);
    if (action === 'cancel-delete') {
      pendingDelete = null;
      return manager();
    }
    if (action === 'confirm-delete') return deleteSet(button.dataset.id);
    if (button.dataset.delete) {
      pendingDelete = button.dataset.delete;
      return manager();
    }
    if (button.dataset.evaluate) return taskForm(button.dataset.evaluate);
    if (button.dataset.report) return report(button.dataset.report);
    if (button.dataset.download) return downloadTask(button.dataset.download);
    if (button.dataset.remove !== undefined) {
      draft.splice(Number(button.dataset.remove), 1);
      drawCases();
    }
  });

  function uploadZoneOf(event) {
    return event.target instanceof Element ? event.target.closest('#oeUploadZone') : null;
  }

  panel.addEventListener('dragenter', event => {
    const zone = uploadZoneOf(event);
    if (!zone) return;
    event.preventDefault();
    zone.classList.add('dragging');
  });

  panel.addEventListener('dragover', event => {
    const zone = uploadZoneOf(event);
    if (!zone) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    zone.classList.add('dragging');
  });

  panel.addEventListener('dragleave', event => {
    const zone = uploadZoneOf(event);
    // 在上传区内部子元素之间移动时不清除高亮，避免闪烁。
    if (!zone || (event.relatedTarget instanceof Node && zone.contains(event.relatedTarget))) return;
    zone.classList.remove('dragging');
  });

  panel.addEventListener('drop', async event => {
    const zone = uploadZoneOf(event);
    if (!zone) return;
    event.preventDefault();
    zone.classList.remove('dragging');
    const file = event.dataTransfer?.files?.[0];
    if (file) await importTemplate(file);
  });

  function mountEntry() {
    const factHosts = Array.from(document.querySelectorAll('.of-switch'));
    const graphHosts = factHosts.length ? [] : Array.from(document.querySelectorAll('.semantic-graph-page > .semantic-view-switch'));
    const hosts = factHosts.length ? factHosts : graphHosts;
    hosts.forEach(host => {
      if (host.querySelector('.ontology-evaluation-entry')) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ontology-evaluation-entry';
      button.textContent = '测评集管理';
      button.setAttribute('aria-label', '打开本体测评集管理');
      button.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        open();
      });
      host.appendChild(button);
    });
  }

  let scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      mountEntry();
    });
  }
  new MutationObserver(schedule).observe(document.body, { childList: true, subtree: true });
  schedule();

  window.KnoraOntologyEvaluation = { open, close };
})();
