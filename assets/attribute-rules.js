(() => {
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const types = ['字符串','富文本','整数','小数','日期','日期时间','时分秒','布尔','实体引用','邮箱','图片','文件','枚举'];
  const temporal = {'日期':'date','日期时间':'datetime-local','时分秒':'time'};
  const numeric = type => type==='整数' || type==='小数';
  const attachment = type => type==='文件' || type==='图片';
  const refs = {'客户主体':['C-10086'],'产品目录':['P-001'],'服务工单':['T-001'],'营销活动':['M-001'],'渠道伙伴':['CP-001'],'经营区域':['R-001']};
  const splitList = value => String(value||'').toLowerCase().split(/[,，、\s]+/).filter(Boolean);
  const choices = {
    '邮箱':['qq.com','163.com','126.com','outlook.com','gmail.com'],
    '图片':['jpg','jpeg','png','webp','gif','bmp','svg'],
    '文件':['pdf','doc','docx','xls','xlsx','ppt','pptx','csv','txt','zip']
  };
  const normalizeChoice=(type,value)=>type==='邮箱'?value.replace(/^@/,''):value.replace(/^\./,'');
  const fileGroups={'Word文档':['doc','docx'],'Excel表格':['xls','xlsx'],PDF:['pdf'],'图片':['jpg','jpeg','png','gif','bmp','webp','tiff','svg'],TXT:['txt'],CSV:['csv'],HTML:['html'],CAJ:['caj'],Markdown:['md'],'PPT演示文稿':['ppt','pptx'],'音频':['mp3','wav','flac','aac','ogg','wma','m4a']};
  choices['文件']=[...new Set([...Object.values(fileGroups).flat(),...choices['文件']])];
  choices['图片']=fileGroups['图片'];
  const formatsByType={'日期':['YYYY-MM-DD','YYYY/MM/DD','MM/DD/YYYY','DD/MM/YYYY'],'日期时间':['YYYY-MM-DD HH:mm:ss','YYYY/MM/DD HH:mm:ss','MM/DD/YYYY HH:mm:ss'],'时分秒':['HH:mm:ss','HH:mm']};
  const numberFormats=['常规','标准单位','货币','百分比','前缀/后缀'];
  const currencies=['人民币','美元','欧元','英镑','日元','港币'];
  const listDefaults=f=>f.multi&&(numeric(f.type)||temporal[f.type]||['字符串','富文本','邮箱'].includes(f.type));
  const asList=value=>Array.isArray(value)?value:value==null||value===''?[]:[value];
  const optionsHtml=(items,value)=>items.map(item=>'<option '+(item===value?'selected':'')+'>'+escape(item)+'</option>').join('');
  function controls(type,multi){
    if(type==='字符串')return [['minChars','文本最小长度','number']];
    if(type==='富文本')return [['bodyMax','正文最大长度（字符数）','number']];
    if(numeric(type))return [['min','最小值','number'],['max','最大值','number'],...(type==='小数'?[['scale','最多小数位数','number']]:[])];
    if(temporal[type])return [['min','开始'+type,temporal[type]],['max','结束'+type,temporal[type]]];
    if(type==='实体引用')return [['target','关联实体类型','select']];
    if(type==='邮箱')return [['domains','允许的邮箱域名','choices']];
    if(attachment(type))return [['extensions','允许的'+type+'格式','choices'],['sizeMB','单'+(type==='图片'?'张图片':'个文件')+'大小上限（MB）','number'],...(multi?[['count','数量上限','number']]:[])];
    return [];
  }
  function stamp(value,type){
    const v=String(value);
    if(type==='时分秒'){
      const m=/^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(v);
      return m?Number(m[1])*3600+Number(m[2])*60+Number(m[3]||0):NaN;
    }
    const day=v.slice(0,10);
    if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return NaN;
    const ms=Date.parse(day+'T00:00:00Z');
    if(!Number.isFinite(ms)||new Date(ms).toISOString().slice(0,10)!==day)return NaN;
    if(type==='日期')return v===day?ms:NaN;
    const seconds=stamp(v.slice(11),'时分秒');
    return /^[T ]$/.test(v[10]||'')?ms+seconds*1000:NaN;
  }
  function configError(rule,type){
    const c=rule.constraints?.[type]||{};
    for(const k of ['minChars','bodyMax','scale','count']){
      if(c[k] && (!Number.isSafeInteger(+c[k]) || +c[k]<(k==='count'?1:0)))return '长度、数量和小数位数须填写有效整数';
    }
    if(c.sizeMB && !(Number.isFinite(+c.sizeMB)&&+c.sizeMB>0))return '文件大小上限须大于 0';
    if(type==='字符串' && +(c.minChars||0)>(rule.maxLength??2048))return '最小长度不能超过最大长度';
    if(c.domains && splitList(c.domains).some(x=>!/^([a-z0-9-]+\.)+[a-z0-9-]+$/i.test(x)))return '请填写有效的邮箱域名';
    if(c.extensions && splitList(c.extensions).some(x=>!/^\.?[a-z0-9]+$/i.test(x)))return '请填写文件扩展名';
    const bounds=[c.min,c.max].map(v=>v ? temporal[type]?stamp(v,type):Number(v) : null);
    if(bounds.some(n=>n!==null && (!Number.isFinite(n)||type==='整数'&&!Number.isInteger(n))))return '请输入有效的范围边界';
    if(type!=='时分秒' && bounds.every(n=>n!==null) && bounds[0]>bounds[1])return '起始值不能大于结束值';
    return '';
  }
  function validate(rule,value,type){
    if(value==null||value==='')return '';
    const c=rule.constraints?.[type]||{};
    if(Array.isArray(value)){
      if(type==='枚举')return '枚举只能填写一个值';
      if(c.count && value.length>+c.count)return '最多允许 '+c.count+' 项';
      return value.map(v=>validate(rule,v,type)).find(Boolean)||'';
    }
    const v=String(value);
    if(type==='枚举' && rule.enabled && !rule.values.includes(v))return '允许值为：'+rule.values.join('、');
    if(type==='字符串'||type==='富文本'){
      const text=type==='富文本'?new DOMParser().parseFromString(v,'text/html').body.textContent:v;
      const length=Array.from(text).length, max=type==='字符串'?(rule.maxLength??2048):c.bodyMax;
      if(c.minChars && length<+c.minChars)return '至少需要 '+c.minChars+' 个字符';
      if(max!==undefined && max!=='' && length>+max)return '最多允许 '+max+' 个字符';
    }
    if(numeric(type)||temporal[type]){
      if(numeric(type)&&!(type==='整数'?/^[+-]?\d+$/:/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/).test(v))return '请输入有效的'+type;
      const parse=x=>temporal[type]?stamp(x,type):Number(x);
      const n=parse(v),lo=c.min?parse(c.min):-Infinity,hi=c.max?parse(c.max):Infinity;
      if(!Number.isFinite(n))return '请输入有效的'+type;
      if(lo>hi && type==='时分秒' ? n<lo && n>hi : n<lo || n>hi)return '取值超出允许范围';
      if(c.scale && (v.split('.')[1]||'').length>+c.scale)return '最多允许 '+c.scale+' 位小数';
    }
    if(type==='布尔' && !['true','false'].includes(v))return '请选择是或否';
    if(type==='邮箱'){
      if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))return '请输入有效的邮箱地址';
      if(c.domains && !splitList(c.domains).includes(v.split('@')[1].toLowerCase()))return '邮箱域名不在允许范围内';
    }
    if(type==='实体引用' && !refs[c.target]?.includes(v))return '请选择关联实体类型下的已有实例';
    if(attachment(type)){
      const ext=value.name?.split('.').pop().toLowerCase();
      if(!ext || !Number.isFinite(value.size))return '请选择有效文件';
      if(type==='图片' && !String(value.type).startsWith('image/'))return '请选择图片';
      if(c.extensions && !splitList(c.extensions).map(x=>x.replace(/^\./,'')).includes(ext))return value.name+' 的格式不在允许范围内';
      if(c.sizeMB && value.size>+c.sizeMB*1048576)return value.name+' 超过大小上限';
    }
    return '';
  }
  function open({object, fields, allFields=fields, read, save}) {
    const dialog = document.createElement('dialog');
    dialog.className = 'attribute-rule-dialog';
    dialog.setAttribute('aria-label','属性配置');
    dialog.innerHTML = `<header><div><small>${escape(object)}</small><h2>属性配置</h2></div><button aria-label="关闭" data-close>×</button></header>
      <main><div class="ar-context">${fields.length === 1 ? '<strong>'+escape(fields[0].name)+'</strong>' : '<select aria-label="选择属性" data-field>'+fields.map((f,i)=>'<option value="'+i+'">'+escape(f.name)+'</option>').join('')+'</select>'}<code></code><small data-type></small></div>
      <div data-type-rules></div>
      <label data-length>文本最大长度（字符数，上限 65535）<input type="number" min="1" max="65535"></label>
      <div class="ar-default"><b>默认值</b><div data-default-host></div></div>
      <div data-format-controls></div>
      <section data-enum-options><b>允许值（枚举）</b><div class="ar-rows"></div><button data-add>＋ 添加枚举值</button></section>
      <section data-settings><label>是否可见<input data-visible type="checkbox" role="switch"></label>
      <label>设置主要展示属性（在卡片或者摘要中优先展示）<input data-featured type="checkbox" role="switch"></label>
      <label data-lines>多行输入<input data-multiline type="checkbox" role="switch"></label>
      <b>条件样式 (Color Rule)</b><div data-colors></div><button data-color-add>＋ 添加规则</button></section><p role="alert"></p></main>
      <footer><button data-close>取消</button><button class="primary" data-save>保存</button></footer>`;
    document.body.append(dialog);
    const get = selector => dialog.querySelector(selector);
    let index = 0;
    const drafts = fields.map(f => {
      const rule = read(f) || {enabled:f.type==='枚举',values:[],defaultValue:''};
      return {...structuredClone(rule),constraints:structuredClone(rule.constraints||{}),values:[...(rule.values||[])],colors:(rule.colors||[]).map(c=>({...c})),dirty:false};
    });
    const current=()=>drafts[index];
    function renderRows(){
      get('.ar-rows').innerHTML=current().values.map((v,i)=>`<div class="ar-row"><input data-row="${i}" aria-label="枚举值 ${i+1}" value="${escape(v)}" placeholder="输入允许值"><button data-remove="${i}" aria-label="删除枚举值">×</button></div>`).join('');
      const candidates=allFields.filter(f=>f.type!=='实体引用');
      get('[data-colors]').innerHTML=current().colors.map((c,i)=>{
        const field=candidates.find(f=>f.api===(c.field||fields[index].api))||candidates[0];
        if(!field)return '';
        const operators=attachment(field.type)?[]:field.type==='布尔'?['等于']:
          numeric(field.type)||temporal[field.type]?['等于',...(numeric(field.type)?['不等于','属于','不属于']:[]),'大于','大于等于','小于','小于等于','介于','不介于']:
          ['等于','不等于','包含','不包含','开头为','结尾为'];
        operators.push('为空','非空');
        const op=operators.includes(c.operator)?c.operator:operators[0];
        const noValue=['为空','非空'].includes(op),range=['介于','不介于'].includes(op);
        const inputType=temporal[field.type]||(numeric(field.type)&&!['属于','不属于'].includes(op)?'number':'text');
        const valueControl=field.type==='布尔'?'<select data-condition="'+i+'"><option value="">请选择</option>'+optionsHtml(['是','否'],c.value)+'</select>':
          '<input data-condition="'+i+'" type="'+inputType+'" step="any" aria-label="匹配值" placeholder="匹配值" value="'+escape(c.value)+'">';
        return '<div class="ar-condition"><label>属性<select data-style-field="'+i+'">'+candidates.map(f=>'<option value="'+escape(f.api)+'" '+(f.api===field.api?'selected':'')+'>'+escape(f.name)+'</option>').join('')+'</select></label><label>操作符<select data-operator="'+i+'">'+optionsHtml(operators,op)+'</select></label>'+(noValue?'':'<label>匹配值'+valueControl+'</label>')+(range?'<label>结束值<input data-end="'+i+'" type="'+inputType+'" value="'+escape(c.end||'')+'"></label>':'')+'<label>显示颜色<input type="color" data-color="'+i+'" value="'+escape(c.color)+'"></label><button data-del-color="'+i+'">删除规则</button></div>';
      }).join('');
    }
    function updateTimeHint(f,d){
      const c=d.constraints?.[f.type]||{},hint=get('[data-time-hint]');
      if(hint)hint.textContent=c.min&&c.max&&stamp(c.min,f.type)>stamp(c.max,f.type)?'结束于次日':'';
    }
    function renderType(f,d){
      const c=d.constraints?.[f.type]||{};
      const options=list=>['<option value="">未设置</option>',...list.map(v=>'<option>'+escape(v)+'</option>')].join('');
      get('[data-type-rules]').innerHTML=controls(f.type,f.multi).map(([key,label,input,placeholder])=>{
        if(input==='choices'){
          const selected=splitList(c[key]).map(v=>normalizeChoice(f.type,v));
          const items=[...new Set([...choices[f.type],...selected])];
          return '<fieldset data-choices="'+key+'"><legend>'+label+'</legend><details class="ar-picker"><summary aria-label="'+label+'">'+escape(selected.join('、')||'请选择')+'</summary><div class="ar-panel"><div class="ar-options">'+items.map(v=>'<label><input type="checkbox" data-choice value="'+escape(v)+'" '+(selected.includes(v)?'checked':'')+'>'+escape(v)+'</label>').join('')+'</div><div class="ar-custom"><input data-custom aria-label="自定义选项" placeholder="'+(key==='domains'?'自定义域名，如 company.cn':'自定义扩展名，如 '+(f.type==='图片'?'avif':'xml'))+'"><button data-add-choice>添加</button></div></div></details></fieldset>';
        }
        return (
        '<label>'+label+(input==='select'?'<select data-limit="'+key+'">'+options(Object.keys(refs))+'</select>':
        '<input data-limit="'+key+'" type="'+input+'" step="'+(input==='number'?'any':'1')+'" placeholder="'+escape(placeholder||'可选')+'" value="'+escape(c[key]??'')+'">')+'</label>')}).join('')+
        (f.type==='时分秒'?'<small data-time-hint></small>':'');
      if(get('[data-limit=target]'))get('[data-limit=target]').value=c.target||'';
      updateTimeHint(f,d);
      const format=c.format||'常规';
      const formatHost=get('[data-format-controls]');
      function formatSelect(key,label,values,selected){
        return '<label>'+label+'<select data-format="'+key+'">'+optionsHtml(values,selected)+'</select></label>';
      }
      function formatText(key,label){
        return '<label>'+label+'<input data-format="'+key+'" value="'+escape(c[key]||'')+'" placeholder="请输入'+label+'"></label>';
      }
      formatHost.innerHTML=numeric(f.type)?formatSelect('format','格式配置',numberFormats,format)+
        (format==='标准单位'?formatText('unit','单位'):format==='货币'?formatSelect('currency','货币种类',currencies,c.currency||'人民币'):format==='前缀/后缀'?formatText('prefix','前缀')+formatText('suffix','后缀'):''):
        temporal[f.type]?formatSelect('format',f.type==='时分秒'?'时间格式':f.type+'格式',['未设置',...formatsByType[f.type]],c.format||'未设置'):'';
      if(f.type==='文件'){
        const panel=get('.ar-panel'),selected=splitList(c.extensions).map(v=>normalizeChoice('文件',v));
        panel.insertAdjacentHTML('afterbegin','<div class="ar-groups"><label><input data-group="不限" type="checkbox" '+(!selected.length?'checked':'')+'>不限</label>'+Object.entries(fileGroups).map(([name,exts])=>'<label title="'+exts.join(', ')+'"><input type="checkbox" data-group="'+name+'" '+(exts.every(v=>selected.includes(v))?'checked':'')+'>'+name+'</label>').join('')+'</div>');
        if(!selected.length)get('.ar-picker summary').textContent='不限';
      }
      renderDefault(f,d);
    }
    function renderDefault(f,d){
      const c=d.constraints?.[f.type]||{};
      const host=get('[data-default-host]');
      host.previousElementSibling.textContent=attachment(f.type)?'默认'+f.type+'类型':'默认值';
      if(listDefaults(f)){
        const values=asList(d.defaultValue);
        const domains=splitList(c.domains);
        host.innerHTML=values.map((v,i)=>{
          let editor;
          if(f.type==='邮箱'){
            const [local='',domain='']=String(v).split('@');
            editor='<input data-local placeholder="邮箱用户名" value="'+escape(local)+'">@<select data-domain><option value="">选择域名</option>'+optionsHtml(domains,domain)+'</select>';
          }else if(f.type==='富文本'||f.type==='字符串'&&d.multiline){
            editor='<textarea data-list-value placeholder="请输入默认值">'+escape(v)+'</textarea>';
          }else editor='<input data-list-value type="'+(temporal[f.type]||(numeric(f.type)?'number':'text'))+'" step="'+(f.type==='小数'?'any':'1')+'" value="'+escape(v)+'">';
          return '<div class="ar-row" data-default-row="'+i+'">'+editor+'<button data-remove-default="'+i+'" aria-label="删除默认值">−</button></div>';
        }).join('')+'<button data-add-default '+(f.type==='邮箱'&&!domains.length?'disabled':'')+'>＋ 添加默认值</button>';
        return;
      }
      if(f.type==='邮箱'){
        const [local='',domain='']=String(d.defaultValue||'').split('@');
        const allowed=splitList(c.domains);
        host.innerHTML='<div class="ar-email"><input data-mail-local aria-label="邮箱用户名" placeholder="邮箱用户名"><span>@</span><select data-mail-domain aria-label="默认邮箱域名"><option value="">选择域名</option>'+allowed.map(v=>'<option>'+escape(v)+'</option>').join('')+'</select></div>';
        get('[data-mail-local]').value=local;
        get('[data-mail-domain]').value=domain.toLowerCase();
        get('[data-mail-domain]').disabled=get('[data-mail-local]').disabled=!allowed.length;
        if(!allowed.length)host.insertAdjacentHTML('beforeend','<small>请先勾选允许的邮箱域名</small>');
        if(!allowed.length && d.defaultValue)host.insertAdjacentHTML('beforeend','<small>已保存：'+escape(d.defaultValue)+'</small> <button data-clear-files>清除</button>');
        return;
      }
      if(attachment(f.type)){
        const formats=splitList(c.extensions).map(v=>normalizeChoice(f.type,v));
        if(Array.isArray(d.defaultValue)){
          const previous=d.defaultValue[0]?.name?.split('.').pop().toLowerCase();
          d.defaultValue=formats.includes(previous)?previous:'';
        }
        host.innerHTML='<select aria-label="默认'+f.type+'类型" data-default-input '+(formats.length?'':'disabled')+'><option value="">'+(formats.length?'未设置':'请先选择允许的格式')+'</option>'+formats.map(v=>'<option>'+escape(v)+'</option>').join('')+'</select>';
        get('[data-default-input]').value=d.defaultValue||'';
        return;
      }
      if(f.type==='布尔'){
        host.innerHTML='<div class="ar-bool">'+[['true','是'],['false','否']].map(([v,label])=>'<label><input type="radio" name="ar-bool" data-default-input value="'+v+'" '+(String(d.defaultValue)===v?'checked':'')+'>'+label+'</label>').join('')+'</div>';return;
      }
      else if(f.type==='实体引用')host.innerHTML='<select data-default-input><option value="">未设置</option>'+(refs[c.target]||[]).map(v=>'<option>'+escape(v)+'</option>').join('')+'</select>';
      else if(f.type==='富文本'||f.type==='字符串'&&d.multiline)host.innerHTML='<textarea data-default-input rows="4" placeholder="请输入默认值"></textarea>';
      else host.innerHTML='<input data-default-input placeholder="请输入默认值" type="'+(temporal[f.type]||(numeric(f.type)?'number':'text'))+'" step="'+(f.type==='小数'?'any':'1')+'">';
      get('[data-default-input]').setAttribute('aria-label','默认值');
      get('[data-default-input]').value=d.defaultValue??'';
    }
    function render(){
      const d=current(),f=fields[index];
      get('[data-enum-options]').hidden=f.type!=='枚举';get('code').textContent=f.api;get('[data-type]').textContent=f.type;
      renderType(f,d);
      get('[data-visible]').checked=d.visible!==false;get('[data-featured]').checked=!!d.featured;
      get('[data-multiline]').checked=!!d.multiline;get('[data-length] input').value=d.maxLength??2048;
      get('[data-length]').hidden=get('[data-lines]').hidden=f.type!=='字符串';
      for(const el of [get('[data-colors]'),get('[data-colors]').previousElementSibling,get('[data-color-add]')])el.hidden=attachment(f.type);
      get('[role=alert]').textContent='';renderRows();
    }
    dialog.oninput=e=>{
      const d=current(),t=e.target,f=fields[index];
      if(t.matches('[data-field]'))return;
      if(t.matches('[data-custom]'))return;
      d.dirty=true;
      if(t.dataset.format){
        const c=d.constraints[f.type]??={};c[t.dataset.format]=t.value;
        if(t.dataset.format==='format')renderType(f,d);
      }
      const row=t.closest('[data-default-row]');
      if(row){
        const values=asList(d.defaultValue).slice();
        values[+row.dataset.defaultRow]=f.type==='邮箱'?row.querySelector('[data-local]').value+'@'+row.querySelector('[data-domain]').value:t.value;
        d.defaultValue=values;
      }
      if(t.dataset.group){
        const exts=fileGroups[t.dataset.group];
        for(const box of dialog.querySelectorAll('[data-choice]')){
          if(!exts)box.checked=false;
          else if(exts.includes(box.value))box.checked=t.checked;
        }
      }
      if(t.matches('[data-choice],[data-group]')){
        const key=t.closest('fieldset').dataset.choices;
        const allowed=Array.from(dialog.querySelectorAll('[data-choice]:checked'),el=>el.value);
        const c=d.constraints[f.type]??={};
        c[key]=allowed.join(',');
        get('.ar-picker summary').textContent=allowed.join('、')||(f.type==='文件'?'不限':'请选择');
        for(const box of dialog.querySelectorAll('[data-group]'))box.checked=box.dataset.group==='不限'?!allowed.length:fileGroups[box.dataset.group].every(v=>allowed.includes(v));
        if(f.type==='邮箱'){
          const valid=v=>allowed.includes(String(v).split('@')[1]?.toLowerCase());
          d.defaultValue=listDefaults(f)?asList(d.defaultValue).filter(valid):valid(d.defaultValue)?d.defaultValue:'';
          renderDefault(f,d);
        }else{
          if(!allowed.includes(d.defaultValue))d.defaultValue='';
          renderDefault(f,d);
        }
      }
      if(t.matches('[data-mail-local],[data-mail-domain]')){
        const local=get('[data-mail-local]').value.trim(),domain=get('[data-mail-domain]').value;
        d.defaultValue=local||domain?local+'@'+domain:'';
      }
      if(t.dataset.row!==undefined)d.values[+t.dataset.row]=t.value;
      if(t.dataset.condition!==undefined)d.colors[+t.dataset.condition].value=t.value;
      if(t.dataset.end!==undefined)d.colors[+t.dataset.end].end=t.value;
      if(t.dataset.styleField!==undefined||t.dataset.operator!==undefined){
        const rule=d.colors[Number(t.dataset.styleField??t.dataset.operator)];
        if(t.dataset.styleField!==undefined){rule.field=t.value;rule.operator=attachment(allFields.find(f=>f.api===t.value)?.type)?'为空':'等于'}
        else rule.operator=t.value;
        rule.value='';rule.end='';renderRows();
      }
      if(t.dataset.color!==undefined)d.colors[+t.dataset.color].color=t.value;
      if(t.dataset.limit){
        d.constraints??={};d.constraints[f.type]??={};d.constraints[f.type][t.dataset.limit]=t.value;
        if(t.dataset.limit==='target'){d.defaultValue='';renderType(f,d)}
        updateTimeHint(f,d);
      }
      if(t.matches('[data-default-input]')){
        d.defaultValue=t.value;
      }
      if(t.matches('[data-length] input'))d.maxLength=Number(t.value);
      for(const key of ['visible','featured','multiline'])if(key in t.dataset)d[key]=t.checked;
      if(t.matches('[data-multiline]'))renderDefault(f,d);
      get('[role=alert]').textContent='';
    };
    if(get('[data-field]'))get('[data-field]').onchange=e=>{index=Number(e.target.value);render()};
    function add(){current().dirty=true;current().values.push('');renderRows();get('.ar-row:last-child [data-row]')?.focus()}
    dialog.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing&&e.target.matches('[data-row]')){e.preventDefault();add()}};
    dialog.onclick=e=>{
      if(!e.target.closest('.ar-picker'))get('.ar-picker')?.removeAttribute('open');
      const btn=e.target.closest('button');if(!btn)return;
      const d=current();
      if(btn.hasAttribute('data-add-default')||btn.hasAttribute('data-remove-default')){
        const values=asList(d.defaultValue).slice();
        if(btn.hasAttribute('data-add-default'))values.push('');
        else values.splice(Number(btn.dataset.removeDefault),1);
        d.defaultValue=values;d.dirty=true;renderDefault(fields[index],d);return;
      }
      if(btn.hasAttribute('data-add-choice')){
        const group=btn.closest('fieldset'),input=get('[data-custom]'),type=fields[index].type;
        const v=normalizeChoice(type,input.value.trim().toLowerCase());
        const valid=type==='邮箱'?/^([a-z0-9-]+\.)+[a-z0-9-]+$/.test(v):/^[a-z0-9]+$/.test(v);
        if(!valid){get('[role=alert]').textContent=type==='邮箱'?'请输入有效的域名':'请输入有效的扩展名';input.focus();return}
        let box=Array.from(group.querySelectorAll('[data-choice]')).find(el=>el.value===v);
        if(!box){
          group.querySelector('.ar-options').insertAdjacentHTML('beforeend','<label><input type="checkbox" data-choice value="'+escape(v)+'">'+escape(v)+'</label>');
          box=group.querySelector('.ar-options label:last-child input');
        }
        box.checked=true;box.dispatchEvent(new Event('input',{bubbles:true}));input.value='';return;
      }
      if(btn.hasAttribute('data-clear-files')){d.defaultValue='';d.dirty=true;renderType(fields[index],d);return}if(btn.hasAttribute('data-close'))return dialog.close();
      if(btn.hasAttribute('data-add'))return add();
      if(btn.dataset.remove!==undefined){d.values.splice(+btn.dataset.remove,1);d.dirty=true;renderRows();return}
      if(btn.hasAttribute('data-color-add')){d.colors.push({value:'',color:'#155eef'});d.dirty=true;renderRows();return}
      if(btn.dataset.delColor!==undefined){d.colors.splice(+btn.dataset.delColor,1);d.dirty=true;renderRows();return}
      if(!btn.hasAttribute('data-save'))return;
      const changes=[];
      for(const [i,draft] of drafts.entries()){
        if(!draft.dirty&&i!==index)continue;
        const {dirty,...rule}=draft;
        rule.values=rule.values.map(v=>v.trim());rule.enabled=fields[i].type==='枚举' && rule.values.length>0;
        const type=fields[i].type;
        if(listDefaults(fields[i]))rule.defaultValue=asList(rule.defaultValue).filter(v=>v!==''&&v!=='@');
        const activeValues=type==='枚举'?rule.values:[];
        const error=activeValues.includes('')?'请填写枚举值或删除空行':
          new Set(activeValues).size!==activeValues.length?'枚举值重复':
          configError(rule,type)||activeValues.map(v=>validate(rule,v,type)).find(Boolean)||
          (rule.defaultValue&&(attachment(type)?(splitList(rule.constraints[type]?.extensions).map(v=>normalizeChoice(type,v)).includes(rule.defaultValue)?'':'请选择允许的默认格式'):validate(rule,rule.defaultValue,type)))||
          (type==='字符串' && rule.maxLength!==undefined && (!Number.isInteger(rule.maxLength)||rule.maxLength<1||rule.maxLength>65535)?'文本最大长度须为 1 至 65535 的整数':'')||
          (type==='字符串'&&fields[i].publishedMax&&(rule.maxLength??2048)<fields[i].publishedMax?'已发布属性的文本最大长度不能小于 '+fields[i].publishedMax:'')||
          (!attachment(type)&&rule.colors.some(c=>!['为空','非空'].includes(c.operator)&&(!String(c.value??'').trim()||['介于','不介于'].includes(c.operator)&&!c.end))?'请填写条件样式的匹配值':'');
        if(error){index=i;if(get('[data-field]'))get('[data-field]').value=i;render();get('[role=alert]').textContent=error;return}
        changes.push([fields[i],rule]);
      }
      changes.forEach(([f,r])=>save(f,r));dialog.close();
    };
    dialog.onclose=()=>dialog.remove();
    render();dialog.showModal();
  }
  window.KnoraAttributeRules={open,validate,types};
  document.addEventListener('click',event=>{
    const btn=event.target.closest('[data-object-rules]');
    if(!btn)return;
    const kind=btn.dataset.objectRules, api=btn.dataset.api;
    const key='knora:attribute-rules:'+JSON.stringify([new URLSearchParams(location.search).get('project')||'personal',kind,api]);
    const read=()=>JSON.parse(localStorage.getItem(key)||'{}');
    const fields=kind==='relation'?[{name:'关系状态',api:'status',type:'字符串'},{name:'关系类型',api:'relation_type',type:'枚举'}]:[{name:'事件状态',api:'status',type:'字符串'},{name:'事件类型',api:'event_type',type:'枚举'}];
    open({object:btn.dataset.name,fields,read:f=>read()[f.api],save:(f,r)=>localStorage.setItem(key,JSON.stringify({...read(),[f.api]:r}))});
  });
})();


