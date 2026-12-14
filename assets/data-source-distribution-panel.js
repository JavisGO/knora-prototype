(function () {
  'use strict';
  if (document.body.dataset.page !== 'resources') return;

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function splitTableKey(key) {
    const parts = String(key || '').split('.');
    return {
      schema: parts.length > 1 ? parts[0] : 'default',
      name: parts.length > 1 ? parts.slice(1).join('.') : parts[0]
    };
  }

  function ensureSyncedTables(source) {
    const keys = new Set(source._syncedTables || []);
    (source.assignments || []).forEach(r => { if (r && r.table) keys.add(r.table); });
    (source.pendingAssignments || []).forEach(r => { if (r && r.table) keys.add(r.table); });
    source._syncedTables = Array.from(keys);
    return source._syncedTables;
  }

  function getTableRecords(source, tableKey) {
    const active = new Map();
    const pending = new Map();
    (source.assignments || []).forEach(rec => {
      if (rec.table !== tableKey) return;
      (rec.spaces || []).forEach(sp => {
        active.set(sp, { fields: rec.fields || null, time: rec.time || '—' });
      });
    });
    (source.pendingAssignments || []).forEach(rec => {
      if (rec.table !== tableKey) return;
      (rec.spaces || []).forEach(sp => {
        if (!active.has(sp)) {
          pending.set(sp, { fields: rec.fields || null, time: rec.time || '—' });
        }
      });
    });
    return { active, pending };
  }

  function kindLabel(kind) {
    if (kind === 'enterprise') return '企业空间';
    if (kind === 'personal') return '个人空间';
    return '部门空间';
  }

  function mount(host, manager, source) {
    const B = window.KnoraDataSourceBridge;
    if (!B || !host || !source) return;

    host.classList.add('dsdp-host');
    const syncedKeys = ensureSyncedTables(source);

    const state = {
      activeTable: (source._lastActiveTable && syncedKeys.includes(source._lastActiveTable)) ? source._lastActiveTable : (syncedKeys[0] || null),
      checkedTables: new Set(),
      statusFilter: 'all', // all | assigned | unassigned
      tableSearch: '',
      deptFilter: '',
      spaceActions: new Map(), // spaceName -> 'add' | 'revoke'
      spaceSearch: '',
      tableFields: {}, // tableKey -> string[] | null
      approvalExpanded: false,
      diffDrawerOpen: false,
      helpOpen: false,
      confirmRemoveSpace: null
    };

    host.innerHTML = `
      <div class="dsdp-workbench">
        <div class="dsdp-mid">
          <div class="dsdp-mid-head">
            <h3 class="dsdp-mid-title">已同步数据表（<span data-dsdp-total>0</span>）</h3>
            <div class="dsdp-seg-tabs" data-dsdp-tabs>
              <button type="button" class="dsdp-seg-tab active" data-filter="all">全部 <span data-cnt-all>0</span></button>
              <button type="button" class="dsdp-seg-tab" data-filter="assigned">已分配 <span data-cnt-assigned>0</span></button>
              <button type="button" class="dsdp-seg-tab" data-filter="unassigned">未分配 <span data-cnt-unassigned>0</span></button>
            </div>
          </div>
          <div class="dsdp-mid-filters">
            <div class="dsdp-input-wrap">
              <span class="dsdp-input-icon">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
              </span>
              <input class="dsdp-input" data-dsdp-table-search placeholder="搜索库名或表名" />
            </div>
            <select class="dsdp-select" data-dsdp-dept-filter title="按已分配到的目标空间筛选"></select>
          </div>
          <div class="dsdp-batch-bar hidden" data-dsdp-batch-bar>
            <span>已勾选 <strong data-dsdp-checked-count>0</strong> 张表 · 右侧已进入「编辑授权」</span>
            <button type="button" class="dsdp-link" data-dsdp-clear-checks>清空选择</button>
          </div>
          <div class="dsdp-table-wrap">
            <table class="dsdp-table">
              <thead>
                <tr>
                  <th class="dsdp-cb-cell"><input type="checkbox" data-dsdp-check-all title="全选当前列表进行授权" /></th>
                  <th>数据表</th>
                  <th style="width: 24%;">所属库</th>
                  <th style="width: 76px; text-align: right;">操作</th>
                </tr>
              </thead>
              <tbody data-dsdp-tbody></tbody>
            </table>
          </div>
        </div>
        <div class="dsdp-right" data-dsdp-right></div>
      </div>
    `;

    const allSpaces = () => B.spaces ? B.spaces() : [];

    function renderDeptFilterOptions() {
      const sel = host.querySelector('[data-dsdp-dept-filter]');
      const cur = state.deptFilter;
      sel.innerHTML = '<option value="">已分配部门：全部</option>' +
        allSpaces().map(sp => `<option value="${esc(sp.name)}" ${sp.name === cur ? 'selected' : ''}>${esc(sp.name)}</option>`).join('');
    }

    function getFilteredKeys() {
      const keys = ensureSyncedTables(source);
      const q = state.tableSearch.trim().toLowerCase();
      return keys.filter(key => {
        const rec = getTableRecords(source, key);
        const isAssigned = rec.active.size > 0 || rec.pending.size > 0;
        if (state.statusFilter === 'assigned' && !isAssigned) return false;
        if (state.statusFilter === 'unassigned' && isAssigned) return false;
        if (q && !key.toLowerCase().includes(q)) return false;
        if (state.deptFilter) {
          if (!rec.active.has(state.deptFilter) && !rec.pending.has(state.deptFilter)) return false;
        }
        return true;
      });
    }

    function renderTableList() {
      const keys = ensureSyncedTables(source);
      let assignedCnt = 0;
      keys.forEach(k => {
        const r = getTableRecords(source, k);
        if (r.active.size > 0 || r.pending.size > 0) assignedCnt++;
      });
      host.querySelector('[data-dsdp-total]').textContent = keys.length;
      host.querySelector('[data-cnt-all]').textContent = keys.length;
      host.querySelector('[data-cnt-assigned]').textContent = assignedCnt;
      host.querySelector('[data-cnt-unassigned]').textContent = keys.length - assignedCnt;

      host.querySelectorAll('[data-dsdp-tabs] .dsdp-seg-tab').forEach(btn => {
        btn.classList.toggle('active', btn.dataset.filter === state.statusFilter);
      });

      const rows = getFilteredKeys();
      const batchBar = host.querySelector('[data-dsdp-batch-bar]');
      if (state.checkedTables.size > 0) {
        batchBar.classList.remove('hidden');
        host.querySelector('[data-dsdp-checked-count]').textContent = state.checkedTables.size;
      } else {
        batchBar.classList.add('hidden');
      }

      const checkAll = host.querySelector('[data-dsdp-check-all]');
      checkAll.checked = rows.length > 0 && rows.every(k => state.checkedTables.has(k));
      checkAll.indeterminate = rows.some(k => state.checkedTables.has(k)) && !checkAll.checked;

      const tbody = host.querySelector('[data-dsdp-tbody]');
      if (!rows.length) {
        tbody.innerHTML = '<tr><td colspan="4" class="dsdp-empty">暂无符合条件的已同步数据表</td></tr>';
        return;
      }

      if (!state.activeTable || !keys.includes(state.activeTable)) {
        state.activeTable = rows[0];
      }

      tbody.innerHTML = rows.map(key => {
        const info = splitTableKey(key);
        const rec = getTableRecords(source, key);
        const isAssigned = rec.active.size > 0 || rec.pending.size > 0;
        const isChecked = state.checkedTables.has(key);
        const isActive = state.checkedTables.size === 0 && state.activeTable === key;
        return `
          <tr class="${isActive ? 'row-active' : ''} ${isChecked ? 'row-checked' : ''}" data-dsdp-row="${esc(key)}">
            <td class="dsdp-cb-cell"><input type="checkbox" data-dsdp-row-cb="${esc(key)}" ${isChecked ? 'checked' : ''} /></td>
            <td>
              <div class="dsdp-tbl-cell">
                <svg class="dsdp-tbl-icon" style="color:${isAssigned ? '#16a34a' : '#94a3b8'};" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>
                <span class="dsdp-tbl-name" title="${esc(info.name)}">${esc(info.name)}</span>
              </div>
            </td>
            <td><span class="dsdp-schema" title="${esc(info.schema)}">${esc(info.schema)}</span></td>
            <td style="text-align:right;white-space:nowrap;">
              <button type="button" class="dsdp-link" data-ds-table-detail="${esc(key)}" data-ds-source="${esc(source.id)}">资源详情</button>
            </td>
          </tr>
        `;
      }).join('');

      tbody.querySelectorAll('tr[data-dsdp-row]').forEach(tr => {
        tr.addEventListener('click', e => {
          if (e.target.closest('.dsdp-cb-cell') || e.target.closest('[data-ds-table-detail]')) return;
          const key = tr.dataset.dsdpRow;
          if (state.checkedTables.size > 0) {
            state.checkedTables.clear();
            state.spaceActions.clear();
            state.approvalExpanded = false;
            state.diffDrawerOpen = false;
            state.helpOpen = false;
          }
          state.activeTable = key;
          source._lastActiveTable = key;
          state.confirmRemoveSpace = null;
          renderAll();
        });
      });

      tbody.querySelectorAll('[data-dsdp-row-cb]').forEach(cb => {
        cb.addEventListener('change', e => {
          e.stopPropagation();
          const key = cb.dataset.dsdpRowCb;
          if (cb.checked) state.checkedTables.add(key);
          else state.checkedTables.delete(key);
          // 清理对新表集合不再适用的空间变更项
          pruneSpaceActions();
          state.confirmRemoveSpace = null;
          if (state.checkedTables.size === 0) {
            state.spaceActions.clear();
            state.approvalExpanded = false;
            state.diffDrawerOpen = false;
            state.helpOpen = false;
          }
          renderTableList();
          renderRightPane();
        });
      });
    }

    function renderFieldPreview(tableKey, fieldKeys, maxPills) {
      const limit = maxPills || 4;
      const allFields = B.tableFields ? B.tableFields(tableKey) : [];
      const isSubset = Array.isArray(fieldKeys) && fieldKeys.length > 0 && fieldKeys.length < allFields.length;
      if (!isSubset) {
        return `<div class="dsdp-field-preview"><span class="dsdp-field-scope-tag">全部字段 (${allFields.length})</span></div>`;
      }
      const shownFields = fieldKeys.map(k => allFields.find(f => f.key === k) || { label: k, key: k, type: '' });
      const scopeTag = `<span class="dsdp-field-scope-tag subset">指定字段 ${shownFields.length}/${allFields.length}</span>`;
      const pills = shownFields.slice(0, limit).map(f =>
        `<span class="dsdp-field-pill" title="${esc(f.label)} (${esc(f.key)}${f.type ? ' · ' + f.type : ''})">${esc(f.label)}</span>`
      ).join('');
      const more = shownFields.length > limit
        ? `<span class="dsdp-field-more">+${shownFields.length - limit}</span>`
        : '';
      return `<div class="dsdp-field-preview">${scopeTag}${pills}${more}</div>`;
    }

    function getSpaceOccupancy(spaceName, selectedTables) {
      let activeCnt = 0;
      let pendingCnt = 0;
      selectedTables.forEach(key => {
        const rec = getTableRecords(source, key);
        if (rec.active.has(spaceName)) activeCnt++;
        else if (rec.pending.has(spaceName)) pendingCnt++;
      });
      return {
        activeCnt,
        pendingCnt,
        occupiedCnt: activeCnt + pendingCnt,
        total: selectedTables.length
      };
    }

    // 字段范围描述：fields 为 null / 空 / 等于全部时视为全部字段
    function describeFieldScope(fields, allFields) {
      const isSubset = Array.isArray(fields) && fields.length > 0 && fields.length < allFields.length;
      if (!isSubset) return { isSubset: false, fields: null, ratioText: '', scopeText: '全部字段', namesText: '' };
      const namesText = fields.map(k => {
        const f = allFields.find(x => x.key === k);
        return f ? f.label : k;
      }).join('、');
      return {
        isSubset: true,
        fields,
        ratioText: `${fields.length}/${allFields.length}`,
        scopeText: `指定字段 (${fields.length}/${allFields.length})${namesText ? '：' + namesText : ''}`,
        namesText
      };
    }

    // 状态圆点标签（查看态 / 单表编辑态用）：● 已生效 / ● 审批中 + 字段分数角标
    // 点击只读查看该空间被授权的具体字段，不影响复选框
    function renderStatusChipHtml(tableKey, spaceName, kind, rec) {
      const r = kind === 'pending' ? rec.pending.get(spaceName) : rec.active.get(spaceName);
      const allFields = B.tableFields ? (B.tableFields(tableKey) || []) : [];
      const d = describeFieldScope(r ? r.fields : null, allFields);
      const statusText = kind === 'pending' ? '审批中' : '已生效';
      const title = kind === 'pending'
        ? `${statusText} · ${d.scopeText}（审批中锁定，请前往「我的审批」处理）`
        : `${statusText} · ${d.scopeText}`;
      return `<button type="button" class="dsdp-assigned-tbl-chip ${kind}" title="${esc(title)}" data-dsdp-inspect-table="${esc(tableKey)}" data-dsdp-inspect-space="${esc(spaceName)}" data-dsdp-inspect-kind="${kind}">${statusText}${d.ratioText ? `<span class="dsdp-tbl-field-ratio">${esc(d.ratioText)}</span>` : ''}</button>`;
    }

    // 多表模式：第二列「已分配表（勾选范围内）」轻量标签（仅展示已生效 / 审批中，不展示未分配）
    // 点击表名标签可只读查看该部门被授权的具体字段
    function renderAssignedChipsHtml(spaceName, selectedTables) {
      const chips = [];
      selectedTables.forEach(key => {
        const rec = getTableRecords(source, key);
        const info = splitTableKey(key);
        const allFields = B.tableFields ? (B.tableFields(key) || []) : [];
        if (rec.active.has(spaceName)) {
          const d = describeFieldScope(rec.active.get(spaceName).fields, allFields);
          chips.push({
            status: 'active', name: info.name, key, fields: d.fields, ratioText: d.ratioText,
            title: `${info.name} · 已生效 · ${d.scopeText}`
          });
        } else if (rec.pending.has(spaceName)) {
          const d = describeFieldScope(rec.pending.get(spaceName).fields, allFields);
          chips.push({
            status: 'pending', name: info.name, key, fields: d.fields, ratioText: d.ratioText,
            title: `${info.name} · 审批中 · ${d.scopeText}（审批中锁定，请前往「我的审批」处理）`
          });
        }
      });
      if (!chips.length) {
        return '<span class="dsdp-assigned-none" title="勾选范围内该部门暂无已生效或审批中的表">—</span>';
      }
      const limit = 3;
      let html = chips.slice(0, limit).map(c =>
        `<button type="button" class="dsdp-assigned-tbl-chip ${c.status}" title="${esc(c.title)}" data-dsdp-inspect-table="${esc(c.key)}" data-dsdp-inspect-space="${esc(spaceName)}" data-dsdp-inspect-kind="${c.status}">${esc(c.name)}${c.ratioText ? `<span class="dsdp-tbl-field-ratio">${esc(c.ratioText)}</span>` : ''}</button>`
      ).join('');
      if (chips.length > limit) {
        const rest = chips.slice(limit).map(c => `${c.name} · ${c.status === 'active' ? '已生效' : '审批中'}`).join('、');
        html += `<span class="dsdp-assigned-tbl-chip more" title="${esc(rest)}">+${chips.length - limit}</span>`;
      }
      return html;
    }

    function pruneSpaceActions() {
      const selectedTables = Array.from(state.checkedTables);
      if (!selectedTables.length) {
        state.spaceActions.clear();
        return;
      }
      Array.from(state.spaceActions.entries()).forEach(([sp, action]) => {
        const occ = getSpaceOccupancy(sp, selectedTables);
        if (occ.pendingCnt > 0) {
          state.spaceActions.delete(sp);
        } else if (action === 'add' && occ.activeCnt === occ.total) {
          state.spaceActions.delete(sp);
        } else if (action === 'revoke' && occ.activeCnt === 0) {
          state.spaceActions.delete(sp);
        }
      });
    }

    function renderApprovalList(spaceNames) {
      return spaceNames.map(sp => {
        const approvers = B.approvalRule ? B.approvalRule(sp) : ['目标空间管理员'];
        const steps = approvers.map((a, idx) =>
          `${idx > 0 ? '<span class="dsdp-step-arrow">→</span>' : ''}<span class="dsdp-step-node">${esc(a)}</span>`
        ).join('');
        return `
          <div class="dsdp-approval-item">
            <div class="dsdp-approval-dept">${esc(B.spacePath ? B.spacePath(sp) : sp)}</div>
            <div class="dsdp-approval-steps">${steps}</div>
          </div>
        `;
      }).join('');
    }

    function renderRightPane() {
      const right = host.querySelector('[data-dsdp-right]');
      const spaces = allSpaces();

      // 授权态（勾选 1~N 张表，或从查看态点「编辑授权」）
      if (state.checkedTables.size > 0) {
        const selectedTables = Array.from(state.checkedTables);
        const isMulti = selectedTables.length > 1;
        const singleInfo = splitTableKey(selectedTables[0]);
        const addedSpaces = [];
        const revokedSpaces = [];
        state.spaceActions.forEach((act, sp) => {
          if (act === 'add') addedSpaces.push(sp);
          else if (act === 'revoke') revokedSpaces.push(sp);
        });
        const hasChanges = addedSpaces.length > 0 || revokedSpaces.length > 0;
        if (!hasChanges) state.diffDrawerOpen = false;

        const q = state.spaceSearch.trim().toLowerCase();
        const visibleSpaces = spaces.filter(sp => !q || sp.name.toLowerCase().includes(q));

        const singleTableKey = selectedTables[0];
        const singleTableRec = !isMulti ? getTableRecords(source, singleTableKey) : null;

        const treeRowsHtml = visibleSpaces.map(sp => {
          const occ = getSpaceOccupancy(sp.name, selectedTables);
          const locked = occ.pendingCnt > 0;
          const action = state.spaceActions.get(sp.name);
          const indent = (sp.level || 0) * 16;

          let checked = false;
          let indeterminate = false;
          let rightHtml = '';

          if (locked) {
            checked = true;
            // 审批中锁定：橙点标签（悬停看字段名，点击只读查看字段）
            rightHtml = isMulti
              ? renderAssignedChipsHtml(sp.name, selectedTables)
              : renderStatusChipHtml(singleTableKey, sp.name, 'pending', singleTableRec);
          } else if (action === 'add') {
            checked = true;
            const addCnt = occ.total - occ.activeCnt;
            rightHtml = isMulti
              ? `${renderAssignedChipsHtml(sp.name, selectedTables)}<span class="dsdp-diff-add">+ 新增${occ.activeCnt > 0 ? ` (${addCnt}表)` : ''}</span>`
              : `<span class="dsdp-diff-add">+ 新增</span>`;
          } else if (action === 'revoke') {
            checked = false;
            rightHtml = isMulti
              ? `${renderAssignedChipsHtml(sp.name, selectedTables)}<span class="dsdp-diff-del">- 撤销 (${occ.activeCnt}表)</span>`
              : `<span class="dsdp-diff-del">- 撤销</span>`;
          } else if (!isMulti && occ.activeCnt > 0) {
            // 单表模式：已生效（未撤销）→ 绿点标签，点击只读查看字段，不误触复选框
            checked = true;
            rightHtml = renderStatusChipHtml(singleTableKey, sp.name, 'active', singleTableRec);
          } else if (!isMulti) {
            rightHtml = `<span class="dsdp-assigned-none" title="该部门暂无此表的授权记录">—</span>`;
          } else {
            // 多表模式无操作：按占用情况还原勾选状态，右列展示已分配表标签
            if (occ.activeCnt === occ.total) checked = true;
            else if (occ.activeCnt > 0) indeterminate = true;
            rightHtml = renderAssignedChipsHtml(sp.name, selectedTables);
          }

          // 单表 / 多表统一两列结构：外层 div 行，仅左侧用 label 包裹复选框与部门名
          return `
            <div class="dsdp-tree-row dsdp-two-col ${locked ? 'locked' : ''}" style="padding-left:6px;">
              <label class="dsdp-tree-left" style="padding-left:${indent}px;cursor:${locked ? 'not-allowed' : 'pointer'};">
                <input type="checkbox" data-dsdp-space-cb="${esc(sp.name)}" ${locked ? 'disabled checked' : (checked ? 'checked' : '')} ${indeterminate ? 'data-dsdp-indeterminate="1"' : ''} />
                <span>${esc(sp.name)}</span>
                <span class="dsdp-tag">${esc(kindLabel(sp.kind))}</span>
              </label>
              <div class="dsdp-tree-assigned">${rightHtml}</div>
            </div>
          `;
        }).join('') || '<div class="dsdp-empty" style="padding:16px;">无匹配空间</div>';

        const footSummaryParts = [];
        if (addedSpaces.length > 0) {
          footSummaryParts.push(`<span style="color:#15803d;font-weight:600;">+${addedSpaces.length} 新增</span>`);
        }
        if (revokedSpaces.length > 0) {
          footSummaryParts.push(`<span style="color:#dc2626;font-weight:600;">撤销 -${revokedSpaces.length}</span>`);
        }
        const footSummaryHtml = hasChanges
          ? `${footSummaryParts.join('<span style="color:#cbd5e1;">·</span>')}<span style="font-size:10.5px;color:#2563eb;">明细 ${state.diffDrawerOpen ? '▾' : '▴'}</span>`
          : '<span class="dsdp-foot-note">勾选新增或取消已分配空间</span>';

        const submitLabel = addedSpaces.length > 0 && revokedSpaces.length > 0
          ? '保存变更'
          : (revokedSpaces.length > 0 ? '确认撤销' : '确认分发');

        right.innerHTML = `
          <div class="dsdp-right-head">
            <div class="dsdp-mode-row">
              <span class="dsdp-badge dsdp-badge-edit">${isMulti ? `编辑授权 · ${selectedTables.length} 张表` : '编辑授权'}</span>
            </div>
            <div class="dsdp-right-title">${isMulti ? `已选 ${selectedTables.length} 张数据表` : esc(singleInfo.name)}</div>
            <div class="dsdp-right-sub">${isMulti ? `${esc(source.name)} · 支持同时新增分发与取消已生效授权` : `${esc(singleInfo.schema)}.${esc(singleInfo.name)} · 勾选新空间新增分发，取消勾选撤销已生效授权`}</div>
          </div>

          <div class="dsdp-right-body">
            <div>
              <div class="dsdp-sec-label">
                <span>本次分发的数据表与字段范围</span>
                <span>${selectedTables.length} 张</span>
              </div>
              <div class="dsdp-selected-list">
                ${selectedTables.map(key => {
                  const info = splitTableKey(key);
                  const fLabel = B.fieldRangeLabel ? B.fieldRangeLabel(key, state.tableFields[key]) : '全部字段';
                  return `
                    <div class="dsdp-selected-row">
                      <div class="dsdp-selected-row-top">
                        <span class="dsdp-selected-name" title="${esc(key)}">${esc(info.name)}</span>
                        <div style="display:flex;align-items:center;gap:4px;flex-shrink:0;">
                          <button type="button" class="dsdp-field-btn" data-dsdp-field-key="${esc(key)}" title="点击调整分发字段">${esc(fLabel)} ✎</button>
                          ${isMulti ? `<button type="button" class="dsdp-chip-del" data-dsdp-remove-table="${esc(key)}" title="移出本次操作">×</button>` : ''}
                        </div>
                      </div>
                      ${renderFieldPreview(key, state.tableFields[key], 5)}
                    </div>
                  `;
                }).join('')}
              </div>
            </div>

            <div>
              <div class="dsdp-sec-label">
                <span>全部可分配部门 / 空间</span>
                <span class="dsdp-sec-right">
                  <span>${addedSpaces.length ? `+${addedSpaces.length} 新增` : ''}${addedSpaces.length && revokedSpaces.length ? ' · ' : ''}${revokedSpaces.length ? `撤销 -${revokedSpaces.length}` : (!addedSpaces.length ? '无变更' : '')}</span>
                  <span class="dsdp-help-wrap">
                    <button type="button" class="dsdp-help-btn ${state.helpOpen ? 'open' : ''}" data-dsdp-help-toggle>
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
                      <span>规则说明</span>
                    </button>
                    <div class="dsdp-help-pop ${state.helpOpen ? 'open' : ''}">
                      <div class="dsdp-help-pop-head">
                        <span>空间勾选与变更规则</span>
                        <button type="button" class="dsdp-link" data-dsdp-help-close style="font-size:11px;">关闭</button>
                      </div>
                      <div class="dsdp-help-list">
                        <div class="dsdp-help-row">
                          <span class="dsdp-mini-cb dsdp-mini-add" style="margin-top:2px;">✓</span>
                          <span><strong>已分配 / 新增：</strong>已生效空间可直接取消勾选撤销授权；勾选新空间发起分发审批</span>
                        </div>
                        ${isMulti ? `
                        <div class="dsdp-help-row">
                          <span class="dsdp-mini-cb dsdp-mini-part" style="margin-top:2px;">−</span>
                          <span><strong>部分已分配：</strong>不动保持原样；点一次补齐新增，再点全部撤销，再点恢复原样</span>
                        </div>
                        ` : ''}
                        <div class="dsdp-help-row">
                          <span class="dsdp-mini-cb dsdp-mini-lock" style="margin-top:2px;">✓</span>
                          <span><strong>审批中锁定：</strong>审批中的申请请在「我的审批」处理，本模块不提供审批撤回</span>
                        </div>
                      </div>
                    </div>
                  </span>
                </span>
              </div>

              <div class="dsdp-input-wrap" style="margin-bottom:6px;">
                <span class="dsdp-input-icon">
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>
                </span>
                <input class="dsdp-input" data-dsdp-space-search value="${esc(state.spaceSearch)}" placeholder="搜索部门 / 空间名称..." />
              </div>

              <div class="dsdp-tree-card">
                <div class="dsdp-legend-strip">
                  <span class="dsdp-legend-item"><span class="dsdp-mini-cb dsdp-mini-add">✓</span> 已分配/新增</span>
                  ${isMulti ? '<span class="dsdp-legend-item"><span class="dsdp-mini-cb dsdp-mini-part">−</span> 部分已分配</span>' : ''}
                  <span class="dsdp-legend-item"><span class="dsdp-mini-cb dsdp-mini-lock">✓</span> 审批中(锁定)</span>
                  <span class="dsdp-legend-item"><span class="dsdp-mini-cb dsdp-mini-none"></span> 可选/撤销</span>
                </div>
                <div class="dsdp-tree-head">
                  <span>部门 / 空间</span>
                  <span>${isMulti ? '已分配表（勾选范围内）' : '当前状态'}</span>
                </div>
                <div class="dsdp-tree-body">${treeRowsHtml}</div>
              </div>
            </div>

            ${addedSpaces.length > 0 ? `
              <div class="dsdp-collapse">
                <button type="button" class="dsdp-collapse-head ${state.approvalExpanded ? 'expanded' : ''}" data-dsdp-approval-toggle>
                  <span class="dsdp-collapse-left">
                    <span class="dsdp-chevron">▸</span>
                    <span>新增部门审批链预览</span>
                    <span class="dsdp-count-pill">${addedSpaces.length} 个部门</span>
                  </span>
                  <span style="font-size:11px;color:#64748b;">${state.approvalExpanded ? '收起' : '展开'}</span>
                </button>
                <div class="dsdp-collapse-body ${state.approvalExpanded ? 'expanded' : ''}">
                  ${renderApprovalList(addedSpaces)}
                </div>
              </div>
            ` : ''}
          </div>

          <div class="dsdp-foot-wrap">
            <div class="dsdp-diff-drawer ${state.diffDrawerOpen && hasChanges ? 'open' : ''}">
              <div class="dsdp-diff-head">
                <span>本次变更明细${isMulti ? `（涉及 ${selectedTables.length} 张表）` : ''}</span>
                <button type="button" class="dsdp-link" data-dsdp-diff-close style="font-size:11px;">收起</button>
              </div>
              ${addedSpaces.length > 0 ? `
                <div class="dsdp-diff-group">
                  <div class="dsdp-diff-group-label add">新增分发（+${addedSpaces.length}）</div>
                  <div class="dsdp-diff-chips">
                    ${addedSpaces.map(sp => `
                      <span class="dsdp-diff-chip">${esc(B.spacePath ? B.spacePath(sp) : sp)}<button type="button" data-dsdp-undo-space="${esc(sp)}" title="撤销此项新增">×</button></span>
                    `).join('')}
                  </div>
                </div>
              ` : ''}
              ${revokedSpaces.length > 0 ? `
                <div class="dsdp-diff-group">
                  <div class="dsdp-diff-group-label del">撤销授权（-${revokedSpaces.length}）</div>
                  <div class="dsdp-diff-chips">
                    ${revokedSpaces.map(sp => `
                      <span class="dsdp-diff-chip del">${esc(B.spacePath ? B.spacePath(sp) : sp)}<button type="button" data-dsdp-undo-space="${esc(sp)}" title="恢复此项授权">×</button></span>
                    `).join('')}
                  </div>
                </div>
              ` : ''}
            </div>

            <div class="dsdp-foot">
              <button type="button" class="dsdp-foot-diff-btn ${state.diffDrawerOpen ? 'active' : ''}" data-dsdp-diff-toggle ${!hasChanges ? 'disabled' : ''}>
                ${footSummaryHtml}
              </button>
              <div class="dsdp-foot-actions">
                <button type="button" class="dsdp-btn" data-dsdp-cancel-auth>取消</button>
                <button type="button" class="dsdp-btn dsdp-btn-primary" data-dsdp-submit ${!hasChanges ? 'disabled' : ''}>${submitLabel}</button>
              </div>
            </div>
          </div>
        `;

        // 设置半选态 DOM 属性
        right.querySelectorAll('[data-dsdp-indeterminate="1"]').forEach(cb => {
          cb.indeterminate = true;
        });

        // 绑定授权态事件
        right.querySelector('[data-dsdp-cancel-auth]').onclick = () => {
          state.checkedTables.clear();
          state.spaceActions.clear();
          state.approvalExpanded = false;
          state.diffDrawerOpen = false;
          state.helpOpen = false;
          renderAll();
        };

        right.querySelectorAll('[data-dsdp-field-key]').forEach(btn => {
          btn.onclick = () => {
            const key = btn.dataset.dsdpFieldKey;
            if (B.openFieldRange) {
              B.openFieldRange(manager, key, state.tableFields[key], true, fields => {
                state.tableFields[key] = fields;
                renderRightPane();
              });
            }
          };
        });

        right.querySelectorAll('[data-dsdp-remove-table]').forEach(btn => {
          btn.onclick = () => {
            state.checkedTables.delete(btn.dataset.dsdpRemoveTable);
            pruneSpaceActions();
            renderAll();
          };
        });

        // 多表模式：点击已分配表名标签，只读查看该部门被授权的字段（不影响复选框）
        right.querySelectorAll('[data-dsdp-inspect-table]').forEach(btn => {
          btn.onclick = e => {
            e.stopPropagation();
            const key = btn.dataset.dsdpInspectTable;
            const spName = btn.dataset.dsdpInspectSpace;
            const kind = btn.dataset.dsdpInspectKind;
            const rec = getTableRecords(source, key);
            const r = kind === 'pending' ? rec.pending.get(spName) : rec.active.get(spName);
            if (B.openFieldRange) B.openFieldRange(manager, key, r ? r.fields : null, false);
          };
        });

        right.querySelectorAll('[data-dsdp-space-cb]').forEach(cb => {
          if (cb.disabled) return;
          cb.onchange = () => {
            const sp = cb.dataset.dsdpSpaceCb;
            const occ = getSpaceOccupancy(sp, selectedTables);
            const cur = state.spaceActions.get(sp);
            if (occ.activeCnt === 0) {
              if (cur === 'add') state.spaceActions.delete(sp);
              else state.spaceActions.set(sp, 'add');
            } else if (occ.activeCnt === occ.total) {
              if (cur === 'revoke') state.spaceActions.delete(sp);
              else state.spaceActions.set(sp, 'revoke');
            } else {
              // 部分已分配：原样(-) -> 新增(✓) -> 撤销(☐) -> 原样(-)
              if (!cur) state.spaceActions.set(sp, 'add');
              else if (cur === 'add') state.spaceActions.set(sp, 'revoke');
              else state.spaceActions.delete(sp);
            }
            renderRightPane();
          };
        });

        const spSearch = right.querySelector('[data-dsdp-space-search]');
        spSearch.oninput = e => {
          state.spaceSearch = e.target.value;
          renderRightPane();
          const inp = right.querySelector('[data-dsdp-space-search]');
          if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
        };

        right.querySelector('[data-dsdp-help-toggle]').onclick = e => {
          e.stopPropagation();
          state.helpOpen = !state.helpOpen;
          state.diffDrawerOpen = false;
          renderRightPane();
        };
        right.querySelector('[data-dsdp-help-close]').onclick = e => {
          e.stopPropagation();
          state.helpOpen = false;
          renderRightPane();
        };

        const appBtn = right.querySelector('[data-dsdp-approval-toggle]');
        if (appBtn) {
          appBtn.onclick = () => { state.approvalExpanded = !state.approvalExpanded; renderRightPane(); };
        }

        const diffBtn = right.querySelector('[data-dsdp-diff-toggle]');
        if (diffBtn && !diffBtn.disabled) {
          diffBtn.onclick = e => {
            e.stopPropagation();
            state.diffDrawerOpen = !state.diffDrawerOpen;
            state.helpOpen = false;
            renderRightPane();
          };
        }
        const diffClose = right.querySelector('[data-dsdp-diff-close]');
        if (diffClose) diffClose.onclick = () => { state.diffDrawerOpen = false; renderRightPane(); };

        right.querySelectorAll('[data-dsdp-undo-space]').forEach(btn => {
          btn.onclick = e => {
            e.stopPropagation();
            state.spaceActions.delete(btn.dataset.dsdpUndoSpace);
            renderRightPane();
          };
        });

        right.querySelector('[data-dsdp-submit]').onclick = () => {
          if (!hasChanges) return;
          const tables = Array.from(state.checkedTables);
          const fieldsCopy = { ...state.tableFields };
          let revokedCount = 0;

          if (revokedSpaces.length > 0 && B.removeAssignment) {
            tables.forEach(tableKey => {
              const rec = getTableRecords(source, tableKey);
              revokedSpaces.forEach(sp => {
                if (rec.active.has(sp)) {
                  B.removeAssignment(tableKey, sp, source.id);
                  revokedCount++;
                }
              });
            });
          }

          state.activeTable = tables[0];
          source._lastActiveTable = tables[0];
          state.checkedTables.clear();
          state.spaceActions.clear();
          state.approvalExpanded = false;
          state.diffDrawerOpen = false;
          state.helpOpen = false;

          if (addedSpaces.length > 0 && B.submitAllocation) {
            B.submitAllocation(manager, source, tables, addedSpaces, fieldsCopy);
            if (revokedCount > 0 && B.toast) {
              B.toast(`已撤销 ${revokedCount} 项授权，并提交新增分发审批`);
            }
          } else if (revokedCount > 0 && B.toast) {
            B.toast(`已撤销 ${revokedCount} 项已生效授权`);
          }
          renderAll();
        };
        return;
      }

      // 查看态（点击行默认展示授权详情）
      if (!state.activeTable) {
        right.innerHTML = '<div class="dsdp-right-body"><div class="dsdp-empty-box">暂无已同步数据表，请先同步或选择数据表</div></div>';
        return;
      }

      const key = state.activeTable;
      const info = splitTableKey(key);
      const rec = getTableRecords(source, key);
      const totalCount = rec.active.size + rec.pending.size;

      // 按空间层级渲染已分配 / 审批中的空间列表
      const assignedItems = spaces.filter(sp => rec.active.has(sp.name) || rec.pending.has(sp.name));
      // 兜底：若存在不在 wizardSpaces 里的自定义空间名
      [...rec.active.keys(), ...rec.pending.keys()].forEach(name => {
        if (!assignedItems.some(sp => sp.name === name)) {
          assignedItems.push({ name, level: 0, kind: 'department' });
        }
      });

      // 与编辑态同款两列结构：部门/空间 | 授权状态与字段（统一圆点标签）
      const viewRowsHtml = assignedItems.map(sp => {
        const isActive = rec.active.has(sp.name);
        const indent = (sp.level || 0) * 14;
        const chip = renderStatusChipHtml(key, sp.name, isActive ? 'active' : 'pending', rec);
        return `
          <div class="dsdp-tree-row dsdp-two-col" style="padding-left:${6 + indent}px;">
            <div class="dsdp-tree-left">
              <span>${esc(sp.name)}</span>
              <span class="dsdp-tag">${esc(kindLabel(sp.kind))}</span>
            </div>
            <div class="dsdp-tree-assigned">${chip}</div>
          </div>
        `;
      }).join('');

      right.innerHTML = `
        <div class="dsdp-right-head">
          <div class="dsdp-mode-row">
            <span class="dsdp-badge dsdp-badge-view">授权详情</span>
            <button type="button" class="dsdp-btn dsdp-btn-primary dsdp-btn-xs" data-dsdp-enter-auth>编辑授权</button>
          </div>
          <div class="dsdp-right-title">
            <svg class="dsdp-tbl-icon" style="color:${totalCount > 0 ? '#16a34a' : '#94a3b8'};" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M9 21V9"/></svg>
            <span>${esc(info.name)}</span>
          </div>
          <div class="dsdp-right-sub">${esc(source.name)} / ${esc(info.schema)} · 已分配 ${rec.active.size} 个空间${rec.pending.size ? ` · ${rec.pending.size} 个审批中` : ''}</div>
        </div>

        <div class="dsdp-right-body">
          <div>
            <div class="dsdp-sec-label">
              <span>已分配部门 / 空间及授权字段</span>
              ${totalCount > 0 ? `<span style="color:#2563eb;">${totalCount} 个去向</span>` : ''}
            </div>
            ${totalCount > 0
              ? `<div class="dsdp-tree-card">
                  <div class="dsdp-tree-head">
                    <span>部门 / 空间</span>
                    <span>授权状态与字段</span>
                  </div>
                  <div class="dsdp-tree-body">${viewRowsHtml}</div>
                </div>`
              : `<div class="dsdp-empty-box">
                  <div style="margin-bottom:8px;">该表尚未分配给任何部门或空间</div>
                  <button type="button" class="dsdp-btn dsdp-btn-primary dsdp-btn-xs" data-dsdp-empty-auth>立即新增授权</button>
                </div>`}
          </div>
        </div>

        <div class="dsdp-foot">
          <span class="dsdp-foot-note">勾选左侧复选框可批量新增或撤销授权</span>
          <span class="dsdp-foot-note">${totalCount > 0 ? `共 ${totalCount} 项记录` : '未分配'}</span>
        </div>
      `;

      const enterAuth = () => {
        state.checkedTables = new Set([key]);
        state.spaceActions.clear();
        state.spaceSearch = '';
        state.approvalExpanded = false;
        state.diffDrawerOpen = false;
        state.helpOpen = false;
        state.confirmRemoveSpace = null;
        renderAll();
      };
      right.querySelector('[data-dsdp-enter-auth]').onclick = enterAuth;
      const emptyBtn = right.querySelector('[data-dsdp-empty-auth]');
      if (emptyBtn) emptyBtn.onclick = enterAuth;

      // 查看态：点击状态圆点标签，只读查看该空间被授权的字段
      right.querySelectorAll('[data-dsdp-inspect-table]').forEach(btn => {
        btn.onclick = e => {
          e.stopPropagation();
          const sp = btn.dataset.dsdpInspectSpace;
          const r = btn.dataset.dsdpInspectKind === 'pending' ? rec.pending.get(sp) : rec.active.get(sp);
          if (B.openFieldRange) B.openFieldRange(manager, key, r ? r.fields : null, false);
        };
      });

      right.querySelectorAll('[data-dsdp-rm-space]').forEach(btn => {
        btn.onclick = () => {
          state.confirmRemoveSpace = btn.dataset.dsdpRmSpace;
          renderRightPane();
        };
      });
      const cancelRm = right.querySelector('[data-dsdp-cancel-rm]');
      if (cancelRm) cancelRm.onclick = () => { state.confirmRemoveSpace = null; renderRightPane(); };

      const confirmRm = right.querySelector('[data-dsdp-confirm-rm]');
      if (confirmRm) {
        confirmRm.onclick = () => {
          const sp = confirmRm.dataset.dsdpConfirmRm;
          if (B.removeAssignment) B.removeAssignment(key, sp, source.id);
          state.confirmRemoveSpace = null;
          if (B.toast) B.toast(`已取消 ${info.name} 在「${sp}」中的分发`);
          renderAll();
        };
      }
    }

    function renderAll() {
      renderTableList();
      renderRightPane();
    }

    // 静态控件绑定
    host.querySelector('[data-dsdp-table-search]').oninput = e => {
      state.tableSearch = e.target.value;
      renderTableList();
    };
    host.querySelector('[data-dsdp-dept-filter]').onchange = e => {
      state.deptFilter = e.target.value;
      renderTableList();
    };
    host.querySelectorAll('[data-dsdp-tabs] .dsdp-seg-tab').forEach(btn => {
      btn.onclick = () => {
        state.statusFilter = btn.dataset.filter;
        renderTableList();
      };
    });
    host.querySelector('[data-dsdp-check-all]').onchange = e => {
      const rows = getFilteredKeys();
      if (e.target.checked) rows.forEach(k => state.checkedTables.add(k));
      else rows.forEach(k => state.checkedTables.delete(k));
      pruneSpaceActions();
      if (state.checkedTables.size === 0) {
        state.spaceActions.clear();
        state.approvalExpanded = false;
        state.diffDrawerOpen = false;
      }
      renderTableList();
      renderRightPane();
    };
    host.querySelector('[data-dsdp-clear-checks]').onclick = () => {
      state.checkedTables.clear();
      state.spaceActions.clear();
      state.approvalExpanded = false;
      state.diffDrawerOpen = false;
      state.helpOpen = false;
      renderAll();
    };

    renderDeptFilterOptions();
    renderAll();
  }

  window.KnoraDataSourceDistribution = { mount };
})();
