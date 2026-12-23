/* ============================================================
   船用减速齿轮箱 · HUD 界面层
   window.HUD —— 全部界面元素由本文件创建到 #hud-root 内
   纯 ES5 全局脚本，无外部依赖、无字体、无图片
   ============================================================ */
(function () {
  'use strict';

  var ROOT = null;
  var el = {};          // 主要节点引用
  var state = {
    parts: [],
    explode: 0,
    selected: null,
    section: 'all',
    labels: true,
    wire: false,
    spin: false,
    playing: false,
    drawerOpen: false,
    cardOpen: false
  };
  var cb = { onExplode: null, onSelect: null, onCommand: null };
  var toastTimer = [];

  /* ---------------- 工具 ---------------- */
  function mk(tag, cls, txt) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (txt != null) n.textContent = txt;
    return n;
  }
  function on(node, evt, fn) {
    if (node) node.addEventListener(evt, fn, false);
  }
  function clearTimer(i) {
    if (toastTimer[i]) {
      clearTimeout(toastTimer[i]);
      toastTimer[i] = null;
    }
  }
  function cmd(c, v) {
    if (typeof cb.onCommand === 'function') cb.onCommand(c, v);
  }

  /* ---------------- 构建界面 ---------------- */
  function build() {
    if (ROOT) return;
    ROOT = document.getElementById('hud-root');
    if (!ROOT) return;

    /* ---------- 顶部 ---------- */
    var top = mk('div', 'hud-top');
    var brand = mk('div', 'hud-brand');
    var title = mk('div', 'hud-title');
    title.appendChild(document.createTextNode('船用减速齿轮箱'));
    var badge = mk('span', 'hud-badge', 'GEARBOX');
    title.appendChild(badge);
    brand.appendChild(title);
    el.status = mk('div', 'hud-status', '二级斜齿 · 1800 kW · i=4.5');
    brand.appendChild(el.status);
    top.appendChild(brand);

    el.btnList = mk('button', 'hud-btn');
    el.btnList.type = 'button';
    el.btnList.setAttribute('aria-label', '零件清单');
    el.btnList.appendChild(mk('span', 'ico', '▤'));
    el.btnList.appendChild(mk('span', null, '零件'));
    top.appendChild(el.btnList);
    ROOT.appendChild(top);

    /* ---------- 进度条 ---------- */
    el.progress = mk('div', 'hud-progress');
    el.progressBar = mk('i');
    el.progress.appendChild(el.progressBar);
    ROOT.appendChild(el.progress);

    /* ---------- 底部主控 ---------- */
    var bottom = mk('div', 'hud-bottom');
    var inner = mk('div', 'hud-inner');

    // 爆炸滑块
    var srow = mk('div', 'hud-slider-row');
    srow.appendChild(mk('span', 'hud-slider-label', '合箱'));
    el.range = mk('input', 'hud-range');
    el.range.type = 'range';
    el.range.min = '0';
    el.range.max = '1000';
    el.range.value = '0';
    el.range.step = '1';
    el.range.setAttribute('aria-label', '爆炸程度');
    srow.appendChild(el.range);
    el.pct = mk('span', 'hud-pct');
    el.pctNum = document.createTextNode('0');
    el.pct.appendChild(el.pctNum);
    el.pct.appendChild(mk('small', null, '%'));
    srow.appendChild(el.pct);
    inner.appendChild(srow);

    // 动作按钮
    var acts = mk('div', 'hud-actions');

    el.btnAuto = mk('button', 'hud-act primary');
    el.btnAuto.type = 'button';
    el.btnAuto.appendChild(mk('span', 'ico', '✦'));
    el.btnAutoTxt = mk('span', null, '自动爆炸');
    el.btnAuto.appendChild(el.btnAutoTxt);
    acts.appendChild(el.btnAuto);

    el.btnAsm = mk('button', 'hud-act');
    el.btnAsm.type = 'button';
    el.btnAsm.appendChild(mk('span', 'ico', '⟲'));
    el.btnAsm.appendChild(mk('span', null, '装配复位'));
    acts.appendChild(el.btnAsm);

    el.btnReset = mk('button', 'hud-act');
    el.btnReset.type = 'button';
    el.btnReset.appendChild(mk('span', 'ico', '◉'));
    el.btnReset.appendChild(mk('span', null, '复位视角'));
    acts.appendChild(el.btnReset);
    inner.appendChild(acts);

    // 视角
    var seg = mk('div', 'hud-seg');
    var views = [
      ['all', '全部'],
      ['input', '输入轴'],
      ['intermediate', '中间轴'],
      ['output', '输出轴']
    ];
    el.segBtns = {};
    for (var i = 0; i < views.length; i++) {
      (function (key, label) {
        var b = mk('button', null, label);
        b.type = 'button';
        b.setAttribute('data-sec', key);
        if (key === 'all') b.className = 'on';
        on(b, 'click', function () {
          state.section = key;
          setSection(key);
          cmd('section', key);
        });
        seg.appendChild(b);
        el.segBtns[key] = b;
      })(views[i][0], views[i][1]);
    }
    inner.appendChild(seg);

    // 开关
    var togs = mk('div', 'hud-toggles');
    var toggles = [
      ['labels', '标注', true],
      ['ghost', '透视', false],
      ['rotate', '转动', false],
      ['wire', '线框', false],
      ['spin', '环绕', false]
    ];
    el.togBtns = {};
    for (var t = 0; t < toggles.length; t++) {
      (function (key, label, def) {
        var b = mk('button', 'hud-tog' + (def ? ' on' : ''));
        b.type = 'button';
        b.appendChild(mk('span', 'dot'));
        b.appendChild(mk('span', null, label));
        on(b, 'click', function () {
          var v = !state[key];
          state[key] = v;
          b.classList.toggle('on', v);
          cmd(key, v);
        });
        togs.appendChild(b);
        el.togBtns[key] = b;
      })(toggles[t][0], toggles[t][1], toggles[t][2]);
    }
    inner.appendChild(togs);

    bottom.appendChild(inner);
    ROOT.appendChild(bottom);

    /* ---------- 信息卡 ---------- */
    el.card = mk('div', 'hud-card');
    var head = mk('div', 'hud-card-head');
    var titles = mk('div', 'hud-card-titles');
    el.cardName = mk('div', 'hud-card-name', '—');
    el.cardEn = mk('div', 'hud-card-en', '');
    titles.appendChild(el.cardName);
    titles.appendChild(el.cardEn);
    head.appendChild(titles);
    el.btnClose = mk('button', 'hud-close', '✕');
    el.btnClose.type = 'button';
    el.btnClose.setAttribute('aria-label', '关闭');
    head.appendChild(el.btnClose);
    el.card.appendChild(head);

    el.cardTags = mk('div', 'hud-card-tags');
    el.card.appendChild(el.cardTags);

    el.cardBody = mk('div', 'hud-card-body');
    el.card.appendChild(el.cardBody);

    var foot = mk('div', 'hud-card-foot');
    el.btnPrev = mk('button', 'hud-nav', '‹');
    el.btnPrev.type = 'button';
    el.btnPrev.setAttribute('aria-label', '上一件');
    foot.appendChild(el.btnPrev);
    el.count = mk('div', 'hud-count');
    el.countTxt = document.createTextNode('第 1 / 25 件');
    el.count.appendChild(el.countTxt);
    foot.appendChild(el.count);
    el.btnNext = mk('button', 'hud-nav', '›');
    el.btnNext.type = 'button';
    el.btnNext.setAttribute('aria-label', '下一件');
    foot.appendChild(el.btnNext);
    el.card.appendChild(foot);
    ROOT.appendChild(el.card);

    /* ---------- 遮罩 + 抽屉 ---------- */
    el.scrim = mk('div', 'hud-scrim');
    ROOT.appendChild(el.scrim);

    el.drawer = mk('div', 'hud-drawer');
    var dhead = mk('div', 'hud-drawer-head');
    var dtitle = mk('div', 'hud-drawer-title');
    dtitle.appendChild(document.createTextNode('零件清单'));
    el.drawerSub = mk('div', 'hud-drawer-sub', '共 25 个零件 · 5 个总成');
    dtitle.appendChild(el.drawerSub);
    dhead.appendChild(dtitle);
    el.btnDrawerClose = mk('button', 'hud-close', '✕');
    el.btnDrawerClose.type = 'button';
    el.btnDrawerClose.setAttribute('aria-label', '关闭清单');
    dhead.appendChild(el.btnDrawerClose);
    el.drawer.appendChild(dhead);
    el.drawerBody = mk('div', 'hud-drawer-body');
    el.drawer.appendChild(el.drawerBody);
    ROOT.appendChild(el.drawer);

    /* ---------- Toast ---------- */
    el.toasts = mk('div', 'hud-toasts');
    ROOT.appendChild(el.toasts);

    /* ---------- 装配中 ---------- */
    el.busy = mk('div', 'hud-busy');
    el.busy.appendChild(mk('span', 'hud-spin'));
    el.busy.appendChild(mk('span', null, '装配中…'));
    ROOT.appendChild(el.busy);

    /* ---------- 事件 ---------- */
    on(el.range, 'input', function () {
      var v = parseFloat(el.range.value) / 1000;
      state.explode = v;
      paintSlider(v);
      if (typeof cb.onExplode === 'function') cb.onExplode(v);
    });

    on(el.btnAuto, 'click', function () { cmd('auto'); });
    on(el.btnAsm, 'click', function () { cmd('assemble'); });
    on(el.btnReset, 'click', function () { cmd('reset'); });
    on(el.btnList, 'click', function () { toggleDrawer(); });
    on(el.btnDrawerClose, 'click', function () { toggleDrawer(false); });
    on(el.scrim, 'click', function () { toggleDrawer(false); });
    on(el.btnClose, 'click', function () {
      hidePart();
      cmd('close');
    });
    on(el.btnPrev, 'click', function () { cmd('prev'); });
    on(el.btnNext, 'click', function () { cmd('next'); });

    on(document, 'keydown', function (e) {
      if (e.key === 'Escape') {
        if (state.drawerOpen) toggleDrawer(false);
        else if (state.cardOpen) hidePart();
      }
    });
  }

  /* ---------------- 滑块绘制 ---------------- */
  function paintSlider(v) {
    if (el.range) {
      el.range.style.setProperty('--fill', (v * 100).toFixed(1) + '%');
    }
    if (el.pctNum) {
      el.pctNum.nodeValue = String(Math.round(v * 100));
    }
  }

  /* ---------------- 抽屉 ---------------- */
  function toggleDrawer(force) {
    var open = typeof force === 'boolean' ? force : !state.drawerOpen;
    state.drawerOpen = open;
    if (el.drawer) el.drawer.classList.toggle('on', open);
    if (el.scrim) el.scrim.classList.toggle('on', open);
  }

  /* ---------------- 列表 ---------------- */
  function buildList(parts) {
    if (!el.drawerBody) return;
    el.drawerBody.textContent = '';
    var groups = [];
    var map = {};
    for (var i = 0; i < parts.length; i++) {
      var g = parts[i].group || '其他';
      if (!map[g]) {
        map[g] = [];
        groups.push(g);
      }
      map[g].push({ p: parts[i], idx: i });
    }
    var order = ['箱体', '输入轴', '中间轴', '输出轴', '附件'];
    groups.sort(function (a, b) {
      var ia = order.indexOf(a), ib = order.indexOf(b);
      if (ia < 0) ia = 99;
      if (ib < 0) ib = 99;
      return ia - ib;
    });

    el.itemBtns = {};
    for (var gi = 0; gi < groups.length; gi++) {
      var gname = groups[gi];
      var gh = mk('div', 'hud-group');
      gh.appendChild(document.createTextNode(gname));
      gh.appendChild(mk('i', null, String(map[gname].length)));
      el.drawerBody.appendChild(gh);

      for (var k = 0; k < map[gname].length; k++) {
        (function (rec) {
          var b = mk('button', 'hud-item');
          b.type = 'button';
          b.setAttribute('data-id', rec.p.id);
          b.appendChild(mk('span', 'n', String(rec.idx + 1)));
          b.appendChild(mk('span', 't', rec.p.name || rec.p.id));
          if (rec.p.qty && rec.p.qty > 1) {
            b.appendChild(mk('span', 'q', '×' + rec.p.qty));
          }
          on(b, 'click', function () {
            toggleDrawer(false);
            if (typeof cb.onSelect === 'function') cb.onSelect(rec.p.id);
          });
          el.drawerBody.appendChild(b);
          el.itemBtns[rec.p.id] = b;
        })(map[gname][k]);
      }
    }
  }

  function markItem(id) {
    if (!el.itemBtns) return;
    for (var k in el.itemBtns) {
      if (!el.itemBtns.hasOwnProperty(k)) continue;
      el.itemBtns[k].classList.toggle('on', k === id);
    }
  }

  /* ---------------- 信息卡渲染 ---------------- */
  function renderCard(part, info) {
    if (!part) return;
    if (el.cardName) el.cardName.textContent = part.name || part.id;
    if (el.cardEn) el.cardEn.textContent = part.en || '';

    if (el.cardTags) {
      el.cardTags.textContent = '';
      if (part.group) el.cardTags.appendChild(mk('span', 'hud-tag', part.group));
      if (part.qty) el.cardTags.appendChild(mk('span', 'hud-tag', '数量 ×' + part.qty));
      if (part.material) {
        el.cardTags.appendChild(mk('span', 'hud-tag hi', part.material));
      }
    }

    if (el.cardBody) {
      el.cardBody.textContent = '';
      var specs = part.specs || [];
      if (specs.length) {
        var tb = mk('table', 'hud-specs');
        var tbody = mk('tbody');
        for (var i = 0; i < specs.length; i++) {
          var tr = mk('tr');
          tr.appendChild(mk('td', null, specs[i][0]));
          tr.appendChild(mk('td', null, specs[i][1]));
          tbody.appendChild(tr);
        }
        tb.appendChild(tbody);
        el.cardBody.appendChild(tb);
      }
      if (part.role) {
        var n1 = mk('div', 'hud-note');
        n1.appendChild(mk('span', 'k', '作用'));
        n1.appendChild(mk('span', null, part.role));
        el.cardBody.appendChild(n1);
      }
      if (part.note) {
        var n2 = mk('div', 'hud-note warn');
        n2.appendChild(mk('span', 'k', '要点'));
        n2.appendChild(mk('span', null, part.note));
        el.cardBody.appendChild(n2);
      }
      el.cardBody.scrollTop = 0;
    }

    if (el.countTxt && info) {
      var idx = typeof info.index === 'number' ? info.index + 1 : 1;
      var tot = info.total || (state.parts ? state.parts.length : 25);
      el.countTxt.nodeValue = '第 ' + idx + ' / ' + tot + ' 件';
    }
  }

  function hidePart() {
    state.selected = null;
    if (el.card) el.card.classList.remove('on');
    state.cardOpen = false;
    markItem(null);
  }

  function setSection(name) {
    state.section = name || 'all';
    if (!el.segBtns) return;
    for (var k in el.segBtns) {
      if (!el.segBtns.hasOwnProperty(k)) continue;
      el.segBtns[k].classList.toggle('on', k === state.section);
    }
  }

  function setToggle(name, v) {
    if (!el.togBtns || !el.togBtns[name]) return;
    state[name] = !!v;
    el.togBtns[name].classList.toggle('on', !!v);
  }

  /* ---------------- 公开 API ---------------- */
  var HUD = {
    init: function (opts) {
      opts = opts || {};
      build();
      state.parts = opts.parts || [];
      cb.onExplode = opts.onExplode || null;
      cb.onSelect = opts.onSelect || null;
      cb.onCommand = opts.onCommand || null;

      buildList(state.parts);
      if (el.drawerSub) {
        el.drawerSub.textContent = '共 ' + state.parts.length + ' 个零件';
      }
      paintSlider(0);
      return HUD;
    },

    setExplode: function (v) {
      v = Math.max(0, Math.min(1, v || 0));
      state.explode = v;
      if (el.range) el.range.value = String(Math.round(v * 1000));
      paintSlider(v);
    },

    showPart: function (part, info) {
      if (!part) return;
      state.selected = part.id;
      renderCard(part, info);
      if (el.card) el.card.classList.add('on');
      state.cardOpen = true;
      markItem(part.id);
    },

    hidePart: hidePart,

    toast: function (msg, kind) {
      if (!el.toasts) return;
      kind = kind || 'info';
      var n = mk('div', 'hud-toast ' + kind);
      n.appendChild(mk('span', 'd'));
      n.appendChild(mk('span', null, String(msg)));
      el.toasts.appendChild(n);
      while (el.toasts.children.length > 2) {
        el.toasts.removeChild(el.toasts.firstChild);
      }
      var idx = toastTimer.length;
      toastTimer[idx] = setTimeout(function () {
        n.classList.add('out');
        setTimeout(function () {
          if (n.parentNode) n.parentNode.removeChild(n);
        }, 260);
        clearTimer(idx);
      }, 2500);
    },

    setStatus: function (text) {
      if (el.status) el.status.textContent = text == null ? '' : String(text);
    },

    setProgress: function (p) {
      if (!el.progress || !el.progressBar) return;
      p = Math.max(0, Math.min(1, p || 0));
      el.progressBar.style.width = (p * 100).toFixed(1) + '%';
      if (p <= 0 || p >= 1) {
        el.progress.classList.remove('on');
      } else {
        el.progress.classList.add('on');
      }
    },

    setAssembling: function (v) {
      if (!ROOT) return;
      ROOT.classList.toggle('assembling', !!v);
    },

    setSection: setSection,
    setToggle: setToggle,

    setPlaying: function (v) {
      state.playing = !!v;
      if (!el.btnAutoTxt) return;
      el.btnAutoTxt.textContent = v ? '停止演示' : '自动爆炸';
      if (el.btnAuto) {
        el.btnAuto.classList.toggle('primary', !v);
      }
    },

    setLabels: function (v) { setToggle('labels', v); },
    setWire: function (v) { setToggle('wire', v); },
    setSpin: function (v) { setToggle('spin', v); },

    toggleDrawer: toggleDrawer,
    isCardOpen: function () { return state.cardOpen; },
    isDrawerOpen: function () { return state.drawerOpen; }
  };

  window.HUD = HUD;
})();
