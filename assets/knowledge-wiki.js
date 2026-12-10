(function () {
'use strict';

/* ==================== 基础工具 ==================== */

const esc = v => String(v ?? '').replace(/[&<>"']/g, ch => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
}[ch]));

const fmtTime = d => new Date(d).toLocaleString('zh-CN', { hour12: false });
const nowStr = () => fmtTime(Date.now());
const uid = p => p + Math.random().toString(36).slice(2, 8) + Date.now().toString(36);

const params = new URLSearchParams(location.search);
const isReader = !!document.getElementById('kwRoot');

const STATUS = { 0: '草稿', 1: '审核中', 2: '已发布', 3: '已下架' };
const STATUS_CLS = { 0: 'draft', 1: 'review', 2: 'published', 3: 'archived' };
const CATEGORIES = ['概念', '术语', '产品', '组织', '流程', '其他'];
const MODELS = ['spotlight-v3（默认）', 'spotlight-v3-long（长文档）', 'demo-model（示例模型）'];
const TASK_STATUS = { pending: '待执行', running: '执行中', succeeded: '已完成', canceled: '已取消', failed: '失败' };
const TASK_STATUS_CLS = { pending: 'draft', running: 'review', succeeded: 'published', canceled: 'archived', failed: 'failed' };
const STAGES = [
  ['scope_resolve', '范围解析'],
  ['doc_enum', '文档枚举'],
  ['term_discover', '候选发现'],
  ['term_distill', '词条蒸馏'],
  ['write_back', '结果写回']
];
const RELATION_TYPES = [
  { code: 'broader', label: '上位概念' },
  { code: 'narrower', label: '下位概念' },
  { code: 'part_of', label: '组成' },
  { code: 'depends_on', label: '依赖' },
  { code: 'related', label: '关联' },
  { code: 'contrasts', label: '对照' }
];
const RELATION_TYPE_MAP = Object.fromEntries(RELATION_TYPES.map(x => [x.code, x.label]));
const RELATION_CODE_BY_LABEL = {
  '上位概念': 'broader', '下位概念': 'narrower', '同义相关': 'related',
  '适用产品': 'related', '适用组织': 'related', '依据流程': 'depends_on',
  '相关流程': 'related', '组成': 'part_of', '依赖': 'depends_on',
  '关联': 'related', '对照': 'contrasts'
};

const POOL = [
  ['质量追溯码', '术语'], ['工单升级机制', '流程'], ['渠道返利政策', '流程'], ['备件生命周期', '概念'],
  ['供应商黑名单', '概念'], ['物流对账单', '术语'], ['服务回访机制', '流程'], ['采购价格指数', '术语']
];

function toast(text) {
  document.querySelector('.kw-toast')?.remove();
  const t = document.createElement('div');
  t.className = 'kw-toast';
  t.setAttribute('role', 'status');
  t.textContent = text;
  document.body.append(t);
  setTimeout(() => t.remove(), 3200);
}

function dialog(title, body, footer) {
  const d = document.createElement('dialog');
  d.className = 'kw-dialog';
  d.innerHTML = '<header><h2>' + esc(title) + '</h2><button data-kw-close aria-label="关闭">×</button></header><main>' + body + '</main><footer>' + footer + '</footer>';
  document.body.append(d);
  d.querySelectorAll('[data-kw-close]').forEach(b => b.onclick = () => d.close());
  d.addEventListener('close', () => d.remove());
  d.showModal();
  return d;
}

function drawer() {
  document.querySelector('.kw-mask')?.remove();
  document.querySelector('.kw-drawer')?.remove();
  const mask = document.createElement('div');
  mask.className = 'kw-mask';
  const panel = document.createElement('aside');
  panel.className = 'kw-drawer';
  mask.onclick = close;
  document.body.append(mask, panel);
  function close() {
    mask.remove();
    panel.remove();
    if (activeDrawer && activeDrawer.panel === panel) activeDrawer = null;
  }
  return { panel, close, set(html) { panel.innerHTML = html; } };
}


/* ==================== 数据存储 ==================== */

const projectId = params.get('project') || 'personal';
const kbId = params.get('kb') || 'kb-demo';
const stateKey = 'knora:knowledge-wiki:v2:' + projectId + ':' + kbId;
const metaKey = 'knora:knowledge-wiki:v2:meta:' + projectId + ':' + kbId;

let kbMeta;
try { kbMeta = JSON.parse(localStorage.getItem(metaKey)); } catch { kbMeta = null; }
if (!kbMeta || !Array.isArray(kbMeta.docNames)) {
  kbMeta = {
    name: '示例知识库',
    docNames: ['供应商管理制度.docx', '采购业务操作手册.pdf', '服务工单处理规范.docx', '渠道伙伴管理办法.pdf', '备件质量检验标准.docx'],
    docStates: {}
  };
}
const enabledDocs = () => kbMeta.docNames.filter(n => kbMeta.docStates?.[n] !== false);

function persist(s) {
  try { localStorage.setItem(stateKey, JSON.stringify(s)); }
  catch { toast('保存失败，请检查浏览器存储空间'); }
}

function seed() {
  const docs = kbMeta.docNames.length ? kbMeta.docNames : ['示例文档.docx'];
  const ref = (i, breadcrumb, quote) => ({
    docName: docs[i % docs.length],
    breadcrumb,
    quote,
    segmentId: 'seg-' + (1000 + i)
  });
  const mk = o => {
    const en = Object.assign({
      id: uid('we'), name: '', aliases: [], category: '概念', summary: '', content: '',
      references: [], status: 2, rejectReason: '', sourceTaskId: '', versionNo: 1,
      createdBy: '张伟', updatedBy: '张伟', createTime: '2026-12-05 10:24', updateTime: '2026-12-05 10:24',
      relations: [], attributes: [], versions: [], deleted: false
    }, o);
    if (!en.versions.length) {
      en.versions = [{ no: en.versionNo, time: en.updateTime, by: en.updatedBy, note: '词条创建', status: en.status }];
    }
    return en;
  };
  const entries = [
    mk({
      name: '供应商准入', aliases: ['供应商引入', '供应商注册'], category: '流程', sourceTaskId: 'T20261205001',
      summary: '新供应商进入采购体系的资质审查与准入流程，包含准入条件、审核角色与准入结果。',
      updateTime: '2026-12-08 15:47',
      content: '## 准入条件\n供应商需具备有效的营业执照、行业资质证书，近三年无重大质量或合规处罚记录。\n\n## 准入流程\n- 供应商提交准入申请与资质材料\n- 采购部初审材料的完整性与真实性\n- 质量管理部开展资质与体系评审\n- 供应商管理委员会终审并出具准入结论\n\n## 准入结果\n准入通过的供应商进入合格供应商名录，准入不通过需整改后重新发起申请。',
      references: [
        ref(0, ['供应商管理制度', '第2章 供应商管理', '2.1 准入要求'], '供应商准入须完成资质审查、体系评审与委员会终审三个环节，任一环节未通过均视为准入不通过。'),
        ref(1, ['采购业务操作手册', '供应商协同', '准入申请'], '供应商在门户提交准入申请后，系统自动生成准入审查单并流转至采购部初审岗。')
      ],
      relations: [
        { id: uid('r'), target: '供应商分级', relation: '下位概念', state: 'resolved' },
        { id: uid('r'), target: '采购订单审核', relation: '依据流程', state: 'resolved' }
      ],
      attributes: [
        { attr: '生效状态', target: '已生效' },
        { attr: '责任部门', target: '采购部' }
      ],
      versionNo: 2,
      versions: [
        { no: 1, time: '2026-12-05 10:24', by: '张伟', note: '蒸馏任务写入草稿', status: 0 },
        { no: 2, time: '2026-12-08 15:47', by: '李婷', note: '补充准入结果说明并发布', status: 2 }
      ]
    }),
    mk({
      name: '供应商分级', aliases: ['供应商等级'], category: '概念', sourceTaskId: 'T20261205001',
      summary: '按供货质量、交付表现与合作年限将合格供应商划分为 A/B/C 三级的管理机制。',
      updateTime: '2026-12-07 11:20',
      content: '## 分级维度\n- 质量表现：来料合格率、质量索赔次数\n- 交付表现：准时交付率、订单响应时效\n- 合作表现：合作年限、年度采购额\n\n## 分级结果\nA级供应商优先获得订单份额与新品试制机会；C级供应商列入观察名单，连续两个季度不达标启动退出流程。',
      references: [
        ref(0, ['供应商管理制度', '第3章 分级管理', '3.2 分级规则'], '供应商分级按质量、交付、合作三个维度加权评分，每半年复评一次。')
      ],
      relations: [{ id: uid('r'), target: '供应商准入', relation: '上位概念', state: 'resolved' }],
      attributes: [{ attr: '复评周期', target: '每半年' }]
    }),
    mk({
      name: '备件SKU', aliases: ['备件编码', '备件物料号'], category: '术语', sourceTaskId: 'T20261205001',
      summary: '用于唯一标识可维修、可更换备件的标准物料编码，包含品类、规格与供应商信息。',
      updateTime: '2026-12-05 10:24',
      content: '## 编码结构\n备件SKU 由品类码、规格码与校验码三段组成，共 12 位。\n\n## 使用要求\n- 同一规格不同供应商的备件使用不同 SKU\n- SKU 停用后不删除，标记为历史编码以便追溯',
      references: [
        ref(4, ['备件质量检验标准', '附录A 编码规则'], '备件SKU 采用 12 位编码，前四位为品类码，中间六位为规格码，末两位为校验码。')
      ],
      attributes: [{ attr: '编码长度', target: '12位' }]
    }),
    mk({
      name: '服务工单SLA', category: '术语', sourceTaskId: 'T20261208003',
      summary: '服务工单从受理到办结的时限承诺，按工单优先级分为四级响应与办结时限。',
      updateTime: '2026-12-08 15:47',
      content: '## 时限定义\n- P1 重大故障：15 分钟响应，4 小时办结\n- P2 一般故障：30 分钟响应，8 小时办结\n- P3 常规咨询：2 小时响应，24 小时办结\n- P4 优化建议：1 个工作日响应，5 个工作日办结\n\n## 超时处理\n超时工单自动升级至上一级服务台，并纳入月度服务质量考核。',
      references: [
        ref(2, ['服务工单处理规范', 'SLA标准', '时限矩阵'], '各级别工单的响应与办结时限以本规范为准，超时自动升级。')
      ],
      relations: [{ id: uid('r'), target: '服务回访机制', relation: '相关流程', state: 'pending' }]
    }),
    mk({
      name: '采购订单生命周期', category: '流程', sourceTaskId: 'T20261205001',
      summary: '采购订单从创建、审核、执行到关单归档的全生命周期状态流转。',
      updateTime: '2026-12-06 09:12',
      content: '## 状态流转\n草稿 → 待审核 → 已审核 → 执行中 → 已到货 → 已验收 → 已关单\n\n## 关键节点\n- 待审核：进入采购订单审核流程\n- 已到货：触发备件质量检验\n- 已关单：订单归档并生成结算单',
      references: [
        ref(1, ['采购业务操作手册', '订单管理', '生命周期'], '采购订单共七个状态，状态流转由系统自动驱动，人工仅可执行环节动作。')
      ],
      relations: [{ id: uid('r'), target: '供应商准入', relation: '依据流程', state: 'resolved' }]
    }),
    mk({
      name: '供应商管理委员会', category: '组织', sourceTaskId: 'T20261208003',
      summary: '负责供应商准入终审、分级复评与退出决策的跨部门议事机构。',
      updateTime: '2026-12-08 15:47',
      content: '## 组织构成\n主任由分管副总担任，成员包括采购部、质量管理部、法务部负责人。\n\n## 议事规则\n每月召开例会，重大准入与退出事项须三分之二以上成员同意。',
      references: [
        ref(0, ['供应商管理制度', '第1章 组织与职责', '1.3 委员会'], '供应商管理委员会为供应商管理最高决策机构。')
      ]
    }),
    mk({
      name: '渠道伙伴分级', category: '流程', sourceTaskId: 'T20261208003', status: 1,
      summary: '按销售规模、服务能力与合规表现对渠道伙伴进行星级评定与动态调整。',
      updateTime: '2026-12-08 16:05',
      content: '## 评定维度\n- 销售规模：年度回款与目标达成率\n- 服务能力：认证工程师数量、备件覆盖率\n- 合规表现：市场秩序与投诉记录',
      references: [
        ref(3, ['渠道伙伴管理办法', '第4章 星级评定'], '渠道伙伴星级每年评定一次，实行动态升降级管理。')
      ]
    }),
    mk({
      name: '质量索赔流程', category: '流程', sourceTaskId: 'T20261208003', status: 0,
      summary: '来料或售后备件出现质量问题时向供应商发起索赔的流程与责任划分。',
      updateTime: '2026-12-08 16:10',
      content: '## 适用范围\n来料检验不合格、售后备件批次性故障。\n\n## 流程要点\n- 质量管理部出具检验报告\n- 采购部向供应商发起索赔通知\n- 供应商 5 个工作日内提交整改与赔偿方案',
      references: [
        ref(4, ['备件质量检验标准', '索赔条款'], '批次不合格率超过 3% 时启动批次索赔。')
      ]
    }),
    mk({
      name: '责任包干制', aliases: ['区域责任包干'], category: '概念', status: 3,
      summary: '早期实行的区域服务质量责任包干机制，已被服务工单SLA体系替代。',
      updateTime: '2026-11-20 14:30',
      content: '## 历史说明\n责任包干制于 2025 年实行，按区域划分服务责任与考核指标。\n\n## 下架原因\n2026 年起由服务工单SLA统一替代，不再作为现行机制。',
      references: [
        ref(2, ['服务工单处理规范', '历史版本'], '本规范替代原区域责任包干管理办法。')
      ]
    }),
    mk({
      name: '智能客服知识图谱', aliases: ['客服图谱'], category: '产品', sourceTaskId: 'T20261205001',
      summary: '基于词条与关系构建的客服语义检索产品，支撑智能问答与工单推荐。',
      updateTime: '2026-12-06 09:12',
      content: '## 产品定位\n将已发布词条同步至图谱服务，供智能客服检索调用。\n\n## 数据来源\n- Wiki 已发布词条\n- FAQ 与术语库',
      references: [
        ref(2, ['服务工单处理规范', '智能客服章节'], '智能客服优先返回图谱命中的词条摘要。')
      ]
    })
  ];
  const tasks = [
    {
      id: 'T20261205001', name: '全量蒸馏（首批）', docs: docs.slice(0, 3), maxTerms: 20, minEvidence: 2,
      model: MODELS[0], status: 'succeeded', stage: null, process: 100, entries: 5,
      createdBy: '张伟', createTime: '2026-12-05 10:02', finishTime: '2026-12-05 10:24', error: ''
    },
    {
      id: 'T20261208003', name: '增量蒸馏（文档更新后）', docs: enabledDocs().slice(2, 5).length ? enabledDocs().slice(2, 5) : docs.slice(0, 2), maxTerms: 12, minEvidence: 2,
      model: MODELS[0], status: 'succeeded', stage: null, process: 100, entries: 3,
      createdBy: '李婷', createTime: '2026-12-08 15:30', finishTime: '2026-12-08 15:47', error: ''
    }
  ];
  return { meta: { createTime: '2026-12-05 10:02' }, service: { enabled: false, endpoint: '' }, entries, tasks };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(stateKey));
    if (s && Array.isArray(s.entries)) {
      if (!s.service) s.service = { enabled: false, endpoint: '' };
      return s;
    }
  } catch { /* 重新初始化 */ }
  const s = seed();
  persist(s);
  return s;
}

let state = load();
liveEntries().forEach(normalizeEntryRelations);

function relationCode(r) {
  return RELATION_TYPE_MAP[r.type] ? r.type : (RELATION_CODE_BY_LABEL[r.relation] || 'related');
}

function normalizeEntryRelations(en) {
  en.relations.forEach(r => {
    r.type = relationCode(r);
    r.relation = RELATION_TYPE_MAP[r.type];
    r.state = r.state === 'resolved' ? 'resolved' : 'pending';
  });
  en.attributes.forEach(a => { a.state = a.state === 'resolved' ? 'resolved' : 'pending'; });
}

function findRelationTarget(name, source) {
  const wanted = String(name || '').trim().toLowerCase();
  const others = liveEntries().filter(e => e !== source);
  return others.find(e => e.name === name)
    || others.find(e => e.aliases.includes(name))
    || others.find(e => e.name.trim().toLowerCase() === wanted)
    || others.find(e => e.aliases.some(a => a.trim().toLowerCase() === wanted));
}

function resolveEntryRelations(en) {
  en.relations.forEach(r => {
    const target = findRelationTarget(r.target, en);
    r.targetId = target ? target.id : '';
    r.state = target ? 'resolved' : 'pending';
  });
  en.attributes.forEach(a => {
    const target = findRelationTarget(a.target, en);
    a.targetId = target ? target.id : '';
    a.state = target ? 'resolved' : 'pending';
  });
}

function liveEntries() { return state.entries.filter(e => !e.deleted); }
function entryById(id) { return state.entries.find(e => e.id === id); }
function taskById(id) { return state.tasks.find(t => t.id === id); }
function taskLabel(id) { const t = taskById(id); return t ? t.id + ' · ' + t.name : (id || '人工创建'); }
function weekNew(time) {
  const t = new Date(String(time).replace(/-/g, '/')).getTime();
  return Date.now() - t < 7 * 24 * 3600 * 1000;
}

function entryPublishedAt(en) {
  for (let i = en.versions.length - 1; i >= 0; i--) {
    const version = en.versions[i];
    const previous = i > 0 ? en.versions[i - 1].status : null;
    if (version.status === 2 && previous !== 2) return version.time;
  }
  return en.status === 2 ? en.updateTime : '';
}

function save() {
  liveEntries().forEach(resolveEntryRelations);
  persist(state);
  render();
}


/* ==================== 渲染骨架 ==================== */

const TABS = [['home', '首页'], ['tasks', '蒸馏任务'], ['entries', '词条管理'], ['service', 'MCP 服务']];
const requestedView = params.get('view') === 'distill' ? 'tasks' : params.get('view');
let view = TABS.some(([key]) => key === requestedView) ? requestedView : 'home';
let entryFilters = { keyword: '', status: 'all', category: 'all', task: 'all' };
let selected = new Set();
let activeDrawer = null;
let activeDrawerId = null;

function statusChip(s) { return '<span class="kw-chip st-' + STATUS_CLS[s] + '">' + STATUS[s] + '</span>'; }
function taskChip(s) { return '<span class="kw-chip st-' + TASK_STATUS_CLS[s] + '">' + TASK_STATUS[s] + '</span>'; }
function relTag(s) { return '<span class="kw-chip ' + (s === 'pending' ? 'st-review' : 'st-published') + '">' + (s === 'pending' ? '待解析' : '已解析') + '</span>'; }

function render() {
  const root = document.getElementById('kwRoot');
  root.innerHTML = shell();
  root.querySelector('.kw-nav').addEventListener('click', e => {
    const b = e.target.closest('[data-view]');
    if (!b) return;
    view = b.dataset.view;
    render();
  });
  root.querySelector('[data-kw-back]').onclick = () => { if (history.length > 1) history.back(); };
  if (view === 'home') renderHome();
  else if (view === 'entries') renderEntries();
  else if (view === 'tasks') renderTasks();
  else renderService();
  if (activeDrawer && activeDrawer.kind === 'entry') openEntryDrawer(activeDrawerId, false);
  if (activeDrawer && activeDrawer.kind === 'task') openTaskDrawer(activeDrawerId, false);
}

function shell() {
  return '<div class="kw-fixed-head">'
    + '<header class="kw-topbar">'
    + '<button class="kw-back" type="button" data-kw-back aria-label="返回知识库" title="返回知识库">←</button>'
    + '<div class="kw-logo">W</div>'
    + '<div class="kw-title"><h1>Wiki 词条模块</h1><span>' + esc(kbMeta.name) + ' · 蒸馏词条形成知识库 Wiki</span></div>'
    + '<span class="kw-muted">原型示例，蒸馏与词条数据为模拟</span>'
    + '</header>'
    + '<nav class="kw-nav">' + TABS.map(([k, label]) =>
      '<button data-view="' + k + '" class="' + (view === k ? 'active' : '') + '">' + label + '</button>').join('') + '</nav>'
    + '</div>'
    + '<main class="kw-section" id="kwSection"></main>';
}

/* ==================== 首页聚合 ==================== */

function stats() {
  const es = liveEntries();
  return {
    total: es.length,
    published: es.filter(e => e.status === 2).length,
    draft: es.filter(e => e.status === 0).length,
    inReview: es.filter(e => e.status === 1).length,
    weeklyNew: es.filter(e => e.status === 2 && weekNew(entryPublishedAt(e))).length
  };
}

function renderHome() {
  const sec = document.getElementById('kwSection');
  const st = stats();
  const es = liveEntries();
  const byPublished = es.filter(e => e.status === 2)
    .sort((a, b) => entryPublishedAt(b).localeCompare(entryPublishedAt(a)));
  const byUpdated = es.filter(e => e.status === 2)
    .sort((a, b) => b.updateTime.localeCompare(a.updateTime));
  const recentPub = byPublished.slice(0, 10);
  const recentUpd = byUpdated.slice(0, 10);
  const cats = CATEGORIES.map(c => ({ c, n: es.filter(e => e.status === 2 && e.category === c).length }));
  const batches = {};
  es.forEach(e => {
    if (!e.sourceTaskId) return;
    const b = batches[e.sourceTaskId] = batches[e.sourceTaskId] || { total: 0, inReview: 0, last: e.updateTime };
    b.total++;
    if (e.status === 1) b.inReview++;
    if (e.updateTime > b.last) b.last = e.updateTime;
  });
  const batchRows = Object.entries(batches)
    .sort((a, b) => b[1].last.localeCompare(a[1].last)).slice(0, 5)
    .map(([id, b]) => {
      const t = taskById(id);
      return '<button class="kw-batch" data-open-task="' + esc(id) + '">'
        + '<strong>' + esc(t ? t.name : id) + '</strong><span class="kw-muted">' + esc(id) + '</span>'
        + '<em>' + b.total + ' 个词条 · 审核中 ' + b.inReview + ' · ' + esc(b.last) + '</em></button>';
    }).join('') || '<p class="kw-muted">暂无蒸馏批次</p>';
  const card = (e, timeLabel) => '<button class="kw-rowitem" data-open-entry="' + esc(e.id) + '">'
    + '<div class="kw-rowitem-main"><strong>' + esc(e.name) + '</strong>'
    + '<span class="kw-chip">' + esc(e.category) + '</span>' + statusChip(e.status) + '</div>'
    + '<small>' + esc(e.summary) + '</small><em>' + esc(timeLabel) + '</em></button>';
  sec.innerHTML =
    '<section class="kw-panel kw-searchpanel"><div class="kw-panel-h"><h3>词条检索</h3><span class="kw-muted">已发布词条 + 当前用户草稿</span></div>'
    + '<div class="kw-searchbox"><input id="kwHomeSearch" placeholder="搜索标准名、别名、摘要或正文" value="' + esc(entryFilters.keyword) + '"><button class="kw-btn" id="kwHomeGo">检索</button></div>'
    + '<div id="kwHomeResults">' + wikiSearchResults(entryFilters.keyword) + '</div></section>'
    + '<div class="kw-stats">'
    + '<div class="kw-stat"><b>' + st.total + '</b><span>词条总数</span></div>'
    + '<div class="kw-stat"><b>' + st.published + '</b><span>已发布</span></div>'
    + '<div class="kw-stat"><b>' + st.draft + '</b><span>草稿</span></div>'
    + '<div class="kw-stat"><b>' + st.inReview + '</b><span>审核中</span></div>'
    + '<div class="kw-stat"><b>' + st.weeklyNew + '</b><span>本周新增发布</span></div>'
    + '</div>'
    + '<div class="kw-grid2">'
    + '<section class="kw-panel"><div class="kw-panel-h"><h3>分类分布</h3><span class="kw-muted">按已发布口径</span></div>'
    + cats.map(x => '<button class="kw-catrow" data-cat="' + esc(x.c) + '"><span>' + x.c + '</span><i style="width:' + Math.max(6, x.n * 18) + 'px"></i><b>' + x.n + '</b></button>').join('')
    + '</section>'
    + '<section class="kw-panel"><div class="kw-panel-h"><h3>蒸馏动态</h3><span class="kw-muted">按来源任务分组 · 最近 5 个</span></div>'
    + batchRows + '</section>'
    + '</div>'
    + '<div class="kw-grid2">'
    + '<section class="kw-panel"><div class="kw-panel-h"><h3>最近发布</h3><span class="kw-muted">按最近一次进入发布状态排序</span></div>'
    + (recentPub.map(e => card(e, '发布 ' + entryPublishedAt(e))).join('') || '<p class="kw-muted">暂无已发布词条</p>') + '</section>'
    + '<section class="kw-panel"><div class="kw-panel-h"><h3>最近更新</h3><span class="kw-muted">按发布词条最近一次编辑时间排序</span></div>'
    + (recentUpd.map(e => card(e, '更新 ' + e.updateTime)).join('') || '<p class="kw-muted">暂无词条</p>') + '</section>'
    + '</div>';
  bindRowOpen(sec);
  const searchInput = sec.querySelector('#kwHomeSearch');
  const runSearch = () => {
    entryFilters.keyword = searchInput.value;
    sec.querySelector('#kwHomeResults').innerHTML = wikiSearchResults(entryFilters.keyword);
    bindRowOpen(sec);
  };
  searchInput.oninput = runSearch;
  searchInput.onkeydown = e => { if (e.key === 'Enter') runSearch(); };
  sec.querySelector('#kwHomeGo').onclick = runSearch;
  sec.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => {
    entryFilters.keyword = '';
    entryFilters.category = b.dataset.cat;
    entryFilters.status = 'all';
    entryFilters.task = 'all';
    view = 'entries';
    render();
  });
}

function wikiSearchResults(keyword) {
  const kw = String(keyword || '').trim().toLowerCase();
  const rows = liveEntries().filter(e => {
    const readable = e.status === 2 || (e.status === 0 && e.createdBy === '当前用户');
    if (!readable) return false;
    if (!kw) return false;
    return [e.name, e.aliases.join(' '), e.summary, e.content].join(' ').toLowerCase().includes(kw);
  }).slice(0, 8);
  if (!kw) return '<p class="kw-muted">输入关键词后检索名称、别名、摘要与正文。</p>';
  return rows.map(e => '<button class="kw-rowitem" data-open-entry="' + esc(e.id) + '">'
    + '<div class="kw-rowitem-main"><strong>' + esc(e.name) + '</strong><span class="kw-chip">' + esc(e.category) + '</span>' + statusChip(e.status) + '</div>'
    + '<small>' + esc(e.summary) + '</small></button>').join('')
    || '<p class="kw-muted">未检索到可见词条。</p>';
}

function bindRowOpen(scope) {
  scope.querySelectorAll('[data-open-entry]').forEach(b => b.onclick = () => openEntryDrawer(b.dataset.openEntry));
  scope.querySelectorAll('[data-open-task]').forEach(b => b.onclick = () => openTaskDrawer(b.dataset.openTask));
}


/* ==================== 词条管理 ==================== */

function filteredEntries() {
  const f = entryFilters;
  const kw = f.keyword.trim().toLowerCase();
  return liveEntries().filter(e => {
    if (f.status !== 'all' && String(e.status) !== f.status) return false;
    if (f.category !== 'all' && e.category !== f.category) return false;
    if (f.task !== 'all') {
      if (f.task === 'manual' && e.sourceTaskId) return false;
      if (f.task !== 'manual' && e.sourceTaskId !== f.task) return false;
    }
    if (!kw) return true;
    return [e.name, e.aliases.join(' '), e.summary, e.content].join(' ').toLowerCase().includes(kw);
  });
}

function filterMenu(field, label, options) {
  return '<button class="kw-filter-btn" type="button" data-kw-filter="' + esc(field) + '" aria-label="' + esc(label + '筛选') + '"><i>▾</i></button>'
    + '<div class="kw-filtermenu" data-filter-menu="' + esc(field) + '">'
    + options.map(o => '<button class="kw-filter-option' + (entryFilters[field] === o.value ? ' active' : '') + '" type="button" data-filter-value="' + esc(o.value) + '">' + esc(o.label) + '</button>').join('')
    + '</div>';
}

function closeFilterMenu() {
  document.querySelector('.kw-filtermenu[data-open="1"]')?.remove();
}

function openFilterMenu(anchor, menu) {
  if (!anchor || !menu) return;
  closeFilterMenu();
  menu.style.display = 'block';
  document.body.append(menu);
  const rect = anchor.getBoundingClientRect();
  menu.style.left = Math.max(12, Math.min(rect.left, window.innerWidth - menu.offsetWidth - 12)) + 'px';
  menu.style.top = (rect.bottom + 6) + 'px';
  menu.dataset.open = '1';
}

document.addEventListener('click', e => {
  if (!e.target.closest('.kw-filtermenu') && !e.target.closest('[data-kw-filter]')) closeFilterMenu();
});

function renderEntries() {
  const sec = document.getElementById('kwSection');
  const list = filteredEntries();
  const catOptions = [{ value: 'all', label: '全部分类' }].concat(CATEGORIES.map(c => ({ value: c, label: c })));
  const statusOptions = Object.entries(STATUS).map(([v, l]) => ({ value: v, label: l }));
  const taskOptions = [{ value: 'all', label: '全部来源' }, { value: 'manual', label: '人工创建' }]
    .concat(state.tasks.map(t => ({ value: t.id, label: t.id + ' · ' + t.name })));
  sec.innerHTML =
    '<div class="kw-toolbar">'
    + '<input id="kwSearch" placeholder="搜索名称、别名、摘要、正文" value="' + esc(entryFilters.keyword) + '">'
    + '<button class="kw-btn" id="kwNewEntry">新建词条</button>'
    + '</div>'
    + (selected.size ? '<div class="kw-batchbar">已选 ' + selected.size + ' 条 <button class="kw-btn danger" id="kwBatchDel">删除选中</button></div>' : '')
    + '<div class="kw-tablewrap"><table class="kw-table"><thead><tr>'
    + '<th style="width:36px"><input type="checkbox" id="kwCheckAll" ' + (list.length && list.every(e => selected.has(e.id)) ? 'checked' : '') + '></th>'
    + '<th>词条</th>'
    + '<th><div class="kw-headfilter">分类' + filterMenu('category', '分类', catOptions) + '</div></th>'
    + '<th><div class="kw-headfilter">状态' + filterMenu('status', '状态', statusOptions) + '</div></th>'
    + '<th style="width:64px">版本</th>'
    + '<th><div class="kw-headfilter">来源' + filterMenu('task', '来源', taskOptions) + '</div></th>'
    + '<th style="width:140px">更新时间</th><th style="width:70px"></th>'
    + '</tr></thead><tbody>'
    + (list.map(e => '<tr data-entry-row="' + esc(e.id) + '">'
      + '<td><input type="checkbox" data-check="' + esc(e.id) + '" ' + (selected.has(e.id) ? 'checked' : '') + '></td>'
      + '<td><div class="kw-namecell"><strong>' + esc(e.name) + '</strong>'
      + (e.aliases.length ? '<small>别名：' + esc(e.aliases.join('、')) + '</small>' : '')
      + '<small class="kw-clamp">' + esc(e.summary) + '</small></div></td>'
      + '<td><span class="kw-chip">' + esc(e.category) + '</span></td>'
      + '<td>' + statusChip(e.status) + '</td>'
      + '<td>V' + e.versionNo + '</td>'
      + '<td class="kw-muted kw-src">' + esc(e.sourceTaskId ? taskLabel(e.sourceTaskId) : '人工创建') + '</td>'
      + '<td class="kw-muted">' + esc(e.updateTime) + '</td>'
      + '<td><button class="kw-btn-sm" data-open-entry="' + esc(e.id) + '">查看</button></td>'
      + '</tr>').join('') || '<tr><td colspan="8" class="kw-empty">暂无符合条件的词条</td></tr>')
    + '</tbody></table></div>';
  bindRowOpen(sec);
  const search = sec.querySelector('#kwSearch');
  search.oninput = e => {
    entryFilters.keyword = e.target.value;
    renderEntries();
    const again = document.getElementById('kwSearch');
    again.focus();
    again.setSelectionRange(again.value.length, again.value.length);
  };
  sec.querySelectorAll('[data-kw-filter]').forEach(btn => {
    btn.onclick = e => {
      e.stopPropagation();
      const field = btn.dataset.kwFilter;
      openFilterMenu(btn, sec.querySelector('[data-filter-menu="' + field + '"]'));
    };
  });
  sec.querySelectorAll('[data-filter-value]').forEach(btn => {
    btn.onclick = () => {
      const field = btn.closest('[data-filter-menu]').dataset.filterMenu;
      entryFilters[field] = btn.dataset.filterValue;
      renderEntries();
    };
  });
  sec.querySelector('#kwNewEntry').onclick = () => openEntryForm(null);
  const checkAll = sec.querySelector('#kwCheckAll');
  checkAll.onchange = () => {
    filteredEntries().forEach(e => checkAll.checked ? selected.add(e.id) : selected.delete(e.id));
    renderEntries();
  };
  sec.querySelectorAll('[data-check]').forEach(c => c.onchange = () => {
    c.checked ? selected.add(c.dataset.check) : selected.delete(c.dataset.check);
    renderEntries();
  });
  const batchDel = sec.querySelector('#kwBatchDel');
  if (batchDel) batchDel.onclick = () => confirmDialog('删除 ' + selected.size + ' 条词条？', '删除为逻辑删除，已指向这些词条的关系边将降级为待解析。', () => {
    selected.forEach(id => { const e = entryById(id); if (e) { e.deleted = true; touchRelOnDelete(e); } });
    selected.clear();
    save();
    toast('已删除选中词条');
  });
}

function touchRelOnDelete(en) {
  liveEntries().forEach(e => e.relations.forEach(r => { if (r.target === en.name) r.state = 'pending'; }));
}

function entryMeta(en) {
  return '<div class="kw-metas">'
    + '<span>别名：' + esc(en.aliases.join('、') || '—') + '</span>'
    + '<span>分类：' + esc(en.category) + '</span>'
    + '<span>版本：V' + en.versionNo + '</span>'
    + '<span>来源：' + esc(en.sourceTaskId ? taskLabel(en.sourceTaskId) : '人工创建') + '</span>'
    + '<span>创建：' + esc(en.createdBy) + ' · ' + esc(en.createTime) + '</span>'
    + '<span>更新：' + esc(en.updatedBy) + ' · ' + esc(en.updateTime) + '</span>'
    + '</div>';
}

function renderContent(en) {
  const blocks = en.content.split(/\n\n+/).map(b => {
    if (b.startsWith('## ')) return '<h3>' + esc(b.slice(3)) + '</h3>';
    if (b.startsWith('- ')) return '<ul>' + b.split('\n').map(l => '<li>' + esc(l.replace(/^- /, '')) + '</li>').join('') + '</ul>';
    return '<p>' + esc(b) + '</p>';
  }).join('');
  const attrs = en.attributes.length
    ? '<div class="kw-attrs">' + en.attributes.map(a => {
      const label = '<span class="kw-chip">' + esc(a.attr) + '：' + esc(a.target) + '</span>';
      return a.state === 'resolved' && a.targetId
        ? '<button class="kw-edgechip" data-open-entry="' + esc(a.targetId) + '">' + label + '<i>可跳转</i></button>'
        : label;
    }).join('') + '</div>' : '';
  return blocks + attrs;
}

function entryDrawerHtml(en) {
  const vers = en.versions.slice().sort((a, b) => b.no - a.no);
  const tabs = [['content', '正文'], ['refs', '引用溯源 ' + en.references.length], ['vers', '版本 ' + vers.length], ['rels', '关系与属性 ' + (en.relations.length + en.attributes.length)]];
  const active = en._tab || 'content';
  let body = '';
  if (active === 'content') body = renderContent(en);
  else if (active === 'refs') body = en.references.map(r =>
    '<div class="kw-ref"><strong>' + esc(r.docName) + '</strong>'
    + '<div class="kw-bc">' + r.breadcrumb.map(esc).join(' / ') + '</div>'
    + '<blockquote>' + esc(r.quote) + '</blockquote><span class="kw-muted">' + esc(r.segmentId) + '</span></div>').join('')
    || '<p class="kw-muted">暂无引用溯源</p>';
  else if (active === 'vers') body = vers.map(v =>
    '<div class="kw-ver"><b>V' + v.no + '</b><span>' + statusChip(v.status) + '</span>'
    + '<div><strong>' + esc(v.note) + '</strong><small>' + esc(v.by) + ' · ' + esc(v.time) + '</small></div></div>').join('');
  else {
    const edgeItems = en.relations.map(r => {
      const head = '<span class="kw-chip code">' + esc(r.type) + '</span><span class="kw-edge-label">' + esc(r.relation) + '</span>';
      const main = '<div><strong>' + esc(r.target) + '</strong>' + relTag(r.state) + '</div>';
      return r.state === 'resolved' && r.targetId
        ? '<button class="kw-ver kw-edge" data-open-entry="' + esc(r.targetId) + '">' + head + main + '</button>'
        : '<div class="kw-ver kw-edge pending">' + head + main + '</div>';
    }).join('');
    const attrItems = en.attributes.map(a => {
      const head = '<span class="kw-chip code">attribute</span><span class="kw-edge-label">' + esc(a.attr) + '</span>';
      const tail = a.state === 'resolved' && a.targetId ? relTag(2) : '<span class="kw-muted">字面量</span>';
      const body = '<div><strong>' + esc(a.target) + '</strong>' + tail + '</div>';
      return a.state === 'resolved' && a.targetId
        ? '<button class="kw-ver kw-edge" data-open-entry="' + esc(a.targetId) + '">' + head + body + '</button>'
        : '<div class="kw-ver kw-edge pending">' + head + body + '</div>';
    }).join('');
    body = edgeItems
      || '<p class="kw-muted">暂无关系边' + (en.status === 0 ? '，可在编辑表单中维护' : '（关系边仅在草稿态可维护）') + '</p>';
    if (en.attributes.length) body += '<h3>属性型边</h3>' + attrItems;
  }
  const actions = [];
  if (en.status === 0) {
    actions.push(['submit', '提交审核', ''], ['publish', '直接发布', 'ghost'], ['edit', '编辑', 'ghost'], ['del', '删除', 'danger']);
  } else if (en.status === 1) {
    actions.push(['approve', '审核通过', ''], ['reject', '驳回', 'ghost'], ['del', '删除', 'danger']);
  } else if (en.status === 2) {
    actions.push(['unpublish', '下架', 'ghost'], ['edit', '编辑', ''], ['del', '删除', 'danger']);
  } else {
    actions.push(['edit', '重新编辑', 'ghost'], ['del', '删除', 'danger']);
  }
  return '<header class="kw-drawer-head"><div><h2>' + esc(en.name) + '</h2>' + statusChip(en.status) + '</div>'
    + '<button class="kw-btn-sm" data-kw-drawer-close>关闭</button></header>'
    + (en.status === 0 && en.rejectReason ? '<div class="kw-reject">驳回意见：' + esc(en.rejectReason) + '</div>' : '')
    + '<div class="kw-drawer-body">' + entryMeta(en)
    + '<nav class="kw-subtabs">' + tabs.map(([k, l]) =>
      '<button data-tab="' + k + '" class="' + (active === k ? 'active' : '') + '">' + l + '</button>').join('') + '</nav>'
    + '<div class="kw-drawer-content">' + body + '</div></div>'
    + '<footer class="kw-drawer-foot">' + actions.map(([a, l, cls]) =>
      '<button class="kw-btn ' + cls + '" data-act="' + a + '">' + l + '</button>').join('') + '</footer>';
}

function refreshEntryDrawer(en) {
  if (!activeDrawer || activeDrawer.kind !== 'entry') return;
  const d = activeDrawer;
  d.set(entryDrawerHtml(en));
  bindEntryDrawer(en, d);
  bindRowOpen(d.panel);
}

function openEntryDrawer(id, fresh = true) {
  const en = entryById(id);
  if (!en) return;
  if (fresh) { activeDrawer = drawer(); activeDrawer.kind = 'entry'; }
  const d = activeDrawer;
  activeDrawerId = id;
  d.set(entryDrawerHtml(en));
  bindEntryDrawer(en, d);
  bindRowOpen(d.panel);
}

function closeActiveDrawer() {
  activeDrawer?.close();
  activeDrawer = null;
}

function entryAct(id, act) {
  const en = entryById(id);
  if (!en) return;
  const snap = note => {
    en.versionNo++;
    en.versions.push({ no: en.versionNo, time: en.updateTime, by: en.updatedBy, note, status: en.status });
  };
  const stamp = () => { en.updatedBy = '当前用户'; en.updateTime = nowStr(); };
  if (act === 'submit') {
    stamp(); en.status = 1; en.rejectReason = ''; snap('提交审核');
    save(); toast('已提交审核');
  } else if (act === 'approve') {
    stamp(); en.status = 2; snap('审核通过发布');
    save(); toast('审核通过，词条已发布');
  } else if (act === 'publish') {
    stamp(); en.status = 2; snap('直接发布（免审）');
    save(); toast('词条已发布');
  } else if (act === 'unpublish') {
    stamp(); en.status = 3; snap('下架');
    save(); toast('词条已下架');
  } else if (act === 'reject') {
    rejectDialog(en);
  } else if (act === 'edit') {
    openEntryForm(en, { returnToDraft: en.status === 3 });
  } else if (act === 'del') {
    confirmDialog('删除「' + en.name + '」？', '删除为逻辑删除，指向该词条的关系边将降级为待解析。', () => {
      stamp(); en.deleted = true; touchRelOnDelete(en);
      closeActiveDrawer(); save(); toast('词条已删除');
    });
  }
}

function rejectDialog(en) {
  const d = dialog('驳回词条', '<label>驳回意见（必填）</label><textarea id="kwReject" placeholder="说明需要修改的内容，例如补充引用来源、修正分类。"></textarea><p class="kw-error" role="alert"></p>',
    '<button data-kw-close>取消</button><button class="kw-btn" id="kwRejectOk">确认驳回</button>');
  d.querySelector('#kwRejectOk').onclick = () => {
    const c = d.querySelector('#kwReject').value.trim();
    if (!c) { d.querySelector('.kw-error').textContent = '请填写驳回意见'; return; }
    en.updatedBy = '当前用户';
    en.updateTime = nowStr();
    en.status = 0;
    en.rejectReason = c;
    en.versionNo++;
    en.versions.push({ no: en.versionNo, time: en.updateTime, by: en.updatedBy, note: '驳回退回：' + c, status: 0 });
    d.close(); save(); toast('已驳回，词条退回草稿');
  };
}

function confirmDialog(title, tip, onOk) {
  const d = dialog(title, '<p>' + esc(tip) + '</p>', '<button data-kw-close>取消</button><button class="kw-btn danger" id="kwOk">确认</button>');
  d.querySelector('#kwOk').onclick = () => { d.close(); onOk(); };
}


function openEntryForm(en, options = {}) {
  const isNew = !en;
  const returnToDraft = !!options.returnToDraft;
  const docs = enabledDocs();
  const nameExists = name => liveEntries().some(e => e !== en && e.name === name);
  const refRows = (en?.references || []).map(r => refRowHtml(r)).join('');
  const relRows = (en?.relations || []).map(r => relRowHtml(r)).join('');
  const attrRows = (en?.attributes || []).map(a => attrRowHtml(a)).join('');
  const relLocked = en && en.status !== 0 && en.status !== 3;
  const d = dialog(isNew ? '新建词条' : (returnToDraft ? '重新编辑词条：' + en.name : '编辑词条：' + en.name),
    '<div class="kw-formgrid">'
    + '<label>标准名<input id="kwFName" maxlength="60" value="' + esc(en?.name || '') + '"><small>同名词条唯一，重名将提示报错。</small></label>'
    + '<label>别名<small class="kw-inline">多个用顿号或逗号分隔</small><input id="kwFAliases" value="' + esc((en?.aliases || []).join('、')) + '"></label>'
    + '<label>分类<select id="kwFCatSel">' + CATEGORIES.map(c => '<option' + ((en?.category || '概念') === c ? ' selected' : '') + '>' + c + '</option>').join('') + '</select></label>'
    + '<label>一句话摘要<textarea id="kwFSummary" maxlength="200">' + esc(en?.summary || '') + '</textarea></label>'
    + '<label>正文（支持 ## 小节与 - 列表）<textarea id="kwFContent" rows="7">' + esc(en?.content || '') + '</textarea></label>'
    + '</div>'
    + '<h3>引用溯源</h3><p class="kw-muted">选择来源文档并填写章节路径与原文引用，蒸馏任务会按引用程序回填。</p>'
    + '<div id="kwRefRows">' + refRows + '</div><button class="kw-btn-sm" id="kwAddRef">+ 添加引用</button>'
    + '<h3>关系与属性' + (relLocked ? '<span class="kw-muted">（仅草稿态可维护）</span>' : '') + '</h3>'
    + '<p class="kw-muted">关系边使用 broader / narrower / part_of / depends_on / related / contrasts 受控词表；属性边按「属性名：属性值」展示。</p>'
    + '<div id="kwRelRows">' + relRows + '</div>'
    + (relLocked ? '' : '<button class="kw-btn-sm" id="kwAddRel">+ 添加关系边</button>')
    + '<div id="kwAttrRows">' + attrRows + '</div>'
    + (relLocked ? '' : '<button class="kw-btn-sm" id="kwAddAttr">+ 添加属性</button>')
    + '<p class="kw-error" role="alert"></p>',
    '<button data-kw-close>取消</button><button class="kw-btn" id="kwSaveEntry">' + (isNew || en.status === 0 || returnToDraft ? '保存草稿' : '保存并热更新') + '</button>');
  const bindRowBtns = () => {
    d.querySelectorAll('[data-del-row]').forEach(b => b.onclick = () => b.closest('.kw-formrow').remove());
  };
  const addRef = () => {
    const div = document.createElement('div');
    div.innerHTML = refRowHtml({ docName: docs[0] || '', breadcrumb: [], quote: '' });
    d.querySelector('#kwRefRows').append(div.firstElementChild);
    bindRowBtns();
  };
  const addRel = () => {
    const div = document.createElement('div');
    div.innerHTML = relRowHtml({ target: '', type: 'broader', relation: '上位概念' });
    d.querySelector('#kwRelRows').append(div.firstElementChild);
    bindRowBtns();
  };
  const addAttr = () => {
    const div = document.createElement('div');
    div.innerHTML = attrRowHtml({ attr: '', target: '' });
    d.querySelector('#kwAttrRows').append(div.firstElementChild);
    bindRowBtns();
  };
  d.querySelector('#kwAddRef').onclick = addRef;
  if (d.querySelector('#kwAddRel')) d.querySelector('#kwAddRel').onclick = addRel;
  if (d.querySelector('#kwAddAttr')) d.querySelector('#kwAddAttr').onclick = addAttr;
  bindRowBtns();
  d.querySelector('#kwSaveEntry').onclick = () => {
    const name = d.querySelector('#kwFName').value.trim();
    if (!name) { d.querySelector('.kw-error').textContent = '请填写标准名'; return; }
    if (nameExists(name)) { d.querySelector('.kw-error').textContent = '同名词条已存在'; return; }
    const collect = sel => [...d.querySelectorAll(sel)].map(row => ({
      docName: row.querySelector('.f-doc').value,
      breadcrumb: row.querySelector('.f-bc').value.split('/').map(s => s.trim()).filter(Boolean),
      quote: row.querySelector('.f-quote').value.trim(),
      segmentId: row.querySelector('.f-seg').value.trim() || 'seg-' + uid('')
    })).filter(r => r.docName);
    const collectRel = () => [...d.querySelectorAll('#kwRelRows .kw-formrow')].map(row => ({
      id: uid('r'),
      target: row.querySelector('.f-target').value.trim(),
      type: row.querySelector('.f-rel').value,
      relation: RELATION_TYPE_MAP[row.querySelector('.f-rel').value],
      state: 'pending'
    })).filter(r => r.target);
    const collectAttr = () => [...d.querySelectorAll('#kwAttrRows .kw-formrow')].map(row => ({
      id: uid('a'),
      attr: row.querySelector('.f-attr').value.trim(),
      target: row.querySelector('.f-val').value.trim(),
      state: 'pending'
    })).filter(a => a.attr && a.target);
    const payload = {
      name,
      aliases: d.querySelector('#kwFAliases').value.split(/[、,，]/).map(s => s.trim()).filter(Boolean),
      category: d.querySelector('#kwFCatSel').value,
      summary: d.querySelector('#kwFSummary').value.trim(),
      content: d.querySelector('#kwFContent').value.trim(),
      references: collect('.kw-refrow'),
      relations: relLocked ? en.relations : collectRel(),
      attributes: relLocked ? en.attributes : collectAttr()
    };
    if (isNew) {
      const now = nowStr();
      const created = {
        id: uid('we'), status: 0, rejectReason: '', sourceTaskId: '', versionNo: 1,
        createdBy: '当前用户', updatedBy: '当前用户', createTime: now, updateTime: now,
        deleted: false, versions: [{ no: 1, time: now, by: '当前用户', note: '人工创建', status: 0 }],
        _tab: 'content', ...payload
      };
      state.entries.unshift(created);
      d.close(); save(); toast('词条草稿已创建');
      openEntryDrawer(created.id);
    } else {
      Object.assign(en, payload);
      if (returnToDraft) en.status = 0;
      en.updatedBy = '当前用户';
      en.updateTime = nowStr();
      en.versionNo++;
      const note = returnToDraft ? '下架后重新编辑，退回草稿' : (en.status === 2 ? '编辑保存并热更新' : '编辑保存');
      en.versions.push({ no: en.versionNo, time: en.updateTime, by: en.updatedBy, note, status: en.status });
      d.close(); save(); toast('已保存，版本更新至 V' + en.versionNo);
    }
  };
}

function refRowHtml(r) {
  const docs = enabledDocs();
  return '<div class="kw-formrow kw-refrow">'
    + '<select class="f-doc">' + (docs.length ? docs : [r.docName || '示例文档.docx']).map(n => '<option' + (r.docName === n ? ' selected' : '') + '>' + esc(n) + '</option>').join('') + '</select>'
    + '<input class="f-bc" placeholder="章节路径，用 / 分隔" value="' + esc(r.breadcrumb.join(' / ')) + '">'
    + '<input class="f-seg" placeholder="片段ID（可留空自动生成）" value="' + esc(r.segmentId || '') + '">'
    + '<textarea class="f-quote" placeholder="原文引用">' + esc(r.quote) + '</textarea>'
    + '<button class="kw-btn-sm danger" data-del-row>删除</button></div>';
}

function relRowHtml(r) {
  return '<div class="kw-formrow">'
    + '<input class="f-target" list="kwEntryNames" placeholder="目标词条名" value="' + esc(r.target) + '">'
    + '<select class="f-rel">' + RELATION_TYPES.map(x => '<option value="' + x.code + '"' + (r.type === x.code ? ' selected' : '') + '>' + x.code + ' · ' + x.label + '</option>').join('') + '</select>'
    + '<button class="kw-btn-sm danger" data-del-row>删除</button></div>';
}

function attrRowHtml(a) {
  return '<div class="kw-formrow">'
    + '<input class="f-attr" placeholder="属性名，如 生效状态" value="' + esc(a.attr) + '">'
    + '<input class="f-val" placeholder="属性值，如 已生效" value="' + esc(a.target) + '">'
    + '<button class="kw-btn-sm danger" data-del-row>删除</button></div>';
}


/* ==================== 蒸馏任务 ==================== */

const taskTimers = new Map();

function renderTasks() {
  const sec = document.getElementById('kwSection');
  sec.innerHTML =
    '<div class="kw-toolbar">'
    + '<span class="kw-muted">蒸馏任务由人工发起，不会自动重新生成；完成后词条以草稿写入，需校对发布。</span>'
    + '<button class="kw-btn" id="kwNewTask">新建蒸馏任务</button>'
    + '</div>'
    + '<div class="kw-tablewrap"><table class="kw-table"><thead><tr>'
    + '<th>任务</th><th style="width:150px">模型</th><th style="width:90px">范围</th>'
    + '<th style="width:190px">阶段</th><th style="width:120px">产出词条</th><th style="width:86px">状态</th>'
    + '<th style="width:140px">创建时间</th><th style="width:150px"></th>'
    + '</tr></thead><tbody>'
    + (state.tasks.slice().sort((a, b) => b.createTime.localeCompare(a.createTime)).map(t =>
      '<tr data-task-row="' + esc(t.id) + '">'
      + '<td><div class="kw-namecell"><strong>' + esc(t.name) + '</strong><small class="kw-muted">' + esc(t.id) + '</small></div></td>'
      + '<td class="kw-muted">' + esc(t.model.split('（')[0]) + '</td>'
      + '<td class="kw-muted">' + t.docs.length + ' 篇文档</td>'
      + '<td>' + stageCell(t) + '</td>'
      + '<td>' + (t.status === 'succeeded' ? t.entries + ' 条草稿' : t.status === 'running' ? '蒸馏中…' : '—') + '</td>'
      + '<td>' + taskChip(t.status) + '</td>'
      + '<td class="kw-muted">' + esc(t.createTime) + '</td>'
      + '<td><button class="kw-btn-sm" data-open-task="' + esc(t.id) + '">详情</button>'
      + (t.status === 'pending' || t.status === 'running'
        ? '<button class="kw-btn-sm danger" data-cancel-task="' + esc(t.id) + '">取消</button>' : '')
      + '</td></tr>').join('') || '<tr><td colspan="8" class="kw-empty">暂无蒸馏任务</td></tr>')
    + '</tbody></table></div>';
  bindRowOpen(sec);
  sec.querySelectorAll('[data-cancel-task]').forEach(b => b.onclick = () => cancelTask(b.dataset.cancelTask));
  sec.querySelector('#kwNewTask').onclick = openTaskForm;
}

function stageLabel(key, fallback) {
  const hit = STAGES.find(s => s[0] === key);
  return hit ? hit[1] : fallback;
}

function stageCell(t) {
  if (t.status === 'pending') return '<span class="kw-muted">等待调度</span>';
  if (t.status === 'canceled') return '<span class="kw-muted">已于 ' + esc(stageLabel(t.stage, '执行中')) + ' 阶段取消</span>';
  const idx = t.status === 'succeeded' ? STAGES.length - 1 : Math.max(0, STAGES.findIndex(s => s[0] === t.stage));
  const label = t.status === 'succeeded' ? '已完成' : (STAGES[idx] ? STAGES[idx][1] : '—');
  return '<div class="kw-prog"><i style="width:' + t.process + '%"></i></div><small>' + label + ' · ' + t.process + '%</small>';
}

function cancelTask(id) {
  const t = taskById(id);
  if (!t) return;
  confirmDialog('取消蒸馏任务？', '任务 ' + id + ' 将停止执行，已写入的草稿词条保留。', () => {
    taskTimers.get(id)?.stop();
    taskTimers.delete(id);
    t.status = 'canceled';
    t.finishTime = nowStr();
    save();
    toast('任务已取消');
  });
}

function openTaskForm() {
  const docs = enabledDocs();
  const d = dialog('新建蒸馏任务',
    '<label>任务名称<input id="kwTName" maxlength="60" value="增量蒸馏（' + esc(nowStr().slice(5, 10)) + '）"></label>'
    + '<h3>蒸馏范围</h3><p class="kw-muted">选择本知识库内参与蒸馏的已启用文档，任务按文档枚举与候选发现覆盖所选范围。</p>'
    + '<div class="kw-scopebox"><div class="kw-scope-grid">' + (docs.map(n =>
      '<label><input type="checkbox" value="' + esc(n) + '" checked> ' + esc(n) + '</label>').join('') || '<p class="kw-muted">暂无已启用文档</p>') + '</div></div>'
    + '<div class="kw-formgrid">'
    + '<label>候选词条上限<small>候选发现阶段截断</small><input id="kwTMax" type="number" min="1" max="50" value="12"></label>'
    + '<label>最少引用数<small>命中不足则跳过并标记</small><input id="kwTMin" type="number" min="1" max="10" value="2"></label>'
    + '<label>蒸馏模型<select id="kwTModel">' + MODELS.map(m => '<option>' + m + '</option>').join('') + '</select></label>'
    + '</div>'
    + '<div class="kw-note">管线流程：范围解析 → 文档枚举 → 候选发现 → 词条蒸馏 → 结果写回。完成后词条以草稿写入，需人工校对发布。</div>'
    + '<p class="kw-error" role="alert"></p>',
    '<button class="kw-btn ghost" id="kwSuggest">候选预览</button><button data-kw-close>取消</button><button class="kw-btn" id="kwCreateTask">创建任务</button>');
  d.querySelector('#kwSuggest').onclick = () => suggestPreview();
  d.querySelector('#kwCreateTask').onclick = () => {
    const name = d.querySelector('#kwTName').value.trim();
    const picked = [...d.querySelectorAll('.kw-scopebox input:checked')].map(c => c.value);
    if (!name) { d.querySelector('.kw-error').textContent = '请填写任务名称'; return; }
    if (!picked.length) { d.querySelector('.kw-error').textContent = '请至少选择一篇文档'; return; }
    const id = 'T' + nowStr().replace(/[- :]/g, '').slice(0, 12) + Math.floor(Math.random() * 90 + 10);
    const task = {
      id, name, docs: picked,
      maxTerms: Math.max(1, +d.querySelector('#kwTMax').value || 12),
      minEvidence: Math.max(1, +d.querySelector('#kwTMin').value || 2),
      model: d.querySelector('#kwTModel').value,
      status: 'pending', stage: null, process: 0, entries: 0,
      createdBy: '当前用户', createTime: nowStr(), finishTime: '', error: ''
    };
    state.tasks.unshift(task);
    state.meta.generated = true;
    d.close(); save(); toast('蒸馏任务已创建，等待调度');
    simulateTask(id);
  };
}

function suggestPreview() {
  const picks = POOL.slice(0, 6).map(([name, cat], i) => ({ name, cat, docs: 2 + (i % 3), score: 88 - i * 6 }));
  dialog('候选预览（不落库）',
    '<p class="kw-muted">候选预览为单次模型调用结果，仅用于确认候选方向，不会写入词条。</p>'
    + '<table class="kw-table"><thead><tr><th>候选词条</th><th>分类</th><th>覆盖文档数</th><th>重要性</th></tr></thead><tbody>'
    + picks.map(p => '<tr><td><strong>' + esc(p.name) + '</strong></td><td>' + esc(p.cat) + '</td><td>' + p.docs + ' 篇</td><td>' + p.score + '</td></tr>').join('')
    + '</tbody></table>',
    '<button data-kw-close>关闭</button>');
}

function simulateTask(id) {
  const t = taskById(id);
  if (!t) return;
  let stageIdx = 0;
  let process = 0;
  t.status = 'running';
  const timer = { stopped: false };
  timer.stop = () => { timer.stopped = true; clearInterval(timer.handle); };
  taskTimers.set(id, timer);
  timer.handle = setInterval(() => {
    if (timer.stopped) return;
    process = Math.min(100, process + 7 + Math.floor(Math.random() * 6));
    const stageSpan = 100 / STAGES.length;
    const idx = Math.min(STAGES.length - 1, Math.floor(process / stageSpan));
    if (idx !== stageIdx) {
      stageIdx = idx;
      t.stage = STAGES[idx][0];
      if (t.stage === 'term_distill') toast('候选发现完成，进入词条蒸馏');
    }
    t.process = process;
    if (process >= 100) {
      timer.stop();
      taskTimers.delete(id);
      t.stage = null;
      t.status = 'succeeded';
      t.finishTime = nowStr();
      t.entries = writeBack(t);
      save();
      toast('蒸馏完成，已写入 ' + t.entries + ' 条草稿词条');
      return;
    }
    persist(state);
    if (view === 'tasks' && !activeDrawer) renderTasks();
    if (activeDrawer && activeDrawer.kind === 'task' && activeDrawerId === id) openTaskDrawer(id, false);
  }, 700);
}

function writeBack(t) {
  const docs = enabledDocs();
  const anchor = liveEntries().find(e => e.status === 2) || { name: '' };
  let created = 0;
  for (const [name, cat] of POOL) {
    if (created >= t.maxTerms) break;
    if (liveEntries().some(e => e.name === name)) continue;
    const now = nowStr();
    state.entries.unshift({
      id: uid('we'), name, aliases: [], category: cat,
      summary: '由蒸馏任务 ' + t.id + ' 生成的草稿词条，需人工校对后发布。',
      content: '## 摘要说明\n本词条由蒸馏任务自动生成，正文内容需人工结合引用来源校对补充。\n\n## 引用要求\n- 保留来源文档章节路径\n- 校对原文引用与片段ID',
      references: Array.from({ length: Math.max(1, t.minEvidence) }, (_, refIdx) => {
        const docName = docs[(created + refIdx) % (docs.length || 1)] || '示例文档.docx';
        return {
          docName,
          breadcrumb: ['待校对', '章节待补充 ' + (refIdx + 1)],
          quote: '待校对：请结合原文核对引用内容与片段ID。',
          segmentId: 'seg-' + uid('')
        };
      }),
      status: 0, rejectReason: '', sourceTaskId: t.id, versionNo: 1,
      createdBy: t.createdBy, updatedBy: t.createdBy, createTime: now, updateTime: now,
      relations: created ? [{
        id: uid('r'), target: anchor.name, type: 'related', relation: '关联', state: 'pending'
      }] : [],
      attributes: [
        { id: uid('a'), attr: '候选状态', target: '待人工校对', state: 'pending' },
        { id: uid('a'), attr: '候选分类', target: cat, state: 'pending' }
      ],
      versions: [{ no: 1, time: now, by: t.createdBy, note: '蒸馏任务写入草稿', status: 0 }],
      deleted: false
    });
    created++;
  }
  return created;
}

function taskDrawerHtml(t) {
  const stages = STAGES.map(([key, label], i) => {
    const currentIdx = t.status === 'succeeded' ? STAGES.length : STAGES.findIndex(s => s[0] === t.stage);
    const cls = t.status === 'succeeded' || (t.status === 'running' && i < currentIdx) ? 'done'
      : (t.status === 'running' && i === currentIdx ? 'current' : 'pending');
    return '<div class="kw-stage ' + cls + '"><i></i><span>' + label + '</span></div>';
  }).join('');
  const produced = liveEntries().filter(e => e.sourceTaskId === t.id);
  return '<header class="kw-drawer-head"><div><h2>' + esc(t.name) + '</h2>' + taskChip(t.status) + '</div>'
    + '<button class="kw-btn-sm" data-kw-drawer-close>关闭</button></header>'
    + '<div class="kw-drawer-body">'
    + '<div class="kw-metas">'
    + '<span>任务ID：' + esc(t.id) + '</span>'
    + '<span>模型：' + esc(t.model) + '</span>'
    + '<span>候选上限：' + t.maxTerms + '</span>'
    + '<span>最少引用：' + t.minEvidence + '</span>'
    + '<span>发起人：' + esc(t.createdBy) + '</span>'
    + '<span>创建：' + esc(t.createTime) + '</span>'
    + (t.finishTime ? '<span>完成：' + esc(t.finishTime) + '</span>' : '')
    + '</div>'
    + '<h3>蒸馏范围（' + t.docs.length + ' 篇文档）</h3>'
    + '<div class="kw-docs">' + t.docs.map(n => '<span class="kw-chip">' + esc(n) + '</span>').join('') + '</div>'
    + '<h3>管线阶段</h3><div class="kw-timeline">' + stages + '</div>'
    + (t.status === 'running' ? '<div class="kw-prog"><i style="width:' + t.process + '%"></i></div><small class="kw-muted">' + t.process + '%</small>' : '')
    + (t.status === 'canceled' ? '<div class="kw-reject">任务已取消，已写入草稿保留。</div>' : '')
    + (t.error ? '<div class="kw-reject">' + esc(t.error) + '</div>' : '')
    + '<h3>产出词条（' + produced.length + '）</h3>'
    + (produced.map(e => '<button class="kw-rowitem" data-open-entry="' + esc(e.id) + '">'
      + '<div class="kw-rowitem-main"><strong>' + esc(e.name) + '</strong>' + statusChip(e.status) + '</div>'
      + '<small>' + esc(e.summary) + '</small></button>').join('') || '<p class="kw-muted">暂无产出</p>')
    + '</div>'
    + '<footer class="kw-drawer-foot">'
    + (t.status === 'pending' || t.status === 'running' ? '<button class="kw-btn danger" data-cancel="' + esc(t.id) + '">取消任务</button>' : '')
    + '<button class="kw-btn ghost" data-goto-entries>前往词条管理</button></footer>';
}

function openTaskDrawer(id, fresh = true) {
  const t = taskById(id);
  if (!t) return;
  if (fresh) { activeDrawer = drawer(); activeDrawer.kind = 'task'; }
  const d = activeDrawer;
  activeDrawerId = id;
  d.set(taskDrawerHtml(t));
  d.panel.querySelector('[data-kw-drawer-close]').onclick = d.close;
  d.panel.querySelectorAll('[data-open-entry]').forEach(b => b.onclick = () => openEntryDrawer(b.dataset.openEntry));
  const cancel = d.panel.querySelector('[data-cancel]');
  if (cancel) cancel.onclick = () => cancelTask(id);
  const goto = d.panel.querySelector('[data-goto-entries]');
  if (goto) goto.onclick = () => { d.close(); view = 'entries'; render(); };
}


function bindEntryDrawer(en, d) {
  d.panel.querySelector('[data-kw-drawer-close]').onclick = d.close;
  d.panel.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { en._tab = b.dataset.tab; refreshEntryDrawer(en); });
  d.panel.querySelectorAll('[data-act]').forEach(b => b.onclick = () => entryAct(en.id, b.dataset.act));
}

/* ==================== MCP 服务 ==================== */

function renderService() {
  const sec = document.getElementById('kwSection');
  const svc = state.service;
  const svcEndpoint = 'https://mcp.example.com/wiki/' + kbId;
  const cfg = JSON.stringify({
    mcpServers: {
      ['wiki-' + kbId]: {
        url: svcEndpoint,
        headers: { 'app-token': '{API密钥}' },
        'allowed-tools': ['wiki.search', 'wiki.get']
      }
    }
  }, null, 2);
  const svcCards = [
    ['服务标识', 'wiki-' + kbId],
    ['服务地址', svcEndpoint],
    ['鉴权方式', 'app-token（平台下发）'],
    ['数据范围', '当前知识库'],
    ['可见词条', '仅已发布词条'],
    ['调用权限', '只读，禁止修改']
  ];
  sec.innerHTML =
    '<section class="kw-panel">'
    + '<div class="kw-panel-h"><div><h3>MCP 服务</h3><p class="kw-muted">面向智能体提供当前知识库 Wiki 的只读检索与详情获取能力。</p></div>'
    + '<label class="kw-switch"><input type="checkbox" id="kwSvcOn" ' + (svc.enabled ? 'checked' : '') + '><span>' + (svc.enabled ? '已启用' : '已停用') + '</span></label></div>'
    + '<div class="kw-svc-state ' + (svc.enabled ? 'is-on' : 'is-off') + '">'
    + '<strong>' + (svc.enabled ? '服务已启用' : '服务已停用') + '</strong>'
    + '<span>' + (svc.enabled ? '智能体可以调用下方工具访问当前知识库 Wiki。' : '停用期间，智能体无法调用 Wiki 工具。') + '</span>'
    + '</div>'
    + '<div class="kw-svc-grid">'
    + svcCards.map(card => '<div class="kw-info"><small>' + esc(card[0]) + '</small><b>' + esc(card[1]) + '</b></div>').join('')
    + '</div>'
    + '</section>'
    + '<section class="kw-panel">'
    + '<div class="kw-panel-h"><h3>工具列表</h3><span class="kw-mini">2 个工具</span></div>'
    + '<div class="kw-tool-grid">'
    + '<article class="kw-tool-card"><header><strong>wiki.search</strong><span class="kw-mini">检索</span></header>'
    + '<p>按关键词与语义检索已发布词条，返回名称、别名、分类、摘要。</p>'
    + '<div class="kw-tool-meta"><span class="kw-mini">入参：检索词</span><span class="kw-mini">可选：返回数量</span></div></article>'
    + '<article class="kw-tool-card"><header><strong>wiki.get</strong><span class="kw-mini">详情</span></header>'
    + '<p>按词条 ID 获取详情，包含正文、引用溯源与关系边。</p>'
    + '<div class="kw-tool-meta"><span class="kw-mini">入参：词条 ID</span><span class="kw-mini">返回：完整详情</span></div></article>'
    + '</div>'
    + '</section>'
    + '<section class="kw-panel">'
    + '<details class="kw-collapse"><summary>连接配置（示意）<small>查看 MCP 客户端接入参数</small></summary>'
    + '<div class="kw-collapse-body"><pre class="kw-code" id="kwSvcCfg">' + esc(cfg) + '</pre>'
    + '<div class="kw-collapse-actions"><button class="kw-btn ghost" id="kwCopyCfg">复制连接配置</button></div></div></details>'
    + '<div class="kw-note">配置为原型示意，未接通真实 MCP 服务；实际部署时 URL 与密钥由平台下发。</div>'
    + '</section>';
  sec.querySelector('#kwSvcOn').onchange = e => {
    state.service.enabled = e.target.checked;
    persist(state);
    toast(e.target.checked ? 'MCP 服务已启用' : 'MCP 服务已停用');
    renderService();
  };
  sec.querySelector('#kwCopyCfg').onclick = () => {
    navigator.clipboard?.writeText(cfg).then(
      () => toast('已复制连接配置'),
      () => toast('复制失败，请手动选择文本复制'));
  };
}

/* ==================== 管理页入口 ==================== */

function wikiUrl(k, target, extra) {
  const u = new URL('knowledge-wiki.html', location.href);
  u.searchParams.set('project', k.projectId);
  u.searchParams.set('kb', k.id);
  if (target) u.searchParams.set('view', target);
  Object.entries(extra || {}).forEach(([key, value]) => u.searchParams.set(key, value));
  return u.href;
}

function wikiGenerated(k) {
  let wikiState = null;
  try { wikiState = JSON.parse(localStorage.getItem('knora:knowledge-wiki:v2:' + k.projectId + ':' + k.id)); } catch { wikiState = null; }
  return !!(wikiState?.meta?.generated
    || (Array.isArray(wikiState?.tasks) && wikiState.tasks.length > 0)
    || (Array.isArray(wikiState?.entries) && wikiState.entries.some(e => e && !e.deleted)));
}

function mount() {
  const head = document.querySelector('#detailPage .page-head');
  const kb = window.KnoraKnowledgeMcpContext?.current();
  if (!head || head.querySelector('[data-kw-actions]')) return;
  if (!kb) {
    if (!head.dataset.kwMountWatch) {
      head.dataset.kwMountWatch = '1';
      const watcher = new MutationObserver(() => {
        if (window.KnoraKnowledgeMcpContext?.current()) { watcher.disconnect(); mount(); }
      });
      watcher.observe(document.getElementById('detailPage'), { attributes: true });
    }
    return;
  }
  const generated = wikiGenerated(kb);
  const group = document.createElement('div');
  group.className = 'kw-entry-actions';
  group.setAttribute('data-kw-actions', '');
  group.innerHTML = '<button class="kw-btn" data-kw-go="home"' + (generated ? '' : ' data-kw-generate="1"') + '>'
    + (generated ? '查看 Wiki' : '生成 Wiki') + '</button>';
  const spacer = head.querySelector('.spacer');
  if (spacer) spacer.after(group); else head.append(group);
  group.addEventListener('click', e => {
    const b = e.target.closest('[data-kw-go]');
    if (!b) return;
    const k = window.KnoraKnowledgeMcpContext?.current();
    if (!k) return;
    const meta = { name: k.name, docNames: k.docNames || [], docStates: k.docStates || {} };
    try { localStorage.setItem('knora:knowledge-wiki:v2:meta:' + k.projectId + ':' + k.id, JSON.stringify(meta)); } catch { /* 忽略 */ }
    if (b.dataset.kwGenerate) location.href = wikiUrl(k, 'home', { createTask: '1' });
    else location.href = wikiUrl(k, b.dataset.kwGo);
  });
}

if (isReader) {
  document.title = 'Wiki · ' + kbMeta.name;
  render();
  if (params.get('createTask') === '1') setTimeout(openTaskForm, 50);
} else {
  mount();
}

})();




