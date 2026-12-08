(function () {
  'use strict';
  const B = window.KnoraDataSourceBridge;
  if (!B || document.body.dataset.page !== 'resources') return;
  const STORE = 'knora:source-table-descriptions:v1';
  const jobs = new Map(); // Only the active run is retained; no generation history.
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const keyFor = (source, table) => JSON.stringify([source.id, table]);
  function stored() { try { return JSON.parse(localStorage.getItem(STORE) || '{}'); } catch (_) { return {}; } }
  function persist(key, value) {
    const data = stored(); data[key] = value;
    try { localStorage.setItem(STORE, JSON.stringify(data)); return true; }
    catch (_) { return false; }
  }
  // Static-prototype fixture: the enterprise has a default model in the normal demo.
  // Set this key to an empty string to demonstrate the unconfigured enterprise state.
  // No model service is called, and no table samples leave the browser.
  function defaultModel() {
    const configured = localStorage.getItem('knora:system:default-model');
    return configured === null ? '系统默认大模型' : configured.trim();
  }
  function dialog(title, extraClass = '') {
    const d = document.createElement('dialog');
    d.className = 'dtai-dialog ' + extraClass;
    d.setAttribute('aria-label', title);
    d.innerHTML = '<header><h2>' + esc(title) + '</h2><button type="button" data-close aria-label="关闭">×</button></header><main></main><footer></footer>';
    d.querySelector('[data-close]').onclick = () => d.close();
    d.addEventListener('close', () => d.remove());
    document.body.append(d); d.showModal(); return d;
  }
  function grid(heads, rows) {
    return '<div class="dtai-scroll"><table><thead><tr>' + heads.map(h => '<th>' + h + '</th>').join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
  }
  function openDetail(source, tableKey) {
    const key = keyFor(source, tableKey), original = B.tableDetail(tableKey);
    const t = original.table, samples = original.samples;
    let meta = stored()[key] || {description:t.desc || '', fields:{}};
    let tab = 'preview', page = 1, expanded = true, visible = t.fields.map(f => f[1]);
    const d = dialog('资源详情', 'dtai-drawer'), main = d.querySelector('main');
    const label = f => meta.fields[f[1]] ?? f[0];
    const allowed = () => !window.KnoraDataSourceAccess || window.KnoraDataSourceAccess.allowed(source, 'edit');
    function save(next) {
      if (!allowed()) { announce('当前账号没有此数据源的管理权限。'); return false; }
      if (!persist(key, next)) { announce('保存失败，请检查浏览器本地存储后重试。'); return false; }
      meta = next; return true;
    }
    function announce(message) { const n = main.querySelector('[data-notice]'); if (n) n.textContent = message; }
    function updateAIStatus() {
      const button = main.querySelector('[data-ai]'), job = jobs.get(key);
      if (button) button.textContent = '✦ AI识别' + (job?.status === 'running' ? ' · 识别中' : job?.status === 'done' ? ' · 结果待确认' : '');
    }
    const jobStatus = event => { if (event.detail === key) updateAIStatus(); };
    document.addEventListener('dtai-job-ready', jobStatus);
    d.addEventListener('close', () => document.removeEventListener('dtai-job-ready', jobStatus));
    function render() {
      main.innerHTML = '<div class="dtai-title"><span class="dtai-table-icon">▦</span><h3>' + esc(t.english) + '</h3><button class="dtai-ai-button" data-ai>✦ AI识别</button></div>' +
        '<section class="dtai-description"><div><b>表描述</b><button class="dtai-link" data-edit-desc>编辑</button></div><p data-description>' + esc(meta.description || '暂无表描述') + '</p></section>' +
        '<div class="dtai-metadata" ' + (expanded ? '' : 'hidden') + '><span>所属数据源：<b>' + esc(source.name) + '</b></span><span>所属数据库：<b>' + esc(tableKey.split('.')[0]) + '</b></span><span>表类型：<b>' + esc(source.type) + '</b></span><span>授权字段/字段总数量：<b>' + t.fields.length + '/' + t.fields.length + '</b></span><span>数据量：<b>' + esc(t.rows || '—') + '</b></span><span>创建人：<b>' + esc(window.KnoraDataSourceAccess?.ownerName(source) || '陈宇') + '</b></span><span>创建时间：<b>' + esc(t.created || '—') + '</b></span><span>更新时间：<b>' + esc(meta.updated || t.updated || '—') + '</b></span></div>' +
        '<button class="dtai-link" data-expand>' + (expanded ? '收起 ▴' : '展开 ▾') + '</button><nav class="dtai-tabs"><button data-tab="preview" class="' + (tab === 'preview' ? 'active' : '') + '">数据预览</button><button data-tab="fields" class="' + (tab === 'fields' ? 'active' : '') + '">关联数据项</button></nav><div data-content></div><p class="dtai-notice" data-notice role="status"></p>';
      main.querySelector('[data-expand]').onclick = () => { expanded = !expanded; render(); };
      main.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { tab = b.dataset.tab; render(); });
      main.querySelector('[data-edit-desc]').onclick = editDescription;
      main.querySelector('[data-ai]').onclick = () => openAI({source, tableKey, key, t, samples, getMeta:() => meta, save, render, announce});
      content(); updateAIStatus();
    }
    function content() {
      const area = main.querySelector('[data-content]');
      if (tab === 'fields') {
        area.innerHTML = grid(['序号','字段中文名','字段英文名','字段类型','是否为空','主键','是否索引','索引类型'], t.fields.map((f, i) => '<tr><td>' + (i + 1) + '</td><td><span>' + esc(label(f)) + '</span><button class="dtai-link dtai-edit-field" data-field="' + i + '" aria-label="编辑' + esc(f[1]) + '中文名">✎</button></td><td>' + esc(f[1]) + '</td><td>' + esc(f[2]) + '</td><td>' + (f[3] === '是' ? '否' : '是') + '</td><td>' + esc(f[4]) + '</td><td>' + esc(f[5]) + '</td><td>' + esc(f[6]) + '</td></tr>').join('')) + '<p class="dtai-muted">共 ' + t.fields.length + ' 个字段 · 字段中文名即字段描述，可单独编辑。</p>';
        area.querySelectorAll('[data-field]').forEach(b => b.onclick = () => editField(Number(b.dataset.field)));
      } else {
        const fields = t.fields.filter(f => visible.includes(f[1]));
        area.innerHTML = '<div class="dtai-toolbar"><span class="dtai-muted">样例数据</span><button data-field-settings>⚙ 字段设置</button><button class="primary" data-refresh>获取最新数据</button></div>' + grid(['序号', ...fields.map(f => esc(f[1]))], samples.slice((page-1)*10, page*10).map((r, i) => '<tr><td>' + ((page-1)*10+i+1) + '</td>' + fields.map(f => '<td>' + esc(r[f[1]]) + '</td>').join('') + '</tr>').join('')) + '<div class="dtai-pagination">第 ' + page + '/' + Math.ceil(samples.length/10) + ' 页，共 ' + samples.length + ' 条记录 <button data-prev ' + (page === 1 ? 'disabled' : '') + '>‹</button><b>' + page + '</b><button data-next ' + (page*10 >= samples.length ? 'disabled' : '') + '>›</button><span>10 条/页</span></div>';
        area.querySelector('[data-prev]').onclick = () => { page--; content(); };
        area.querySelector('[data-next]').onclick = () => { page++; content(); };
        area.querySelector('[data-refresh]').onclick = () => { page = 1; content(); announce('已获取最新样例数据'); };
        area.querySelector('[data-field-settings]').onclick = fieldSettings;
      }
    }
    function editDescription() {
      const section = main.querySelector('.dtai-description');
      section.innerHTML = '<b>表描述</b><textarea aria-label="表描述" rows="3" maxlength="500">' + esc(meta.description) + '</textarea><div class="dtai-inline-actions"><button data-cancel>取消</button><button class="primary" data-save>保存</button></div>';
      section.querySelector('[data-cancel]').onclick = render;
      section.querySelector('[data-save]').onclick = () => { if (save({...meta, description:section.querySelector('textarea').value.trim(), updated:stamp()})) { render(); announce('表描述已保存'); } };
      section.querySelector('textarea').focus();
    }
    function editField(index) {
      const f = t.fields[index], edit = dialog('编辑字段中文名', 'dtai-small');
      edit.querySelector('main').innerHTML = '<p class="dtai-muted">字段英文名：' + esc(f[1]) + '</p><label>字段中文名（字段描述）<input data-value maxlength="200" value="' + esc(label(f)) + '"></label><p role="alert" class="dtai-error"></p>';
      edit.querySelector('footer').innerHTML = '<button data-cancel>取消</button><button class="primary" data-save>保存</button>';
      edit.querySelector('[data-cancel]').onclick = () => edit.close();
      edit.querySelector('[data-save]').onclick = () => {
        const value = edit.querySelector('input').value.trim();
        if (!value) { edit.querySelector('[role=alert]').textContent = '请输入字段中文名'; return; }
        if (save({...meta, fields:{...meta.fields, [f[1]]:value}, updated:stamp()})) { edit.close(); render(); announce('字段中文名已保存'); }
      };
    }
    function fieldSettings() {
      const settings = dialog('字段设置', 'dtai-small');
      settings.querySelector('main').innerHTML = '<p class="dtai-muted">选择数据预览中显示的字段</p>' + t.fields.map(f => '<label class="dtai-field-choice"><input type="checkbox" value="' + esc(f[1]) + '" ' + (visible.includes(f[1]) ? 'checked' : '') + '> ' + esc(label(f)) + ' <small>' + esc(f[1]) + '</small></label>').join('') + '<p role="alert" class="dtai-error"></p>';
      settings.querySelector('footer').innerHTML = '<button data-cancel>取消</button><button class="primary" data-save>确定</button>';
      settings.querySelector('[data-cancel]').onclick = () => settings.close();
      settings.querySelector('[data-save]').onclick = () => { const chosen = [...settings.querySelectorAll('input:checked')].map(c => c.value); if (!chosen.length) { settings.querySelector('[role=alert]').textContent = '请至少选择一个字段'; return; } visible = chosen; settings.close(); content(); };
    }
    d.querySelector('footer').remove(); render();
  }
  const stamp = () => new Date().toLocaleString('sv-SE', {timeZone:'Asia/Shanghai'});
  const tableDescriptions = {
    customer_profile:'记录客户的统一业务画像，用于客户分层管理与经营分析。',
    customer_contact:'维护客户的联系资料，为客户沟通与业务触达提供依据。',
    customer_tag_daily:'保存客户标签的每日快照，用于观察客户特征及其变化。',
    customer_risk_signal:'记录客户经营过程中产生的风险信号，用于风险识别与跟踪。',
    sales_order_detail:'记录销售订单的业务明细，用于销售统计与订单追踪。',
    order_delivery_status:'记录订单履约进度，用于跟踪订单从生产到交付的执行情况。',
    channel_performance_daily:'汇总渠道每日经营表现，用于渠道绩效分析。',
    product_sales_summary:'汇总产品经营表现，用于产品销售分析与经营决策。',
    supplier_master:'维护供应商的统一基础档案，用于供应商准入与合作管理。',
    purchase_order_detail:'记录采购订单的业务明细，用于采购执行与物料需求跟踪。',
    material_inventory:'记录物料库存快照，用于库存查询与供应保障。',
    delivery_risk_event:'记录交付过程中的风险事件，用于交付风险跟踪与处置。'
  };
  const fieldDescriptions = {
    customer_id:'客户的唯一业务编号', customer_name:'客户的业务名称', customer_level:'客户所属的经营分层等级', region_name:'客户所属业务区域的名称', last_active_at:'客户最近一次业务活跃的时间',
    contact_name:'客户联系人的姓名', mobile_masked:'脱敏后的联系电话', tag_code:'客户标签的标识编码', tag_value:'客户标签对应的取值', data_date:'本条记录所属的业务日期', signal_id:'风险信号的唯一编号', risk_type:'风险信号所属的业务类型', risk_score:'用于衡量客户风险程度的分值',
    order_id:'销售订单的业务编号', product_id:'产品的业务标识编码', order_amount:'当前销售订单对应的金额', created_at:'本条业务记录的创建时间', delivery_status:'订单当前所处的履约状态', updated_at:'本条业务记录最近一次更新的时间', channel_id:'销售渠道的标识编码', sales_amount:'当前统计周期内的销售金额', revenue:'产品在统计周期内的销售收入',
    supplier_id:'供应商的业务标识编码', supplier_name:'供应商登记的业务名称', access_status:'供应商当前的准入状态', purchase_order_id:'采购订单的业务编号', material_id:'物料的业务标识编码', quantity:'当前采购明细对应的采购数量', warehouse_id:'库存所属仓库的标识编码', available_qty:'当前可用于业务分配的库存数量', event_id:'风险事件的唯一编号', risk_level:'交付风险事件的严重程度', id:'本条业务记录的标识编号', name:'当前业务对象的名称', status:'当前业务记录的状态'
  };
  function openAI(ctx) {
    const {key, t, source, tableKey} = ctx;
    const d = dialog('AI识别 · 数据探查与描述生成', 'dtai-ai'), main = d.querySelector('main'), footer = d.querySelector('footer');
    let job = jobs.get(key) || {status:'scope', scopes:new Set(['table','fields'])};
    const error = message => { const n = main.querySelector('[role=alert]'); if (n) n.textContent = message; };
    function render() {
      main.innerHTML = '<div class="dtai-context">▦ ' + esc(t.english) + '<small>' + esc(source.name + ' / ' + tableKey.split('.')[0]) + '</small></div>';
      if (job.status === 'scope') {
        main.innerHTML += '<div class="dtai-explanation"><b>生成说明</b><p>使用系统配置的默认大模型，抽样 10–20 条数据进行探查，生成表描述和字段描述（中文名）。每项描述控制在 1–2 句，仅描述业务含义，不包含思考过程或数据质量评估；表描述不展开具体字段的数据内容。</p></div><h3>请选择生成范围</h3><div class="dtai-scope"><label><input type="checkbox" value="table" checked><span><b>表描述</b><small>说明整张表的业务含义</small></span></label><label><input type="checkbox" value="fields" checked><span><b>字段描述</b><small>生成字段中文名的描述</small></span></label></div><p class="dtai-muted">生成结果经您勾选确认后才会应用，不会自动覆盖原描述。</p><p class="dtai-error" role="alert"></p>';
        footer.innerHTML = '<button data-cancel>取消</button><button class="primary" data-start>确认并开始生成</button>';
        footer.querySelector('[data-cancel]').onclick = () => d.close();
        footer.querySelector('[data-start]').onclick = start;
      } else if (job.status === 'running') {
        main.innerHTML += '<div class="dtai-working" role="status"><span class="dtai-spinner"></span><h3>识别中…</h3><p>正在使用系统默认大模型探查 ' + job.sampleCount + ' 条样例数据并生成描述。</p><p class="dtai-muted">可关闭弹窗，识别将在当前页面继续。再次点击“AI识别”可查看进度与结果。</p></div>';
        footer.innerHTML = '<button data-hide>关闭弹窗</button>'; footer.querySelector('[data-hide]').onclick = () => d.close();
      } else {
        main.innerHTML += '<div class="dtai-result-head"><span class="dtai-success">✓ 识别完成</span><span class="dtai-muted">勾选需要应用的描述，未选择的内容保持不变。</span></div>' + grid(['<input type="checkbox" data-all aria-label="全选生成结果">','生成对象','原描述 / 原中文名','生成后的描述 / 中文名'], job.results.map((r, i) => '<tr><td><input type="checkbox" data-result="' + i + '" aria-label="应用' + esc(r.label) + '" ' + (r.selected ? 'checked' : '') + '></td><td><b>' + esc(r.label) + '</b><small>' + esc(r.field || t.english) + '</small></td><td class="dtai-before">' + esc(r.before || '未填写') + '</td><td class="dtai-after">' + esc(r.after) + '</td></tr>').join('')) + '<p class="dtai-error" role="alert"></p>';
        footer.innerHTML = '<span data-count></span><button data-discard>取消</button><button class="primary" data-apply>应用所选结果</button>';
        const sync = () => { const count = job.results.filter(r => r.selected).length, all = main.querySelector('[data-all]'); all.checked = count === job.results.length; all.indeterminate = count > 0 && count < job.results.length; footer.querySelector('[data-count]').textContent = '已选择 ' + count + ' / ' + job.results.length + ' 项'; footer.querySelector('[data-apply]').disabled = !count; };
        main.querySelector('[data-all]').onchange = e => { job.results.forEach(r => r.selected = e.target.checked); render(); };
        main.querySelectorAll('[data-result]').forEach(c => c.onchange = () => { job.results[Number(c.dataset.result)].selected = c.checked; sync(); });
        footer.querySelector('[data-discard]').onclick = () => { jobs.delete(key); d.close(); };
        footer.querySelector('[data-apply]').onclick = () => {
          const current = ctx.getMeta(), next = {...current, fields:{...current.fields}, updated:stamp()};
          job.results.filter(r => r.selected).forEach(r => { if (r.field) next.fields[r.field] = r.after; else next.description = r.after; });
          if (!ctx.save(next)) { error('无法应用，请检查数据源管理权限和本地存储后重试。'); return; }
          jobs.delete(key); d.close(); ctx.render(); ctx.announce('已应用所选描述，未选择的内容保持不变。');
        }; sync();
      }
    }
    function start() {
      const scopes = [...main.querySelectorAll('.dtai-scope input:checked')].map(c => c.value);
      if (!scopes.length) { error('请至少选择表描述或字段描述'); return; }
      if (!defaultModel()) { error('企业尚未配置默认大模型，请联系管理员先在系统模型配置中设置默认大模型，再进行识别。'); return; }
      const before = structuredClone(ctx.getMeta());
      job = {status:'running', scopes, sampleCount:Math.min(20, ctx.samples.length), results:[]}; jobs.set(key, job); render();
      document.dispatchEvent(new CustomEvent('dtai-job-ready', {detail:key}));
      setTimeout(() => {
        // Simulated output, based on this prototype's existing table/field semantics.
        if (scopes.includes('table')) job.results.push({label:'表描述', before:before.description, after:tableDescriptions[t.english] || '记录' + t.name + '相关的业务信息，用于业务查询与管理。', selected:true});
        if (scopes.includes('fields')) t.fields.forEach(f => job.results.push({label:'字段描述', field:f[1], before:before.fields[f[1]] ?? f[0], after:fieldDescriptions[f[1]] || f[0], selected:true}));
        job.status = 'done'; document.dispatchEvent(new CustomEvent('dtai-job-ready', {detail:key}));
      }, 1800);
    }
    const refresh = event => { if (event.detail === key) { job = jobs.get(key); if (job) render(); } };
    document.addEventListener('dtai-job-ready', refresh);
    d.addEventListener('close', () => {
      document.removeEventListener('dtai-job-ready', refresh);
      // Closing a displayed result discards it; the next click starts a new run.
      // Closing during generation retains the pending job so it can be reopened.
      if (job.status === 'done' && jobs.get(key) === job) jobs.delete(key);
      document.dispatchEvent(new CustomEvent('dtai-job-ready', {detail:key}));
    });
    render();
  }
  document.addEventListener('click', event => {
    const trigger = event.target.closest('[data-ds-table-detail]');
    if (!trigger || !trigger.closest('.ds-manager .st-source-detail')) return;
    const source = B.sources().find(s => s.id === trigger.dataset.dsSource);
    if (source) openDetail(source, trigger.dataset.dsTableDetail);
  });
})();
