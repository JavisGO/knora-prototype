(function () {
  'use strict';

  var STORE_KEY = 'knora:doc-management-batch1:v1';
  var VERSION_STORE_KEY = 'knora-document-versions-v2';
  var ARCHIVE_STORE_KEY = 'knora:document-retrieval-archive:v1';

  var SPACE_TREE = [
    {
      id: '赛豆企业',
      label: '赛豆企业',
      scope: 'enterprise',
      folders: ['集团制度', '经营分析资料'],
      children: [
        {
          id: '赛力斯集团董事委员会',
          label: '赛力斯集团董事委员会',
          scope: 'enterprise',
          folders: ['审议材料'],
          children: [
            {
              id: '采购组',
              label: '采购组',
              scope: 'enterprise',
              folders: ['供应商资料', '空文件夹'],
              children: [
                {
                  id: '采购1组',
                  label: '采购1组',
                  scope: 'enterprise',
                  folders: ['项目归档']
                }
              ]
            }
          ]
        },
        {
          id: '赛力斯集团自定义空间',
          label: '赛力斯集团自定义空间',
          scope: 'enterprise',
          folders: ['共享资料']
        }
      ]
    },
    {
      id: '个人空间',
      label: '个人空间',
      scope: 'personal',
      folders: ['采购资料', '课题文档', '资料归档']
    }
  ];

  // Demo perspectives for verifying AC-A02 (anti-side-channel) & AC-A04 (inherited tag protection)
  // docCollectionsConfig：功能权限「标签关联文档配置」，用户级开关，决定标签视图写操作入口是否出现
  var VIEWERS = {
    chenyu: {
      id: 'chenyu',
      name: '陈宇',
      roleLabel: '空间管理员（陈宇）',
      adminSpaces: ['赛豆企业', '赛力斯集团', '赛力斯企业空间', '赛力斯集团董事委员会', '采购组', '采购1组', '市场营销域', '创新业务空间'],
      memberSpaces: ['赛力斯集团自定义空间'],
      personalOwner: true,
      docCollectionsConfig: true
    },
    wangchen: {
      id: 'wangchen',
      name: '王晨',
      roleLabel: '专题配置者（王晨）',
      adminSpaces: [],
      memberSpaces: ['赛豆企业', '赛力斯集团董事委员会', '采购组'],
      personalOwner: false,
      docCollectionsConfig: true
    },
    liuyang: {
      id: 'liuyang',
      name: '刘洋',
      roleLabel: '普通成员（刘洋）',
      adminSpaces: [],
      memberSpaces: ['采购组', '采购1组', '赛力斯集团自定义空间'],
      personalOwner: false,
      docCollectionsConfig: false
    }
  };

  function seedDocs() {
    return [
      {
        uid: 'doc-ent-root-1',
        docId: 'doc-risk',
        name: '集团采购管理制度.pdf',
        originalName: '集团采购管理制度.pdf',
        type: 'PDF',
        scope: 'enterprise',
        space: '赛豆企业',
        folder: '集团制度',
        path: '赛豆企业 / 集团制度',
        level: 'normal',
        status: '已发布',
        owner: 'sailisi',
        updated: '2026-09-23 18:12',
        sourceType: '本地上传',
        tags: ['已认证', '重点客户'],
        inheritedTags: [],
        inheritExcluded: []
      },
      {
        uid: 'doc-ent-root-2',
        docId: 'doc-report',
        name: '集团采购经营分析报告.docx',
        originalName: '集团采购经营分析报告.docx',
        type: 'DOCX',
        scope: 'enterprise',
        space: '赛豆企业',
        folder: '',
        path: '赛豆企业',
        level: 'public',
        status: '已发布',
        owner: 'sailisi',
        updated: '2026-09-23 17:58',
        sourceType: '本地上传',
        tags: ['高频访问', '轴承安装与维护'],
        inheritedTags: [],
        inheritExcluded: []
      },
      {
        uid: 'doc-ent-board-1',
        docId: 'doc-risk',
        name: '董事委员会采购管理决议.pdf',
        originalName: '董事委员会采购管理决议.pdf',
        type: 'PDF',
        scope: 'enterprise',
        space: '赛力斯集团董事委员会',
        folder: '审议材料',
        path: '赛豆企业 / 赛力斯集团董事委员会 / 审议材料',
        level: 'normal',
        status: '已发布',
        owner: 'sailisi',
        updated: '2026-09-23 18:03',
        sourceType: '本地上传',
        tags: ['已认证', '客户风险'],
        inheritedTags: [],
        inheritExcluded: []
      },
      {
        uid: 'doc-ent-board-2',
        docId: 'doc-playbook',
        name: '重大采购事项审议规则.docx',
        originalName: '重大采购事项审议规则.docx',
        type: 'DOCX',
        scope: 'enterprise',
        space: '赛力斯集团董事委员会',
        folder: '',
        path: '赛豆企业 / 赛力斯集团董事委员会',
        level: 'public',
        status: '已发布',
        owner: 'sailisi',
        updated: '2026-09-23 17:51',
        sourceType: '本地上传',
        tags: ['高频访问', '频域分析方法'],
        inheritedTags: [],
        inheritExcluded: []
      },
      {
        uid: 'doc-ent-cg-1',
        docId: 'doc-risk',
        name: '通知＋申报书（司局发）.pdf',
        originalName: '通知＋申报书（司局发）.pdf',
        type: 'PDF',
        scope: 'enterprise',
        space: '采购组',
        folder: '供应商资料',
        path: '赛豆企业 / 赛力斯集团董事委员会 / 采购组 / 供应商资料',
        level: 'normal',
        status: '已发布',
        owner: '陈宇',
        updated: '2026-09-23 17:37',
        sourceType: '本地上传',
        tags: ['已认证', '重点客户'],
        inheritedTags: ['已认证'],
        inheritExcluded: []
      },
      {
        uid: 'doc-ent-cg-2',
        docId: 'doc-report',
        name: '附件5 申报国家铁路局自筹经费课题汇总表.docx',
        originalName: '附件5 申报国家铁路局自筹经费课题汇总表.docx',
        type: 'DOCX',
        scope: 'enterprise',
        space: '采购组',
        folder: '',
        path: '赛豆企业 / 赛力斯集团董事委员会 / 采购组',
        level: 'normal',
        status: '已发布',
        owner: '陈宇',
        updated: '2026-09-23 17:03',
        sourceType: '本地上传',
        tags: ['审核中'],
        inheritedTags: [],
        inheritExcluded: []
      },
      {
        uid: 'doc-ent-cg-online',
        docId: 'doc-playbook',
        name: '2026年Q4供应商准入评审纪要',
        originalName: '2026年Q4供应商准入评审纪要',
        type: '在线文档',
        isOnlineDoc: true,
        scope: 'enterprise',
        space: '采购组',
        folder: '',
        path: '赛豆企业 / 赛力斯集团董事委员会 / 采购组',
        level: 'public',
        status: '已发布',
        owner: '陈宇',
        updated: '2026-10-06 16:40',
        sourceType: '在线新建',
        tags: ['已认证'],
        inheritedTags: [],
        inheritExcluded: []
      },
      {
        uid: 'doc-ent-cg-approval',
        docId: 'doc-risk',
        name: '采购合规红线管控规范_2026修订稿.docx',
        originalName: '采购合规红线管控规范_2026修订稿.docx',
        type: 'DOCX',
        scope: 'enterprise',
        space: '采购组',
        folder: '',
        path: '赛豆企业 / 赛力斯集团董事委员会 / 采购组',
        level: 'normal',
        status: '审批中',
        inApproval: true,
        owner: '陈宇',
        updated: '2026-10-08 11:20',
        sourceType: '本地上传',
        tags: ['审核中'],
        inheritedTags: [],
        inheritExcluded: []
      },
      {
        uid: 'doc-ent-cg-secret-ok',
        docId: 'doc-risk',
        name: '客户风险分级与处置管理办法.docx',
        originalName: '客户风险分级与处置管理办法.docx',
        type: 'DOCX',
        scope: 'enterprise',
        space: '采购组',
        folder: '供应商资料',
        path: '赛豆企业 / 赛力斯集团董事委员会 / 采购组 / 供应商资料',
        level: 'secret',
        status: '已发布',
        owner: '张敏',
        updated: '2026-09-28 10:26',
        sourceType: '本地上传',
        tags: ['客户风险', '敏感数据'],
        inheritedTags: [],
        inheritExcluded: [],
        secretAuthorized: ['陈宇', '张敏']
      },
      {
        uid: 'doc-ent-cg1-1',
        docId: 'doc-playbook',
        name: '采购1组供应商准入材料.docx',
        originalName: '采购1组供应商准入材料.docx',
        type: 'DOCX',
        scope: 'enterprise',
        space: '采购1组',
        folder: '项目归档',
        path: '赛豆企业 / 赛力斯集团董事委员会 / 采购组 / 采购1组 / 项目归档',
        level: 'normal',
        status: '已发布',
        owner: '赵敏',
        updated: '2026-09-22 16:31',
        sourceType: '本地上传',
        tags: ['已认证', '重点客户'],
        inheritedTags: ['已认证'],
        inheritExcluded: []
      },
      {
        uid: 'doc-ent-custom-1',
        docId: 'doc-playbook',
        name: '跨部门协作标准接口规范.docx',
        originalName: '跨部门协作标准接口规范.docx',
        type: 'DOCX',
        scope: 'enterprise',
        space: '赛力斯集团自定义空间',
        folder: '共享资料',
        path: '赛豆企业 / 赛力斯集团自定义空间 / 共享资料',
        level: 'normal',
        status: '已发布',
        owner: '李欣',
        updated: '2026-09-25 14:15',
        sourceType: '本地上传',
        tags: ['已认证', '轴承安装与维护'],
        inheritedTags: ['已认证'],
        inheritExcluded: []
      },
      {
        uid: 'doc-ent-feishu',
        docId: 'doc-feishu-wiki',
        name: '供应商协同知识库 / 采购质量管理规范',
        originalName: '供应商协同知识库 / 采购质量管理规范',
        type: 'DOCX',
        scope: 'enterprise',
        space: '采购组',
        folder: '',
        path: '赛豆企业 / 赛力斯集团董事委员会 / 采购组',
        level: 'normal',
        status: '已发布',
        owner: '陈宇',
        updated: '2026-10-07 14:26',
        sourceType: '飞书同步',
        tags: ['已认证'],
        inheritedTags: [],
        inheritExcluded: []
      },
      {
        uid: 'doc-per-1',
        docId: 'doc-report',
        name: 'KF2019-015《川藏铁路高强纤维混凝土技术研究》结题验收表.pdf',
        originalName: 'KF2019-015《川藏铁路高强纤维混凝土技术研究》结题验收表.pdf',
        type: 'PDF',
        scope: 'personal',
        space: '个人空间',
        folder: '采购资料',
        path: '个人空间 / 采购资料',
        level: 'normal',
        status: '已发布',
        owner: '陈宇',
        updated: '2026-09-23 11:40',
        sourceType: '本地上传',
        tags: ['已认证', '高频访问'],
        inheritedTags: [],
        inheritExcluded: []
      },
      {
        uid: 'doc-per-2',
        docId: 'doc-playbook',
        name: '下一步计划模板.docx',
        originalName: '下一步计划模板.docx',
        type: 'DOCX',
        scope: 'personal',
        space: '个人空间',
        folder: '',
        path: '个人空间',
        level: 'public',
        status: '已发布',
        owner: '陈宇',
        updated: '2026-09-23 10:21',
        sourceType: '本地上传',
        tags: ['已认证'],
        inheritedTags: [],
        inheritExcluded: []
      },
      {
        uid: 'doc-per-online',
        docId: 'doc-personal',
        name: '个人工作周报_第49周',
        originalName: '个人工作周报_第49周',
        type: '在线文档',
        isOnlineDoc: true,
        scope: 'personal',
        space: '个人空间',
        folder: '',
        path: '个人空间',
        level: 'normal',
        status: '草稿',
        owner: '陈宇',
        updated: '2026-10-09 09:15',
        sourceType: '在线新建',
        tags: ['频域分析方法'],
        inheritedTags: [],
        inheritExcluded: []
      },
      // Anti-side-channel demo: normal doc in unauthorized department (hidden & uncounted for both Chen Yu & Liu Yang)
      {
        uid: 'doc-hidden-normal',
        docId: 'doc-risk',
        name: '涉诉合同争议处置台账.docx',
        originalName: '涉诉合同争议处置台账.docx',
        type: 'DOCX',
        scope: 'enterprise',
        space: '法务合规部',
        folder: '',
        path: '赛豆企业 / 法务合规部',
        level: 'normal',
        status: '已发布',
        owner: '赵宁',
        updated: '2026-09-29 11:00',
        sourceType: '本地上传',
        tags: ['客户风险', '已认证'],
        inheritedTags: [],
        inheritExcluded: [],
        allowedUsers: ['赵宁']
      },
      // Anti-side-channel demo: secret doc without point-to-point grant (hidden & uncounted)
      {
        uid: 'doc-hidden-secret',
        docId: 'doc-risk',
        name: '核心供应商年度底价协议.pdf',
        originalName: '核心供应商年度底价协议.pdf',
        type: 'PDF',
        scope: 'enterprise',
        space: '赛力斯集团董事委员会',
        folder: '',
        path: '赛豆企业 / 赛力斯集团董事委员会',
        level: 'secret',
        status: '已发布',
        owner: '赵宁',
        updated: '2026-10-01 09:30',
        sourceType: '本地上传',
        tags: ['重点客户', '敏感数据'],
        inheritedTags: [],
        inheritExcluded: [],
        secretAuthorized: ['赵宁']
      },
      // Lifecycle demo: archived doc (excluded by default)
      {
        uid: 'doc-archived-1',
        docId: 'doc-report',
        name: '2025年度历史采购复盘.pdf',
        originalName: '2025年度历史采购复盘.pdf',
        type: 'PDF',
        scope: 'enterprise',
        space: '采购组',
        folder: '',
        path: '赛豆企业 / 赛力斯集团董事委员会 / 采购组',
        level: 'normal',
        status: '已归档',
        archived: true,
        owner: '陈宇',
        updated: '2025-12-30 16:00',
        sourceType: '本地上传',
        tags: ['已认证', '重点客户'],
        inheritedTags: [],
        inheritExcluded: []
      },
      // Lifecycle demo: deleted doc (excluded by default)
      {
        uid: 'doc-deleted-1',
        docId: 'doc-risk',
        name: '已删除的采购需求说明.docx',
        originalName: '已删除的采购需求说明.docx',
        type: 'DOCX',
        scope: 'personal',
        space: '个人空间',
        folder: '',
        path: '个人空间',
        level: 'normal',
        status: '已删除',
        deleted: true,
        owner: '陈宇',
        updated: '2026-09-21 09:20',
        sourceType: '本地上传',
        tags: ['重点客户'],
        inheritedTags: [],
        inheritExcluded: []
      }
    ];
  }

  function nowStamp() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  function loadState() {
    var data = null;
    try {
      data = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
    } catch (e) {}
    if (!data || data.schema !== 1 || !Array.isArray(data.docs)) {
      data = {
        schema: 1,
        viewerId: 'chenyu',
        seededExclusions: false,
        docs: seedDocs(),
        renames: {},
        audits: []
      };
      saveState(data);
    }
    return data;
  }

  function saveState(data) {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(data));
    } catch (e) {}
  }

  // Ensure default tag governance demo state: disabled tag + mutual-exclusion pairs
  function ensureTagGovernanceDefaults() {
    var KT = window.KnoraTags;
    if (!KT || !KT.db) return;
    var state = loadState();
    var dirty = false;

    // Ensure "高频访问" is disabled on initial seed so disabled tag badge & guard are verifiable
    var highFreq = (KT.db.tags || []).find(function (t) { return t.name === '高频访问'; });
    if (!state.seededDisabled && highFreq) {
      highFreq.enabled = false;
      state.seededDisabled = true;
      dirty = true;
    }

    // Seed clear mutual-exclusion demo rules: 重点客户 <-> 客户风险, 已认证 <-> 审核中
    if (!state.seededExclusions) {
      KT.db.pairs = KT.db.pairs || {};
      var addPair = function (a, b) {
        KT.db.pairs[a] = KT.db.pairs[a] || [];
        if (KT.db.pairs[a].indexOf(b) < 0) KT.db.pairs[a].push(b);
      };
      addPair('重点客户', '客户风险');
      addPair('已认证', '审核中');
      state.seededExclusions = true;
      dirty = true;
    }

    if (dirty) {
      KT.save();
      saveState(state);
    }
  }

  function getViewer(viewerId) {
    var state = loadState();
    var id = viewerId || state.viewerId || 'chenyu';
    return VIEWERS[id] || VIEWERS.chenyu;
  }

  function setViewer(viewerId) {
    if (!VIEWERS[viewerId]) return;
    var state = loadState();
    state.viewerId = viewerId;
    saveState(state);
  }

  function getDocLevel(doc) {
    if (window.KnoraDocSecurity && typeof window.KnoraDocSecurity.getLevel === 'function') {
      // Respect explicit secret/public on demo docs unless user explicitly saved an override
      try {
        var raw = localStorage.getItem('knora:doc-security-level:v1');
        var map = raw ? JSON.parse(raw) : {};
        if (map && map[doc.name]) return map[doc.name];
      } catch (e) {}
    }
    return doc.level || 'normal';
  }

  function isDocArchivedLive(doc) {
    if (doc.archived) return true;
    try {
      var raw = localStorage.getItem(ARCHIVE_STORE_KEY);
      if (!raw) return false;
      var map = JSON.parse(raw);
      return Object.keys(map).some(function (k) {
        if (map[k] !== true) return false;
        try {
          var arr = JSON.parse(k);
          return arr[4] === doc.name && (doc.scope === 'personal' ? arr[1] === 'personal' : arr[2] === doc.space);
        } catch (e) {
          return false;
        }
      });
    } catch (e) {
      return false;
    }
  }

  function isAdminOfSpace(space, scope, viewer) {
    var v = viewer || getViewer();
    if (scope === 'personal' || space === '个人空间') return !!v.personalOwner;
    return v.adminSpaces.indexOf(space) > -1;
  }

  function hasSpaceAccess(space, scope, viewer) {
    var v = viewer || getViewer();
    if (scope === 'personal' || space === '个人空间') return !!v.personalOwner;
    return v.adminSpaces.indexOf(space) > -1 || v.memberSpaces.indexOf(space) > -1;
  }

  // Strict PRD AC-A02 visibility filter (anti-side-channel)
  function canViewDoc(doc, viewer) {
    var v = viewer || getViewer();
    if (!doc || doc.deleted || isDocArchivedLive(doc)) return false;
    var level = getDocLevel(doc);
    if (level === 'public') return true;
    if (level === 'secret') {
      var auth = doc.secretAuthorized || [];
      return auth.indexOf(v.name) > -1;
    }
    // normal level: check explicit allowedUsers or space membership
    if (Array.isArray(doc.allowedUsers) && doc.allowedUsers.length) {
      return doc.allowedUsers.indexOf(v.name) > -1;
    }
    return hasSpaceAccess(doc.space, doc.scope, v);
  }

  // Tag-ability check for ONE doc (collections feature). With the feature
  // permission, any doc the viewer can see is taggable — no doc-edit or
  // space-admin requirement. The picker and the partial-success receipt
  // share this single source of reasons.
  function checkDocTagEdit(doc, viewer) {
    var v = viewer || getViewer();
    if (!doc) return { ok: false, code: 'missing', reason: '文档不存在或已被删除' };
    if (doc.deleted) return { ok: false, code: 'deleted', reason: '文档已删除，不可添加' };
    if (isDocArchivedLive(doc)) return { ok: false, code: 'archived', reason: '文档已归档，不可添加' };
    if (!canViewDoc(doc, v)) return { ok: false, code: 'no-view', reason: '当前用户无该文档的查看权限' };
    if (doc.sourceType === '飞书同步') return { ok: false, code: 'readonly', reason: '飞书同步只读文档，不支持平台侧打标' };
    return { ok: true, code: '', reason: '' };
  }

  // Whether viewer can tag doc (collections feature: visibility-only rule)
  function canEditDocTags(doc, viewer) {
    return checkDocTagEdit(doc, viewer).ok;
  }

  // Whether viewer can remove a specific tag from a doc. Space-inherited tags are the only
  // removal restriction: users without space-admin rights on the doc's space cannot remove
  // them (feature-permission holders included); space admins can, without auto re-adding.
  function canRemoveTagFromDoc(doc, tagName, viewer) {
    var v = viewer || getViewer();
    if (!canViewDoc(doc, v)) return { ok: false, reason: '无文档查看权限' };
    var inherited = (doc.inheritedTags || []).indexOf(tagName) > -1;
    var admin = isAdminOfSpace(doc.space, doc.scope, v);
    if (inherited && !admin) {
      return { ok: false, reason: '空间继承标签仅空间管理员可移除' };
    }
    return { ok: true, reason: '', inherited: inherited };
  }

  function getVisibleDocs(viewer) {
    var state = loadState();
    var v = viewer || getViewer();
    return state.docs.filter(function (doc) {
      return canViewDoc(doc, v);
    });
  }

  function getVisibleDocsForTags(tagNames, viewer) {
    var set = {};
    (tagNames || []).forEach(function (t) { set[t] = true; });
    var seen = {};
    var result = [];
    getVisibleDocs(viewer).forEach(function (doc) {
      if (seen[doc.uid]) return;
      var matched = (doc.tags || []).some(function (t) { return !!set[t]; });
      if (matched) {
        seen[doc.uid] = true;
        result.push(doc);
      }
    });
    return result;
  }

  // 标签视图右侧列表的数据源：可见文档 + 已归档文档（组织视图默认也列出已归档，口径一致）；
  // 已删除文档不出现。左树计数仍走 getVisibleDocsForTags（不含已归档），两处口径不同是刻意保持的。
  function getDocsForTagsList(tagNames, viewer) {
    var set = {};
    (tagNames || []).forEach(function (t) { set[t] = true; });
    var seen = {};
    var result = [];
    (loadState().docs || []).forEach(function (doc) {
      if (seen[doc.uid] || doc.deleted) return;
      var matched = (doc.tags || []).some(function (t) { return !!set[t]; });
      if (!matched) return;
      if (!canViewDoc(doc, viewer) && !isDocArchivedLive(doc) && !doc.archived) return;
      seen[doc.uid] = true;
      result.push(doc);
    });
    return result;
  }

  function findConflictsForAdd(doc, tagName) {
    var KT = window.KnoraTags;
    if (!KT || typeof KT.conflicts !== 'function') return [];
    var existing = doc.tags || [];
    if (existing.indexOf(tagName) > -1) return [];
    var hits = [];
    existing.forEach(function (t) {
      if (KT.conflicts([t, tagName]).length) {
        hits.push(t);
      }
    });
    return hits;
  }

  // Batch "添加文档" with PARTIAL SUCCESS (AC-04).
  //   1. Pre-checks (tag missing/disabled, viewer has no right to use the tag) block the whole batch.
  //   2. Every document is validated on its own: document visibility + tag mutual exclusion.
  //   3. Documents that pass are written normally; documents that hit a conflict are SKIPPED
  //      without any write, so an existing tag is never silently replaced.
  // Returns { ok, partial, count, addedDocs, skippedDocs, fatalError }.
  function addTagToDocs(tagName, docUids, viewer) {
    var v = viewer || getViewer();
    var KT = window.KnoraTags;
    var tagObj = KT && KT.db && Array.isArray(KT.db.tags)
      ? KT.db.tags.find(function (t) { return t.name === tagName; })
      : null;
    var blocked = function (message) {
      return { ok: false, partial: false, count: 0, addedDocs: [], skippedDocs: [], fatalError: message };
    };

    // 1. Pre-checks: nothing is written when any of them fails
    if (!tagObj) return blocked('标签「' + tagName + '」不存在或已删除，无法添加文档');
    if (!tagObj.enabled) return blocked('标签「' + tagName + '」已禁用，不可添加文档');
    if (typeof KT.permission === 'function' && KT.permission('标签', tagName, v.name) === 'none') {
      return blocked('当前用户无权使用标签「' + tagName + '」');
    }

    // 2. Per-document validation, still without writing anything
    var state = loadState();
    var addedDocs = [];
    var skippedDocs = [];
    var pass = [];
    var skip = function (doc, uid, code, reason, conflictTags) {
      skippedDocs.push({
        uid: uid,
        name: doc ? doc.name : '',
        reason: reason,
        reasonCode: code,
        conflictTags: conflictTags || []
      });
    };

    Array.from(new Set(docUids || [])).forEach(function (uid) {
      var doc = state.docs.find(function (d) { return d.uid === uid; }) || null;
      var edit = checkDocTagEdit(doc, v);
      if (!edit.ok) return skip(doc, uid, edit.code, edit.reason);
      if ((doc.tags || []).indexOf(tagName) > -1) {
        return skip(doc, uid, 'linked', '已添加当前标签，无需重复添加');
      }
      var conflictTags = findConflictsForAdd(doc, tagName);
      if (conflictTags.length) {
        return skip(doc, uid, 'conflict',
          '已存在互斥标签【' + conflictTags.join('、') + '】，与【' + tagName + '】互斥，未覆盖原标签', conflictTags);
      }
      pass.push(doc);
    });

    // 3. Write only the documents that passed; skipped documents stay untouched
    pass.forEach(function (doc) {
      doc.tags = doc.tags || [];
      doc.tags.push(tagName);
      syncDocTagsToGovernance(doc);
      addedDocs.push({ uid: doc.uid, name: doc.name, path: doc.path || doc.space });
    });
    if (addedDocs.length) saveState(state);

    window.dispatchEvent(new CustomEvent('knora:doc-collections-changed', {
      detail: { action: 'add', tag: tagName, count: addedDocs.length, addedDocs: addedDocs, skippedDocs: skippedDocs }
    }));
    return {
      ok: addedDocs.length > 0,
      partial: addedDocs.length > 0 && skippedDocs.length > 0,
      count: addedDocs.length,
      addedDocs: addedDocs,
      skippedDocs: skippedDocs,
      fatalError: ''
    };
  }

  function removeTagFromDocs(tagName, docUids, viewer) {
    var v = viewer || getViewer();
    var state = loadState();
    var removed = 0;
    var blocked = [];

    docUids.forEach(function (uid) {
      var doc = state.docs.find(function (d) { return d.uid === uid; });
      if (!doc) return;
      var check = canRemoveTagFromDoc(doc, tagName, v);
      if (!check.ok) {
        blocked.push('《' + doc.name + '》：' + check.reason);
        return;
      }
      var before = (doc.tags || []).length;
      doc.tags = (doc.tags || []).filter(function (t) { return t !== tagName; });
      if ((doc.inheritedTags || []).indexOf(tagName) > -1) {
        doc.inheritedTags = doc.inheritedTags.filter(function (t) { return t !== tagName; });
        doc.inheritExcluded = doc.inheritExcluded || [];
        if (doc.inheritExcluded.indexOf(tagName) < 0) doc.inheritExcluded.push(tagName);
      }
      if (doc.tags.length !== before) removed++;
      syncDocTagsToGovernance(doc);
    });

    saveState(state);
    window.dispatchEvent(new CustomEvent('knora:doc-collections-changed', { detail: { action: 'remove', tag: tagName, count: removed } }));
    return { ok: removed > 0, count: removed, blocked: blocked };
  }

  function syncDocTagsToGovernance(doc) {
    var KT = window.KnoraTags;
    if (!KT || !KT.db) return;
    var key = doc.space + '|' + (doc.docId || '') + '|' + doc.name;
    KT.db.documents = KT.db.documents || {};
    KT.db.documents[key] = {
      name: doc.name,
      tags: (doc.tags || []).slice(),
      inherited: (doc.inheritedTags || []).slice(),
      sources: {},
      inheritExcluded: (doc.inheritExcluded || []).slice()
    };
    KT.save();
  }

  function renameKey(scope, space, docId, originalName) {
    return [scope || '', space || '', docId || '', originalName || ''].join('|');
  }

  function getRenamedName(scope, space, docId, originalName, dvKey) {
    var state = loadState();
    var r = state.renames || {};
    var k1 = renameKey(scope, space, docId, originalName);
    if (r[k1] && r[k1].currentName) return r[k1].currentName;
    if (dvKey && r['dv:' + dvKey] && r['dv:' + dvKey].currentName) return r['dv:' + dvKey].currentName;
    return originalName;
  }

  function applyDocumentRename(payload) {
    // payload: { scope, space, docId, oldName, newName, originalName, dvKey, operator }
    var state = loadState();
    var oldName = payload.oldName;
    var newName = payload.newName;
    var origName = payload.originalName || oldName;
    var space = payload.space || '';
    var scope = payload.scope || 'enterprise';
    var docId = payload.docId || '';
    var dvKey = payload.dvKey || '';
    var operator = payload.operator || '陈宇';
    var at = nowStamp();

    // 1. Persist rename mapping
    state.renames = state.renames || {};
    var entry = {
      docId: docId,
      scope: scope,
      space: space,
      originalName: origName,
      oldName: oldName,
      currentName: newName,
      updatedAt: at,
      operator: operator
    };
    state.renames[renameKey(scope, space, docId, origName)] = entry;
    state.renames[renameKey(scope, space, docId, oldName)] = entry;
    if (dvKey) state.renames['dv:' + dvKey] = entry;

    // 2. Update tag-view docs catalog (syncs tag view immediately)
    var matchedInCatalog = false;
    state.docs.forEach(function (d) {
      var spaceMatch = d.space === space || (scope === 'personal' && d.scope === 'personal');
      if (spaceMatch && (d.name === oldName || d.originalName === origName)) {
        d.name = newName;
        d.updated = at;
        matchedInCatalog = true;
      }
    });
    if (!matchedInCatalog) {
      // Also match by name alone as fallback for root alias spaces (赛力斯企业空间 vs 赛豆企业)
      state.docs.forEach(function (d) {
        if (d.name === oldName) {
          d.name = newName;
          d.updated = at;
        }
      });
    }

    // 3. Record audit log (for PRD 2.1 & 2.3)
    state.audits = state.audits || [];
    state.audits.unshift({
      id: 'audit-' + Date.now().toString(36),
      action: '重命名文档',
      docId: docId,
      dvKey: dvKey,
      space: space,
      oldName: oldName,
      newName: newName,
      operator: operator,
      at: at
    });
    if (state.audits.length > 50) state.audits.length = 50;
    saveState(state);

    // 4. Sync KnoraDocSecurity level mapping so classification stays attached to renamed doc
    if (window.KnoraDocSecurity && typeof window.KnoraDocSecurity.getLevel === 'function') {
      var lv = window.KnoraDocSecurity.getLevel(oldName, docId);
      window.KnoraDocSecurity.setLevel(newName, lv, docId);
    }

    // 5. Sync KnoraTags document key so tags stay attached to renamed doc
    if (window.KnoraTags && window.KnoraTags.db && window.KnoraTags.db.documents) {
      var oldKey = space + '|' + docId + '|' + oldName;
      var newKey = space + '|' + docId + '|' + newName;
      var rec = window.KnoraTags.db.documents[oldKey];
      if (rec) {
        rec.name = newName;
        window.KnoraTags.db.documents[newKey] = rec;
        delete window.KnoraTags.db.documents[oldKey];
        window.KnoraTags.save();
      }
    }

    // 6. Sync document-versions-v2 localStorage records (all historical versions reflect new name)
    try {
      var rawVer = localStorage.getItem(VERSION_STORE_KEY);
      if (rawVer) {
        var verStore = JSON.parse(rawVer);
        if (verStore && verStore.documents) {
          var touched = false;
          Object.keys(verStore.documents).forEach(function (k) {
            var docRec = verStore.documents[k];
            if (!docRec || !Array.isArray(docRec.versions)) return;
            var hit = (dvKey && k === dvKey) || docRec.versions.some(function (v) { return v.name === oldName; });
            if (hit) {
              docRec.versions.forEach(function (v) {
                v.name = newName;
                if (v.file) v.file.name = newName;
              });
              touched = true;
            }
          });
          if (touched) localStorage.setItem(VERSION_STORE_KEY, JSON.stringify(verStore));
        }
      }
    } catch (e) {}

    window.dispatchEvent(new CustomEvent('knora:doc-renamed', { detail: entry }));
    return entry;
  }

  function getAuditsForDoc(docName, docId, dvKey) {
    var state = loadState();
    return (state.audits || []).filter(function (a) {
      if (dvKey && a.dvKey === dvKey) return true;
      return a.newName === docName || a.oldName === docName || (docId && a.docId === docId && a.newName === docName);
    });
  }

  function getAllAudits() {
    return loadState().audits || [];
  }

  // Sync tag deletion from portal-tags-v15 into tag-view docs
  function onTagDeleted(tagName) {
    var state = loadState();
    var changed = false;
    state.docs.forEach(function (d) {
      if ((d.tags || []).indexOf(tagName) > -1) {
        d.tags = d.tags.filter(function (t) { return t !== tagName; });
        d.inheritedTags = (d.inheritedTags || []).filter(function (t) { return t !== tagName; });
        changed = true;
      }
    });
    if (changed) saveState(state);
  }

  function onTagRenamed(oldName, newName) {
    if (!oldName || !newName || oldName === newName) return;
    var state = loadState();
    var changed = false;
    state.docs.forEach(function (d) {
      if ((d.tags || []).indexOf(oldName) > -1) {
        d.tags = d.tags.map(function (t) { return t === oldName ? newName : t; });
        d.inheritedTags = (d.inheritedTags || []).map(function (t) { return t === oldName ? newName : t; });
        changed = true;
      }
    });
    if (changed) saveState(state);
  }

  function resetDemo() {
    localStorage.removeItem(STORE_KEY);
    ensureTagGovernanceDefaults();
  }

  window.KnoraDocMgmt = {
    SPACE_TREE: SPACE_TREE,
    VIEWERS: VIEWERS,
    loadState: loadState,
    saveState: saveState,
    ensureTagGovernanceDefaults: ensureTagGovernanceDefaults,
    getViewer: getViewer,
    setViewer: setViewer,
    getDocLevel: getDocLevel,
    isAdminOfSpace: isAdminOfSpace,
    canViewDoc: canViewDoc,
    canEditDocTags: canEditDocTags,
    checkDocTagEdit: checkDocTagEdit,
    canRemoveTagFromDoc: canRemoveTagFromDoc,
    getVisibleDocs: getVisibleDocs,
    getVisibleDocsForTags: getVisibleDocsForTags,
    getDocsForTagsList: getDocsForTagsList,
    isDocArchivedLive: isDocArchivedLive,
    findConflictsForAdd: findConflictsForAdd,
    addTagToDocs: addTagToDocs,
    removeTagFromDocs: removeTagFromDocs,
    getRenamedName: getRenamedName,
    applyDocumentRename: applyDocumentRename,
    getAuditsForDoc: getAuditsForDoc,
    getAllAudits: getAllAudits,
    onTagDeleted: onTagDeleted,
    onTagRenamed: onTagRenamed,
    resetDemo: resetDemo
  };
})();
