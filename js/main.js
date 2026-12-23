/* ============================================================
   船用减速齿轮箱 · 场景 / 交互 / HUD 接线
   ============================================================ */
(function () {
  'use strict';

  var canvas = document.getElementById('scene');
  var stage = document.getElementById('stage');
  var labelLayer = document.getElementById('labels');
  var bootEl = document.getElementById('boot');

  var renderer, scene, camera, controls, raycaster, pointer;
  var model, parts, byId;
  var explode = 0;
  var selectedId = null;
  var labelsOn = true, wireOn = false, spinOn = false;
  var playing = false;
  var rotateOn = false;        // 齿轮转动开关
  var housingGhost = false;    // 箱体透明（透视）开关
  var rotAngle = 0;            // 输入轴累计转角（弧度）
  var rotSpeed = 0.9;          // 输入轴角速度（rad/s，视觉速度）
  var GEAR = { z1: 29, z2: 76, z3: 38, z4: 65 };
  var focusIds = null;         // 聚焦的零件 id 集合；null = 全部
  var gestureAt = -1e9;        // 最近一次相机手势的时间戳
  var refitAfter = -1e9;       // 纯旋转后重新取景的时间点
  var clock;

  var BASE_DIR = new THREE.Vector3(0.78, 0.42, 1).normalize();
  var labelEls = {};
  var baseCenters = {};

  /* ---------------- 环境贴图（程序化） ---------------- */
  function makeEnvTexture() {
    var c = document.createElement('canvas');
    c.width = 512; c.height = 256;
    var ctx = c.getContext('2d');
    var g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0.0, '#1b2a3d');
    g.addColorStop(0.42, '#3d5470');
    g.addColorStop(0.55, '#8fa6bd');
    g.addColorStop(0.72, '#2b3a4c');
    g.addColorStop(1.0, '#0a0e13');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 512, 256);

    function blob(x, y, r, col, a) {
      var rg = ctx.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, 'rgba(' + col + ',' + a + ')');
      rg.addColorStop(1, 'rgba(' + col + ',0)');
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    blob(120, 54, 96, '255,255,255', 0.95);
    blob(360, 40, 78, '190,222,255', 0.8);
    blob(268, 116, 130, '255,196,110', 0.35);
    blob(470, 150, 90, '120,180,255', 0.4);

    var t = new THREE.CanvasTexture(c);
    t.mapping = THREE.EquirectangularReflectionMapping;
    t.encoding = THREE.sRGBEncoding;
    return t;
  }

  /* ---------------- 地面 ---------------- */
  function makeGround() {
    var c = document.createElement('canvas');
    c.width = c.height = 256;
    var ctx = c.getContext('2d');
    var rg = ctx.createRadialGradient(128, 128, 8, 128, 128, 128);
    rg.addColorStop(0, 'rgba(78,161,255,0.30)');
    rg.addColorStop(0.42, 'rgba(30,52,78,0.30)');
    rg.addColorStop(1, 'rgba(8,12,17,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, 256, 256);
    var tex = new THREE.CanvasTexture(c);
    tex.encoding = THREE.sRGBEncoding;

    var g = new THREE.Mesh(
      new THREE.PlaneGeometry(5200, 5200),
      new THREE.MeshBasicMaterial({
        map: tex, transparent: true, depthWrite: false, opacity: 0.95
      })
    );
    g.rotation.x = -Math.PI / 2;
    g.position.y = -900;
    return g;
  }

  /* ---------------- 网格 ---------------- */
  function makeGrid() {
    var grp = new THREE.Group();
    var size = 4400, div = 22;
    var geo = new THREE.BufferGeometry();
    var pos = [], i;
    for (i = 0; i <= div; i++) {
      var v = -size / 2 + size * i / div;
      pos.push(-size / 2, 0, v, size / 2, 0, v);
      pos.push(v, 0, -size / 2, v, 0, size / 2);
    }
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    var grid = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({
      color: 0x2a4a6e, transparent: true, opacity: 0.34
    }));
    grp.add(grid);
    grp.position.y = -898;
    return grp;
  }

  /* ---------------- 初始化 ---------------- */
  function init() {
    clock = new THREE.Clock();

    renderer = new THREE.WebGLRenderer({
      canvas: canvas, antialias: true, alpha: false,
      powerPreference: 'high-performance'
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.12;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x0b0f14);
    scene.fog = new THREE.FogExp2(0x0b0f14, 0.00016);

    camera = new THREE.PerspectiveCamera(42, 1, 10, 60000);

    // 环境贴图：PMREM 在部分软件渲染器上会导致着色器链接失败，
    // 这里直接跳过，改用多光源 + 较低金属度来表现金属质感。
    scene.environment = null;

    // 灯光
    var hemi = new THREE.HemisphereLight(0xb4cdec, 0x1a222c, 1.15);
    scene.add(hemi);

    var key = new THREE.DirectionalLight(0xfff3e0, 2.15);
    key.position.set(1600, 2200, 1500);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    key.shadow.camera.near = 600;
    key.shadow.camera.far = 7200;
    key.shadow.camera.left = -1700;
    key.shadow.camera.right = 1700;
    key.shadow.camera.top = 1700;
    key.shadow.camera.bottom = -1700;
    key.shadow.bias = -0.0012;
    key.shadow.normalBias = 6;
    scene.add(key);

    var rim = new THREE.DirectionalLight(0x7fb6ff, 1.55);
    rim.position.set(-1800, 900, -1600);
    scene.add(rim);

    var fill = new THREE.DirectionalLight(0xffc478, 0.85);
    fill.position.set(-900, -400, 1400);
    scene.add(fill);

    var top = new THREE.DirectionalLight(0xffffff, 0.75);
    top.position.set(200, 2600, -900);
    scene.add(top);

    var back = new THREE.DirectionalLight(0x9fc6ff, 0.5);
    back.position.set(400, -1200, -2000);
    scene.add(back);

    // 模型
    model = window.GearboxModel.build();
    parts = model.parts;
    byId = model.byId;
    scene.add(model.root);

    scene.add(makeGround());
    scene.add(makeGrid());

    // 每件零件的基准中心
    var tmp = new THREE.Box3();
    for (var i = 0; i < parts.length; i++) {
      tmp.setFromObject(parts[i].obj);
      baseCenters[parts[i].id] = tmp.getCenter(new THREE.Vector3());
    }

    // 控制器
    controls = new THREE.OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.075;
    controls.rotateSpeed = 0.72;
    controls.zoomSpeed = 0.85;
    controls.panSpeed = 0.7;
    controls.minDistance = 300;
    controls.maxDistance = 30000;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.minPolarAngle = Math.PI * 0.04;
    controls.autoRotateSpeed = 0.85;
    controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    // 用户真实手势后，短时间内不再自动取景，否则会和阻尼动画抢相机。
    // 纯旋转手势结束后重新取景：保留用户转到的角度，但把模型拉回画面内。
    // 缩放 / 平移是用户明确指定的视角，不动。
    var g0 = null;
    controls.addEventListener('start', function () {
      gestureAt = performance.now();
      g0 = { tgt: controls.target.clone(), dist: camera.position.distanceTo(controls.target) };
    });
    controls.addEventListener('end', function () {
      gestureAt = performance.now();
      if (!g0) return;
      var moved = controls.target.distanceTo(g0.tgt);
      var zoomed = Math.abs(camera.position.distanceTo(controls.target) - g0.dist);
      if (moved < 1 && zoomed < 1) refitAfter = gestureAt + 460;   // 纯旋转
      g0 = null;
    });
    raycaster = new THREE.Raycaster();
    pointer = new THREE.Vector2();

    buildSamples();
    resize();
    fitNow(BASE_DIR);

    buildLabels();
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', function () {
      setTimeout(onResize, 220);
    });

    // 便于自动化测试的只读钩子（不影响正常运行）
    window.__DBG = {
      ndc: function () {
        var mnx = 9, mxx = -9, mny = 9, mxy = -9;
        var v = new THREE.Vector3();
        for (var i = 0; i < parts.length; i++) {
          var p = parts[i];
          if (!p._corners) continue;
          for (var k = 0; k < 8; k++) {
            v.copy(p._corners[k]).add(p.obj.position).project(camera);
            if (v.z > 1 || v.z < -1) continue;
            if (v.x < mnx) mnx = v.x;
            if (v.x > mxx) mxx = v.x;
            if (v.y < mny) mny = v.y;
            if (v.y > mxy) mxy = v.y;
          }
        }
        var w = stage.clientWidth, h = stage.clientHeight;
        return {
          ndcX: [+mnx.toFixed(2), +mxx.toFixed(2)],
          ndcY: [+mny.toFixed(2), +mxy.toFixed(2)],
          pxW: Math.round((mxx - mnx) * 0.5 * w),
          pxH: Math.round((mxy - mny) * 0.5 * h)
        };
      },
      setExplode: function (v) {
        explode = v; autoTween = null; applyExplode(v);
        if (window.HUD) window.HUD.setExplode(v);
      },
      model: function () { return model; },
      state: function () {
        return {
          explode: explode, camTween: !!camTween,
          autoTween: !!autoTween, playing: playing, rotateOn: rotateOn,
          housingGhost: housingGhost, labelsOn: labelsOn, selectedId: selectedId,
          focus: focusIds ? Object.keys(focusIds).length : 0,
          insets: { top: insets.top, bottom: insets.bottom,
                    left: insets.left, right: insets.right },
          camDist: Math.round(camera.position.distanceTo(controls.target)),
          maxDistance: Math.round(controls.maxDistance)
        };
      },
      cam: function () { return camera; },
      hideParts: function (ids) {
        var hide = {};
        for (var i = 0; i < ids.length; i++) hide[ids[i]] = 1;
        model.root.traverse(function (o) {
          if (!o.isMesh) return;
          var q = o;
          while (q && !q.userData.partId) q = q.parent;
          if (q && hide[q.userData.partId]) o.visible = false;
          else if (q) o.visible = true;
        });
      },
      dump: function () {
        var W = stage.clientWidth, H = stage.clientHeight;
        var tris = [], cols = [], nrms = [];
        var v = new THREE.Vector3(), wp = new THREE.Vector3();
        model.root.updateMatrixWorld(true);
        model.root.traverse(function (o) {
          if (!o.isMesh || !o.geometry) return;
          if (!o.visible) return;
          var q = o;
          while (q) { if (q.visible === false) return; q = q.parent; }
          var g = o.geometry, pos = g.attributes.position;
          if (!pos) return;
          var idx = g.index, n = idx ? idx.count : pos.count;
          var col = (o.material && o.material.color) ? o.material.color.getHex() : 0x888888;
          var arr = [], wpArr = [];
          for (var i = 0; i < n; i++) {
            var k = idx ? idx.getX(i) : i;
            wp.fromBufferAttribute(pos, k).applyMatrix4(o.matrixWorld);
            wpArr.push(wp.x, wp.y, wp.z);
            v.copy(wp).project(camera);
            arr.push(v.x, v.y, v.z);
          }
          var nrm = [];
          for (var t = 0; t < n; t += 3) {
            var ax = wpArr[t*3], ay = wpArr[t*3+1], az = wpArr[t*3+2];
            var bx = wpArr[(t+1)*3], by = wpArr[(t+1)*3+1], bz = wpArr[(t+1)*3+2];
            var cx = wpArr[(t+2)*3], cy = wpArr[(t+2)*3+1], cz = wpArr[(t+2)*3+2];
            var ux = bx-ax, uy = by-ay, uz = bz-az;
            var vx = cx-ax, vy = cy-ay, vz = cz-az;
            var nx = uy*vz-uz*vy, ny = uz*vx-ux*vz, nz = ux*vy-uy*vx;
            var L = Math.sqrt(nx*nx+ny*ny+nz*nz) || 1;
            nx/=L; ny/=L; nz/=L;
            nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
          }
          tris.push(arr); cols.push(col); nrms.push(nrm);
        });
        return { W: W, H: H, tris: tris, cols: cols, normals: nrms,
                 campos: camera.position.toArray() };
      }
    };

    setupPicking();
    setupHUD();
    animate();

    setTimeout(function () {
      if (bootEl) {
        bootEl.classList.add('gone');
        setTimeout(function () {
          if (bootEl && bootEl.parentNode) bootEl.parentNode.removeChild(bootEl);
        }, 700);
      }
    }, 260);
  }

  /* ---------------- 尺寸 ---------------- */
  function onResize() {
    resize();
    if (parts) fitNow();
  }

  function resize() {
    var w = stage.clientWidth || window.innerWidth;
    var h = stage.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /* ---------------- 相机取景 ----------------
     做法：按当前爆炸值取每个零件的包围盒角点 → 投影到屏幕 →
     迭代求"刚好全放进可用区域（HUD 上下栏之间）"的相机距离和平移。
     每次爆炸值变化、窗口尺寸变化、聚焦变化都重新算，不依赖任何
     "用户是否动过相机"的标记。                                    */

  /* 每个零件的局部包围盒角点（相对零件原点），用于快速精确取景 */
  function buildSamples() {
    for (var pi = 0; pi < parts.length; pi++) {
      var part = parts[pi];
      var box = new THREE.Box3().setFromObject(part.obj);
      var c = box.getCenter(new THREE.Vector3());
      var mn = box.min, mx = box.max;
      var cs = [];
      for (var q = 0; q < 8; q++) {
        cs.push(new THREE.Vector3(
          ((q & 1) ? mx.x : mn.x) - part.obj.position.x,
          ((q & 2) ? mx.y : mn.y) - part.obj.position.y,
          ((q & 4) ? mx.z : mn.z) - part.obj.position.z
        ));
      }
      part._corners = cs;
      // 局部中心（相对零件原点）
      part._lc = c.sub(part.obj.position.clone());
    }
  }

  function fitPoints(pts, dir, availW, availH, biasX, biasY, aspect) {
    var fovV = camera.fov * Math.PI / 180;
    var tanV = Math.tan(fovV / 2);
    var tanH = tanV * aspect;

    var cx = 0, cy = 0, cz = 0, i;
    for (i = 0; i < pts.length; i++) { cx += pts[i].x; cy += pts[i].y; cz += pts[i].z; }
    cx /= pts.length; cy /= pts.length; cz /= pts.length;
    var radius = 0;
    for (i = 0; i < pts.length; i++) {
      var dx = pts[i].x - cx, dy = pts[i].y - cy, dz = pts[i].z - cz;
      var dd = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (dd > radius) radius = dd;
    }
    var ctr = new THREE.Vector3(cx, cy, cz);
    var dirN = dir.clone().normalize();
    var d = Math.max(radius, 200) / Math.sin(fovV / 2);

    function measure(dist) {
      var camPos = ctr.clone().add(dirN.clone().multiplyScalar(dist));
      var m = new THREE.Matrix4().lookAt(camPos, ctr, new THREE.Vector3(0, 1, 0));
      var right = new THREE.Vector3().setFromMatrixColumn(m, 0);
      var up = new THREE.Vector3().setFromMatrixColumn(m, 1);
      var fwd = new THREE.Vector3().setFromMatrixColumn(m, 2).negate();
      var minX = 1e9, maxX = -1e9, minY = 1e9, maxY = -1e9;
      for (var k = 0; k < pts.length; k++) {
        var ax = pts[k].x - camPos.x, ay = pts[k].y - camPos.y, az = pts[k].z - camPos.z;
        var depth = ax * fwd.x + ay * fwd.y + az * fwd.z;
        if (depth < 1) depth = 1;
        var px = (ax * right.x + ay * right.y + az * right.z) / (depth * tanH);
        var py = (ax * up.x + ay * up.y + az * up.z) / (depth * tanV);
        if (px < minX) minX = px;
        if (px > maxX) maxX = px;
        if (py < minY) minY = py;
        if (py > maxY) maxY = py;
      }
      return { right: right, up: up, minX: minX, maxX: maxX, minY: minY, maxY: maxY };
    }

    // 第一步：只调距离，让包围范围落在可用区域内
    for (var iter = 0; iter < 14; iter++) {
      var mm = measure(d);
      var hw = Math.max(Math.abs(mm.minX), Math.abs(mm.maxX));
      var hh = Math.max(Math.abs(mm.minY), Math.abs(mm.maxY));
      var kk = Math.max(hw / availW, hh / availH);
      if (kk > 1.7) kk = 1.7;
      if (kk < 0.6) kk = 0.6;
      d = d * kk;
      if (Math.abs(kk - 1) < 0.001) break;
    }
    var dMin = Math.max(radius * 0.25, 220);
    var dMax = Math.max(radius * 40, 9000);
    d = Math.max(dMin, Math.min(d, dMax));

    // 第二步：平移相机与目标，把画面中心对到可用区中心。
    // 平移后透视关系会变，所以多迭代几次让它真正收敛。
    for (var it2 = 0; it2 < 4; it2++) {
      var m2 = measure(d);
      var shiftX = ((m2.minX + m2.maxX) / 2 - biasX) * d * tanH;
      var shiftY = ((m2.minY + m2.maxY) / 2 - biasY) * d * tanV;
      var shift = m2.right.clone().multiplyScalar(shiftX)
        .add(m2.up.clone().multiplyScalar(shiftY));
      if (shift.lengthSq() < 1) break;
      ctr = ctr.clone().add(shift);
    }

    return {
      pos: ctr.clone().add(dirN.clone().multiplyScalar(d)),
      target: ctr,
      dist: d
    };
  }

  /* 实测 HUD 占位（像素）。信息卡可能是底部抽屉，也可能是右侧栏。 */
  var insets = { top: 70, bottom: 210, left: 0, right: 0 };
  function measureInsets() {
    var W = stage.clientWidth || window.innerWidth;
    var H = stage.clientHeight || window.innerHeight;
    var top = 70, bottom = 210, left = 0, right = 0;
    var st = document.querySelector('.hud-status');
    var t = document.querySelector('.hud-top');
    var b = document.querySelector('.hud-bottom');
    var card = document.querySelector('.hud-card.on');
    // 顶栏只算到文字底部：它下面是一段渐变淡出，不挡视线
    if (st) top = st.getBoundingClientRect().bottom + 6;
    else if (t) top = t.getBoundingClientRect().height * 0.6;
    if (b) bottom = H - b.getBoundingClientRect().top;
    if (card) {
      // 卡片有滑入动画：量测时临时关掉过渡，拿到的是动画结束后的最终位置。
      // 否则取景会按"卡片还在屏幕外"来算，模型被卡片盖住。
      var prev = card.style.transition;
      card.style.transition = 'none';
      var cr = card.getBoundingClientRect();
      card.style.transition = prev;
      if (cr.left < W / 2 && cr.right > W / 2) {
        // 卡片横跨屏幕中线（底部抽屉 / 居中浮层）：把模型往上挤到剩余空间
        bottom = Math.max(bottom, H - cr.top);
      } else if (cr.left >= W / 2) {
        right = Math.max(right, W - cr.left);      // 右侧栏
      } else {
        left = Math.max(left, cr.right);           // 左侧栏
      }
    }
    insets = {
      top: Math.max(40, Math.round(top)),
      bottom: Math.max(60, Math.round(bottom)),
      left: Math.round(left),
      right: Math.round(right)
    };
    return insets;
  }

  /* 当前要取景的零件（focusIds 为 null 时取全部） */
  function focusList() {
    if (!focusIds) return parts;
    var out = [];
    for (var i = 0; i < parts.length; i++) {
      if (focusIds[parts[i].id]) out.push(parts[i]);
    }
    return out.length ? out : parts;
  }

  /* 按当前爆炸值 + 聚焦集合 + 屏幕尺寸，算出相机位置 */
  function fitNow(dir) {
    measureInsets();
    var list = focusList();
    var pts = [];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      if (!p._corners) continue;
      var off = p.dir.clone().multiplyScalar(p.dist * explode);
      for (var k = 0; k < 8; k++) {
        pts.push({
          x: p._corners[k].x + off.x,
          y: p._corners[k].y + off.y,
          z: p._corners[k].z + off.z
        });
      }
    }
    if (!pts.length) return null;
    var ins = measureInsets();
    var W = stage.clientWidth || window.innerWidth;
    var H = stage.clientHeight || window.innerHeight;
    // 可用区占屏幕的比例（换算成 NDC 半宽/半高）
    var availW = Math.max(0.30, (W - ins.left - ins.right) / W) * 0.94;
    var availH = Math.max(0.26, (H - ins.top - ins.bottom) / H) * 0.94;
    // 可用区中心相对屏幕中心的偏移
    var biasX = (ins.left - ins.right) / W;
    var biasY = (ins.bottom - ins.top) / H;
    return fitPoints(pts, dir || BASE_DIR, availW, availH, biasX, biasY, camera.aspect);
  }

  /* 立即（或带动画）把相机放到"刚好装下"的取景 */
  /* 清掉 OrbitControls 的阻尼余量。
     阻尼会在 update() 里继续把 sphericalDelta / panOffset 施加到相机上，
     程序化设好相机位置后如果不清掉，残余的拖动惯性会把相机又推走。 */
  function flushInertia() {
    var was = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();          // 一次性把余量施加完并清零
    controls.enableDamping = was;
  }

  function frame(tweenMs, dir) {
    // 用户刚拖动完（阻尼还在滑动），此时重设相机会打断手势
    if (!tweenMs && performance.now() - gestureAt < 420) return;
    var f = fitNow(dir);
    if (!f) return;
    // OrbitControls 的距离上下限不能卡住取景结果
    if (f.dist > controls.maxDistance) controls.maxDistance = f.dist * 1.3;
    if (f.dist < controls.minDistance) controls.minDistance = f.dist * 0.7;
    // 远裁剪面要留够，否则远处零件会被裁掉
    if (camera.far < f.dist * 2.5) {
      camera.far = Math.ceil(f.dist * 2.5);
      camera.updateProjectionMatrix();
    }
    if (tweenMs) tweenCamera(f.pos, f.target, tweenMs);
    else {
      camTween = null;
      flushInertia();
      camera.position.copy(f.pos);
      controls.target.copy(f.target);
      controls.update();
    }
  }

  var camTween = null;
  function tweenCamera(pos, tgt, ms) {
    camTween = {
      p0: camera.position.clone(), p1: pos.clone(),
      t0: controls.target.clone(), t1: tgt.clone(),
      s: performance.now(), d: ms
    };
  }
  function updateCamTween(now) {
    if (!camTween) return;
    var k = Math.min(1, (now - camTween.s) / camTween.d);
    var e = 1 - Math.pow(1 - k, 3);
    camera.position.lerpVectors(camTween.p0, camTween.p1, e);
    controls.target.lerpVectors(camTween.t0, camTween.t1, e);
    if (k >= 1) {
      camTween = null;
      flushInertia();
    }
  }

  /* ---------------- 标注 ---------------- */
  function buildLabels() {
    if (!labelLayer) return;
    var list = window.GEARBOX_PARTS || [];
    for (var i = 0; i < list.length; i++) {
      var el = document.createElement('div');
      el.className = 'lbl';
      el.textContent = list[i].name;
      el.style.opacity = '0';
      labelLayer.appendChild(el);
      labelEls[list[i].id] = el;
    }
  }

  var v3 = new THREE.Vector3();

  /* 标注：默认只在爆炸时显示少量关键件；选中项始终显示；
     其余用碰撞检测避让，避免 25 个标签糊成一团 */
  var LABEL_KEY = {
    'housing-upper': 1, 'housing-lower': 1, 'input-shaft': 1,
    'input-pinion': 1, 'intermediate-wheel': 1, 'intermediate-pinion': 1,
    'output-wheel': 1, 'output-shaft': 1, 'output-flange': 1,
    'input-flange': 1, 'housing-bolts': 1, 'lifting-eyes': 1
  };

  function updateLabels() {
    if (!labelLayer) return;
    var w = stage.clientWidth, h = stage.clientHeight;
    var show = labelsOn && explode > 0.12;
    var occupied = [];

    // 优先级：选中 > 关键件 > 其余
    var order = [];
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      var pri = (p.id === selectedId) ? 0 : (LABEL_KEY[p.id] ? 1 : 2);
      order.push({ p: p, pri: pri });
    }
    order.sort(function (a, b) { return a.pri - b.pri; });

    var shown = {};
    for (var oi = 0; oi < order.length; oi++) {
      var it = order[oi];
      var pp = it.p;
      var el = labelEls[pp.id];
      if (!el) continue;

      if (!show && it.pri > 0) {
        if (el.style.opacity !== '0') el.style.opacity = '0';
        continue;
      }

      v3.copy(baseCenters[pp.id]).add(pp.obj.position);
      v3.project(camera);
      if (v3.z > 1 || v3.z < -1) {
        el.style.opacity = '0';
        continue;
      }
      var x = (v3.x * 0.5 + 0.5) * w;
      var y = (-v3.y * 0.5 + 0.5) * h;
      if (x < -80 || x > w + 80 || y < 40 || y > h - 180) {
        el.style.opacity = '0';
        continue;
      }

      // 粗略碰撞：标签约 96×22
      var lw = 100, lh = 24;
      var box = { x0: x - lw / 2, x1: x + lw / 2, y0: y - lh / 2, y1: y + lh / 2 };
      var hit = false;
      if (it.pri > 0) {
        for (var ci = 0; ci < occupied.length; ci++) {
          var o2 = occupied[ci];
          if (box.x0 < o2.x1 && box.x1 > o2.x0 && box.y0 < o2.y1 && box.y1 > o2.y0) {
            hit = true;
            break;
          }
        }
      }
      if (hit) {
        el.style.opacity = '0';
        continue;
      }
      occupied.push(box);

      el.style.transform = 'translate(-50%,-50%) translate(' +
        x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
      var op = it.pri === 0 ? 1 : Math.min(1, (explode - 0.12) * 3.2);
      el.style.opacity = op.toFixed(2);
      el.classList.toggle('sel', pp.id === selectedId);
      shown[pp.id] = 1;
    }

    for (var k in labelEls) {
      if (!labelEls.hasOwnProperty(k)) continue;
      if (!shown[k]) labelEls[k].style.opacity = '0';
    }
  }

  /* ---------------- 爆炸 ---------------- */
  function applyExplode(e) {
    explode = e;
    if (rotateOn) {
      // 转动模式：轴系由 applyRotation 定位（含爆炸位移 + 绕轴自转），
      // 箱体和附件不转，由 applyRest 定位
      applyRotation(rotAngle);
      applyRest();
    } else {
      for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        p.obj.position.copy(p.dir).multiplyScalar(p.dist * e);
        p.obj.quaternion.identity();
      }
    }
    updateHousingOpacity(e);
    // 零件位置变了，相机要重新取景；保留用户当前看的方向
    frame(0, currentDir());
  }

  /* 不参与转动的零件（箱体、附件）：只跟随爆炸位移 */
  function applyRest() {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p._rotor) continue;
      p.obj.position.copy(p.dir).multiplyScalar(p.dist * explode);
      p.obj.quaternion.identity();
    }
  }

  /* ---------------- 齿轮转动 ----------------
     层级：partGroup(在原点) → innerGroup(带实际位置) → mesh
     partGroup 绕自身原点转 = 绕 (0,0,0) 转，但轴心在 (0, axisY, 0)，
     所以要把 partGroup 先移到轴心位置再转。
     做法：设 partGroup.position = 爆炸位移 + 轴心偏移补偿，
     quaternion 绕 X 转，子节点随之绕轴心旋转。                  */
  var _q = new THREE.Quaternion();
  var _axisX = new THREE.Vector3(1, 0, 0);

  function applyRotation(angleIn) {
    var rot = model.rotor;
    if (!rot) return;
    var groups = ['input', 'intermediate', 'output'];
    for (var gi = 0; gi < groups.length; gi++) {
      var gname = groups[gi];
      var g = rot[gname];
      var ang;
      if (gname === 'input') ang = angleIn;
      else if (gname === 'intermediate') ang = -angleIn * (GEAR.z1 / GEAR.z2);
      else ang = angleIn * (GEAR.z1 / GEAR.z2) * (GEAR.z3 / GEAR.z4);

      _q.setFromAxisAngle(_axisX, ang);
      var ca = Math.cos(ang), sa = Math.sin(ang);

      // 轴心在 (0, axisY, axisZ)；partGroup 原点要绕它转
      var oy = -g.axisY, oz = -g.axisZ;
      var ry = oy * ca - oz * sa;
      var rz = oy * sa + oz * ca;

      for (var k = 0; k < g.ids.length; k++) {
        var pt = byId[g.ids[k]];
        if (!pt) continue;
        pt._rotor = true;
        var obj = pt.obj;
        var ex = pt.dir.x * pt.dist * explode;
        var ey = pt.dir.y * pt.dist * explode;
        var ez = pt.dir.z * pt.dist * explode;
        // 原点绕轴心转到新位置，再加上爆炸位移与轴心回正
        obj.position.set(ex, ry + g.axisY + ey, rz + g.axisZ + ez);
        obj.quaternion.copy(_q);
      }
    }
  }

  function smoothstep(a, b, x) {
    var t = Math.max(0, Math.min(1, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  }

  /* 箱体透明度：爆炸渐隐 + 手动透明开关，取两者更透明的那个 */
  function updateHousingOpacity(e) {
    var byExplode = 1 - smoothstep(0.06, 0.52, e) * 0.94;
    var o = housingGhost ? Math.min(byExplode, 0.22) : byExplode;
    setHousingOpacity(o);
  }

  function setHousingOpacity(o) {
    var M = window.GearboxModel.MAT;
    var mats = [M.housing, M.housing2];
    for (var i = 0; i < mats.length; i++) {
      var m = mats[i];
      if (!m) continue;
      var tr = o < 0.995;
      m.transparent = tr;
      m.opacity = o;
      m.depthWrite = !tr;
      m.needsUpdate = true;
    }
  }

  /* ---------------- 选中高亮 ---------------- */
  function clearHighlight() {
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p._hl) continue;
      p.obj.traverse(function (o) {
        if (o.isMesh && o.userData.origMat) {
          o.material = o.userData.origMat;
          delete o.userData.origMat;
          if (o.userData.tmpMat) {
            o.userData.tmpMat.dispose();
            delete o.userData.tmpMat;
          }
        }
      });
      p._hl = false;
    }
  }

  function highlight(id) {
    clearHighlight();
    if (!id) return;
    var p = byId[id];
    if (!p) return;
    p.obj.traverse(function (o) {
      if (!o.isMesh || !o.material) return;
      if (!o.userData.origMat) o.userData.origMat = o.material;
      var m = o.material.clone();
      m.transparent = false;
      m.emissive = new THREE.Color(0x1d5aa8);
      m.emissiveIntensity = 0.85;
      o.userData.tmpMat = m;
      o.material = m;
    });
    p._hl = true;
  }

  function dimOthers(id) {
    // 其它零件半透明压暗
    for (var i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (p.id === id) continue;
      var isHousing = p.id.indexOf('housing') === 0;
      if (isHousing) continue;
      p.obj.traverse(function (o) {
        if (!o.isMesh || !o.material) return;
        if (!o.userData.origMat) o.userData.origMat = o.material;
        var m = o.material.clone();
        m.transparent = true;
        m.opacity = 0.30;
        m.depthWrite = false;
        o.userData.tmpMat = m;
        o.material = m;
      });
      p._hl = true;
    }
  }

  /* ---------------- 拾取 ---------------- */
  var downPos = null, moved = false;
  function setupPicking() {
    canvas.addEventListener('pointerdown', function (ev) {
      downPos = { x: ev.clientX, y: ev.clientY };
      moved = false;
    });
    canvas.addEventListener('pointermove', function (ev) {
      if (!downPos) return;
      if (Math.abs(ev.clientX - downPos.x) > 8 ||
          Math.abs(ev.clientY - downPos.y) > 8) moved = true;
    });
    canvas.addEventListener('pointerup', function (ev) {
      if (!downPos) return;
      var wasMoved = moved;
      downPos = null;
      if (wasMoved) return;
      pick(ev.clientX, ev.clientY);
    });
    canvas.addEventListener('pointercancel', function () { downPos = null; });
  }

  function pick(cx, cy) {
    var rect = canvas.getBoundingClientRect();
    pointer.x = ((cx - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((cy - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    var hits = raycaster.intersectObject(model.root, true);
    for (var i = 0; i < hits.length; i++) {
      var o = hits[i].object;
      while (o && !o.userData.partId) o = o.parent;
      if (o && o.userData.partId) {
        selectPart(o.userData.partId, true);
        return;
      }
    }
    selectPart(null, true);
  }

  /* ---------------- 选择 ---------------- */
  function selectPart(id, fromScene) {
    selectedId = id;
    if (!id) {
      clearHighlight();
      window.HUD && window.HUD.hidePart();
      return;
    }
    highlight(id);
    dimOthers(id);
    var part = findPartData(id);
    var info = { count: parts.length, total: parts.length, index: indexOfPart(id) };
    if (part && window.HUD) window.HUD.showPart(part, info);
    if (window.HUD) window.HUD.setStatus(part ? part.name : id);
    // 信息卡弹出后可用区变了，重新取景，保证模型不被卡片盖住
    if (fromScene) frame(620, currentDir());
  }

  function findPartData(id) {
    var list = window.GEARBOX_PARTS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return list[i];
    return null;
  }
  function indexOfPart(id) {
    var list = window.GEARBOX_PARTS || [];
    for (var i = 0; i < list.length; i++) if (list[i].id === id) return i;
    return 0;
  }

  /* ---------------- 视图 ---------------- */
  var GROUPS = {
    input: ['input-shaft', 'input-pinion', 'input-bearing-fwd',
            'input-bearing-aft', 'input-seal', 'input-flange'],
    intermediate: ['intermediate-shaft', 'intermediate-wheel',
                   'intermediate-pinion', 'intermediate-bearing-fwd',
                   'intermediate-bearing-aft'],
    output: ['output-shaft', 'output-wheel', 'output-bearing-fwd',
             'output-bearing-aft', 'output-seal', 'output-flange']
  };

  /* 当前相机方向（从目标指向相机），取景时保留用户的观察角度 */
  function currentDir() {
    var d = camera.position.clone().sub(controls.target);
    if (d.lengthSq() < 1e-6) return BASE_DIR.clone();
    return d.normalize();
  }

  function setSection(name) {
    if (name === 'all' || !GROUPS[name]) {
      focusIds = null;
      frame(780, BASE_DIR);
    } else {
      var ids = GROUPS[name], set = {};
      for (var i = 0; i < ids.length; i++) set[ids[i]] = 1;
      focusIds = set;
      frame(780, BASE_DIR);
    }
    if (window.HUD) window.HUD.setSection(name);
  }

  /* ---------------- 动画控制 ---------------- */
  var autoTween = null;
  function startExplode(to, ms) {
    autoTween = {
      from: explode, to: to, s: performance.now(), d: ms || 2600
    };
    if (window.HUD) window.HUD.setProgress(0);
  }

  function updateAutoTween(now) {
    if (!autoTween) return;
    var k = Math.min(1, (now - autoTween.s) / autoTween.d);
    var e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
    explode = autoTween.from + (autoTween.to - autoTween.from) * e;
    applyExplode(explode);
    if (window.HUD) {
      window.HUD.setExplode(explode);
      window.HUD.setProgress(k);
    }
    if (k >= 1) {
      autoTween = null;
      playing = false;
      if (window.HUD) {
        window.HUD.setPlaying(false);
        window.HUD.setProgress(1);
      }
    }
  }

  /* ---------------- HUD 接线 ---------------- */
  function setupHUD() {
    if (!window.HUD) return;
    window.HUD.init({
      parts: window.GEARBOX_PARTS || [],
      onExplode: function (v) {
        explode = v;
        autoTween = null;
        applyExplode(v);
      },
      onSelect: function (id) {
        selectPart(id, true);
      },
      onCommand: function (cmd, val) {
        handleCommand(cmd, val);
      }
    });

    window.HUD.setSection('all');
    window.HUD.setToggle('labels', true);
    window.HUD.setToggle('wire', false);
    window.HUD.setToggle('spin', false);
    window.HUD.setStatus('二级斜齿 · 1800 kW · i=4.5');
    window.HUD.setExplode(0);
    window.HUD.setProgress(1);

    // HUD 建立后再按真实占位重新取景
    frame(0);
  }

  function handleCommand(cmd, val) {
    switch (cmd) {
      case 'auto':
        if (playing || autoTween) {
          autoTween = null;
          playing = false;
          window.HUD.setPlaying(false);
          window.HUD.toast('已停止', 'info');
        } else {
          playing = true;
          window.HUD.setPlaying(true);
          if (explode > 0.9) startExplode(0, 2200);
          else startExplode(1, 2800);
          window.HUD.toast('开始爆炸演示', 'info');
        }
        break;

      case 'assemble':
        playing = false;
        if (window.HUD) window.HUD.setPlaying(false);
        startExplode(0, 2400);
        selectPart(null);
        window.HUD.toast('装配复位', 'good');
        break;

      case 'reset':
        focusIds = null;
        if (window.HUD) window.HUD.setSection('all');
        frame(720, BASE_DIR);
        window.HUD.toast('视角已复位', 'info');
        break;

      case 'section':
        setSection(val || 'all');
        break;

      case 'labels':
        labelsOn = !!val;
        break;

      case 'wire':
        wireOn = !!val;
        model.root.traverse(function (o) {
          if (o.isMesh && o.material && 'wireframe' in o.material) {
            o.material.wireframe = wireOn;
          }
        });
        break;

      case 'spin':
        spinOn = !!val;
        controls.autoRotate = spinOn;
        break;

      case 'ghost':
        housingGhost = !!val;
        updateHousingOpacity(explode);
        if (window.HUD) {
          window.HUD.toast(housingGhost ? '外壳已透明' : '外壳已实体',
                           housingGhost ? 'good' : 'info');
        }
        break;

      case 'rotate':
        rotateOn = !!val;
        if (rotateOn) {
          applyRotation(rotAngle);
          if (window.HUD) window.HUD.toast('齿轮开始转动', 'good');
        } else {
          for (var i = 0; i < parts.length; i++) {
            parts[i].obj.quaternion.identity();
          }
          applyExplode(explode);
          if (window.HUD) window.HUD.toast('已停止转动', 'info');
        }
        break;

      case 'close':
        selectPart(null);
        frame(620, currentDir());
        break;

      case 'prev':
      case 'next':
        stepPart(cmd === 'next' ? 1 : -1);
        break;
    }
  }

  function stepPart(delta) {
    var list = window.GEARBOX_PARTS || [];
    if (!list.length) return;
    var idx = selectedId ? indexOfPart(selectedId) : -1;
    idx = (idx + delta + list.length) % list.length;
    if (!selectedId) idx = delta > 0 ? 0 : list.length - 1;
    selectPart(list[idx].id, true);
  }

  /* ---------------- 主循环 ---------------- */
  function animate() {
    requestAnimationFrame(animate);
    var now = performance.now();
    updateCamTween(now);
    updateAutoTween(now);
    if (refitAfter > 0 && now >= refitAfter) {
      refitAfter = -1e9;
      if (!autoTween && !camTween) frame(0, currentDir());
    }
    if (autoTween) {
      // 动画中不允许阻尼抢占
    }
    if (rotateOn && !autoTween) {
      var dt = Math.min(clock.getDelta(), 0.05);
      rotAngle += rotSpeed * dt;
      applyRotation(rotAngle);
    } else {
      clock.getDelta();   // 保持 delta 连续
    }
    controls.update();
    renderer.render(scene, camera);
    updateLabels();
  }

  /* ---------------- 启动 ---------------- */
  function boot() {
    try {
      init();
    } catch (err) {
      if (bootEl) {
        bootEl.classList.add('error');
        var hint = bootEl.querySelector('.boot-hint');
        if (hint) hint.textContent = '初始化失败：' + (err && err.message ? err.message : err);
      }
      if (window.console) console.error(err);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
