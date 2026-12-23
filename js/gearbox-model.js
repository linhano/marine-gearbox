/* ============================================================
   船用减速齿轮箱 · 程序化三维模型 (three.js r128)
   所有尺寸单位 mm，X 为轴向（三根平行轴），Y 向上，Z 为箱体宽度方向
   ============================================================ */
(function () {
  'use strict';

  /* ---------------- 总体参数 ---------------- */
  var BETA1 = 10 * Math.PI / 180;    // 高速级螺旋角
  var BETA2 = 11 * Math.PI / 180;    // 低速级螺旋角
  var MT1 = 6 / Math.cos(BETA1);     // 高速级端面模数 = 6.093
  var MT2 = 8 / Math.cos(BETA2);     // 低速级端面模数 = 8.150
  var BETA = BETA1;

  var SPLIT_Y = 500;               // 剖分面高度
  var HX0 = -470, HX1 = 520;       // 箱体 X 范围
  var HY0 = -780, HY1 = 500;       // 下箱体 Y 范围
  var HZ0 = -380, HZ1 = 380;       // 箱体 Z 范围
  var WALL = 62;

  // 轴心高度按中心距 a1=320 / a2=420 反推：340 / 20 / -400
  var AX = {                       // 三根轴的轴线
    input: { y: 340, z: 0 },
    mid: { y: 20, z: 0 },
    out: { y: -400, z: 0 }
  };
  var X_STAGE1 = -190;             // 高速级啮合平面
  var X_STAGE2 = 190;              // 低速级啮合平面

  var B1 = 110, B2 = 140;          // 齿宽

  /* ---------------- 材质 ---------------- */
  var MAT = {};
  function mkMat(color, metal, rough, opts) {
    var p = {
      color: new THREE.Color(color),
      metalness: metal,
      roughness: rough,
      flatShading: false
    };
    if (opts) for (var k in opts) p[k] = opts[k];
    return new THREE.MeshStandardMaterial(p);
  }

  function initMaterials() {
    MAT.castIron = mkMat(0x59667a, 0.42, 0.72);
    MAT.castIron2 = mkMat(0x68768a, 0.40, 0.70);
    MAT.castIronDark = mkMat(0x3d4757, 0.38, 0.78);
    MAT.gear = mkMat(0xcdd5df, 0.94, 0.22);
    MAT.gearDark = mkMat(0xa9b4c2, 0.92, 0.30);
    MAT.shaft = mkMat(0xb9c2ce, 0.92, 0.26);
    MAT.bearing = mkMat(0x93a0af, 0.95, 0.30);
    MAT.roller = mkMat(0xdde4ec, 0.98, 0.16);
    MAT.brass = mkMat(0xc9a24a, 0.90, 0.34);
    MAT.rubber = mkMat(0x16191e, 0.10, 0.94);
    MAT.bolt = mkMat(0x8d97a3, 0.92, 0.34);
    MAT.glass = mkMat(0xffb020, 0.35, 0.20, {
      emissive: new THREE.Color(0x6b4400),
      emissiveIntensity: 0.9
    });
    // 箱体：默认实体，由 main.js 按"透视开关 + 爆炸程度"动态改透明度
    MAT.housing = mkMat(0x5c6a7e, 0.40, 0.70, {
      transparent: false, opacity: 1, depthWrite: true, side: THREE.DoubleSide
    });
    MAT.housing2 = mkMat(0x6d7c90, 0.38, 0.68, {
      transparent: false, opacity: 1, depthWrite: true, side: THREE.DoubleSide
    });
  }

  /* ---------------- 几何工具 ---------------- */

  // 旋转体：pts = [[半径, 轴向X], ...]，轴向为 X
  function lathe(pts, seg) {
    var v = [], i;
    for (i = 0; i < pts.length; i++) v.push(new THREE.Vector2(pts[i][0], pts[i][1]));
    var g = new THREE.LatheGeometry(v, seg || 44);
    g.rotateZ(-Math.PI / 2);
    return g;
  }

  // 圆角矩形轮廓（在 shape 的 u-v 平面内）
  function roundRect(u0, v0, u1, v1, r, path) {
    var p = path || new THREE.Shape();
    r = Math.min(r, (u1 - u0) / 2, (v1 - v0) / 2);
    p.moveTo(u0 + r, v0);
    p.lineTo(u1 - r, v0);
    p.quadraticCurveTo(u1, v0, u1, v0 + r);
    p.lineTo(u1, v1 - r);
    p.quadraticCurveTo(u1, v1, u1 - r, v1);
    p.lineTo(u0 + r, v1);
    p.quadraticCurveTo(u0, v1, u0, v1 - r);
    p.lineTo(u0, v0 + r);
    p.quadraticCurveTo(u0, v0, u0 + r, v0);
    return p;
  }

  // 沿 Y 拉伸的圆角矩形实体（用于箱盖等）
  function slabY(u0, v0, u1, v1, r, y0, h, seg) {
    var s = roundRect(u0, v0, u1, v1, r);
    var g = new THREE.ExtrudeGeometry(s, {
      depth: h, bevelEnabled: false, curveSegments: seg || 8
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, y0, 0);
    return g;
  }

  // 沿 Y 拉伸的圆角矩形环（墙）
  function ringY(u0, v0, u1, v1, r, t, y0, h) {
    var s = roundRect(u0, v0, u1, v1, r);
    var hole = roundRect(u0 + t, v0 + t, u1 - t, v1 - t, Math.max(4, r - t));
    s.holes.push(hole);
    var g = new THREE.ExtrudeGeometry(s, {
      depth: h, bevelEnabled: false, curveSegments: 8
    });
    g.rotateX(-Math.PI / 2);
    g.translate(0, y0, 0);
    return g;
  }

  /* ---------------- 斜齿轮几何 ---------------- */
  function gearGeometry(o) {
    var teeth = o.teeth, m = o.mt, t = o.thickness;
    var helix = o.helix || 0, boreR = o.boreR || 20, sign = o.sign || 1;
    var phase = o.phase || 0;
    var pitchR = m * teeth / 2;
    // 标准齿制：齿顶高 1.0mn，齿根高 1.25mn（含 0.25mn 顶隙）
    var tipR = pitchR + m * 1.0;
    var rootR = pitchR - m * 1.25;
    var P = Math.PI * 2 / teeth;
    var prof = [], i, k;

    for (i = 0; i < teeth; i++) {
      var a0 = phase + i * P;
      var wR = P * 0.25 * 1.32, wT = P * 0.25 * 0.62;
      for (k = 0; k <= 4; k++) {
        var s = k / 4;
        prof.push([rootR + (tipR - rootR) * s,
                   a0 - (wR + (wT - wR) * Math.pow(s, 1.55))]);
      }
      for (k = 1; k <= 2; k++) {
        prof.push([tipR, a0 - wT + 2 * wT * (k / 3)]);
      }
      for (k = 1; k <= 4; k++) {
        var s3 = k / 4;
        prof.push([tipR + (rootR - tipR) * s3,
                   a0 + (wT + (wR - wT) * Math.pow(s3, 0.645))]);
      }
      for (k = 1; k <= 2; k++) {
        prof.push([rootR, a0 + wR + (P - 2 * wR) * (k / 3)]);
      }
    }

    var N = prof.length;
    var hz = helix * 0.5 * sign;
    var F = [], B = [], FI = [], BI = [];
    for (i = 0; i < N; i++) {
      var rr = prof[i][0], th = prof[i][1];
      var tF = th + hz, tB = th - hz;
      F.push([rr * Math.cos(tF), rr * Math.sin(tF), t / 2]);
      B.push([rr * Math.cos(tB), rr * Math.sin(tB), -t / 2]);
      FI.push([boreR * Math.cos(tF), boreR * Math.sin(tF), t / 2]);
      BI.push([boreR * Math.cos(tB), boreR * Math.sin(tB), -t / 2]);
    }

    var pos = [], nor = [];
    function pushFixed(a, b, c, n) {
      pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      nor.push(n[0], n[1], n[2], n[0], n[1], n[2], n[0], n[1], n[2]);
    }
    function pushAuto(a, b, c, ref) {
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
      var vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      var len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      nx /= len; ny /= len; nz /= len;
      if (nx * ref[0] + ny * ref[1] + nz * ref[2] < 0) {
        pos.push(a[0], a[1], a[2], c[0], c[1], c[2], b[0], b[1], b[2]);
        nx = -nx; ny = -ny; nz = -nz;
      } else {
        pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
      }
      nor.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    }

    for (i = 0; i < N; i++) {
      var j = (i + 1) % N;
      var thm = prof[i][1] + hz;
      pushFixed(FI[i], F[i], F[j], [0, 0, 1]);
      pushFixed(FI[i], F[j], FI[j], [0, 0, 1]);
      pushFixed(BI[i], B[j], B[i], [0, 0, -1]);
      pushFixed(BI[i], BI[j], B[j], [0, 0, -1]);
      var cx = Math.cos(thm), sy = Math.sin(thm);
      pushAuto(F[i], B[i], B[j], [cx, sy, 0]);
      pushAuto(F[i], B[j], F[j], [cx, sy, 0]);
      pushAuto(FI[i], BI[j], BI[i], [-cx, -sy, 0]);
      pushAuto(FI[i], FI[j], BI[j], [-cx, -sy, 0]);
    }

    var g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    return g;
  }

  /* 生成齿轮（含轮毂/辐板），轴线为 X，中心在原点 */
  function makeGear(o) {
    var grp = new THREE.Group();
    var pitchR = o.mt * o.teeth / 2;
    var rootR = pitchR - o.mt * 1.24;
    var spoked = o.teeth >= 45;
    var rimInner = spoked ? (rootR - o.mt * 3.4) : o.boreR;
    var mat = o.mat || MAT.gear;

    var rimGeo = gearGeometry({
      teeth: o.teeth, mt: o.mt, thickness: o.thickness,
      helix: o.helix, boreR: rimInner, sign: o.sign, phase: o.phase
    });
    // gearGeometry 生成时轴心是 Z 轴；整个模型约定轴心为 X 轴，这里转过来
    rimGeo.rotateY(Math.PI / 2);
    var rim = new THREE.Mesh(rimGeo, mat);
    grp.add(rim);

    if (spoked) {
      var hubR = o.boreR + o.mt * 5.2;
      var hub = new THREE.Mesh(lathe([
        [o.boreR, -o.thickness * 0.9], [hubR, -o.thickness * 0.9],
        [hubR, o.thickness * 0.9], [o.boreR, o.thickness * 0.9],
        [o.boreR, -o.thickness * 0.9]
      ], 40), mat);
      grp.add(hub);

      // 辐板：厚度沿 X（轴向），长度沿径向，宽度沿切向
      var n = 6, len = rimInner - hubR + o.mt * 2.4;
      var rmid = hubR + len / 2 - o.mt * 1.2;
      for (var s = 0; s < n; s++) {
        var ang = s * Math.PI * 2 / n + Math.PI / n;
        var sp = new THREE.Mesh(
          new THREE.BoxGeometry(o.thickness * 0.34, len, o.mt * 3.0), mat);
        sp.position.set(0, Math.cos(ang) * rmid, Math.sin(ang) * rmid);
        sp.rotation.x = ang;
        grp.add(sp);
      }
    } else {
      // 实心小齿轮：加一个轮毂凸台
      var hubR2 = o.boreR + o.mt * 3.2;
      var h2 = new THREE.Mesh(lathe([
        [o.boreR, -o.thickness * 0.62], [hubR2, -o.thickness * 0.62],
        [hubR2, o.thickness * 0.62], [o.boreR, o.thickness * 0.62],
        [o.boreR, -o.thickness * 0.62]
      ], 36), mat);
      grp.add(h2);
    }
    return grp;
  }

  /* ---------------- 轴 ---------------- */
  function makeShaft(profile, seg) {
    return new THREE.Mesh(lathe(profile, seg || 40), MAT.shaft);
  }

  /* ---------------- 轴承 ---------------- */
  /* 轴承
     tapered=true 生成圆锥滚子轴承（内外圈滚道都有锥度，锥顶朝 -X）
     flip=true 把整个轴承绕 Y 轴翻 180°，用于"背对背"安装            */
  function makeBearing(bore, outer, width, nRoll, tapered, flip) {
    var g = new THREE.Group();
    var w = width;
    var t = (outer - bore) * 0.17;      // 套圈壁厚
    var rollR = (outer - bore) * 0.115; // 滚子半径

    if (!tapered) {
      // ---------- 调心/圆柱滚子轴承：直筒，无方向 ----------
      g.add(new THREE.Mesh(lathe([
        [outer - t, -w / 2], [outer, -w / 2], [outer, w / 2],
        [outer - t, w / 2], [outer - t, -w / 2]
      ], 48), MAT.bearing));

      g.add(new THREE.Mesh(lathe([
        [bore, -w * 0.58], [bore + t, -w * 0.58], [bore + t, w * 0.58],
        [bore, w * 0.58], [bore, -w * 0.58]
      ], 48), MAT.bearing));

      var rm = (bore + outer) / 2;
      var rlen = w * 0.66;
      // 滚子轴线必须平行于轴心(X)，这里先把几何转到 X，再只绕 X 分布
      var rollGeo = new THREE.CylinderGeometry(rollR, rollR, rlen, 12);
      rollGeo.rotateZ(Math.PI / 2);
      for (var i = 0; i < nRoll; i++) {
        var ang = i * Math.PI * 2 / nRoll;
        var m = new THREE.Mesh(rollGeo, MAT.roller);
        m.position.set(0, Math.cos(ang) * rm, Math.sin(ang) * rm);
        g.add(m);
      }
      g.add(makeCage(rm, rollR, w, -w * 0.30));
      g.add(makeCage(rm, rollR, w, w * 0.27));
      return g;
    }

    // ---------- 圆锥滚子轴承 ----------
    // 锥半角：用宽度与半径差反推，保证滚道与滚子贴合
    var halfAngle = 13 * Math.PI / 180;
    var dw = w * Math.tan(halfAngle);   // 宽度方向上的半径变化量

    // 滚道中点半径（外圈/内圈）
    var raceMidOuter = (outer - t) - dw * 0.35;
    var raceMidInner = (bore + t) + dw * 0.35;

    // 外圈：外圆柱等径，内滚道带锥度，锥顶朝 -X
    g.add(new THREE.Mesh(lathe([
      [outer, -w / 2], [outer, w / 2],
      [raceMidOuter + dw / 2, w / 2],
      [raceMidOuter - dw / 2, -w / 2],
      [outer, -w / 2]
    ], 48), MAT.bearing));

    // 内圈：内孔等径，外滚道带锥度，与外圈滚道平行
    g.add(new THREE.Mesh(lathe([
      [bore, -w * 0.56], [raceMidInner - dw / 2, -w * 0.56],
      [raceMidInner + dw / 2, w * 0.56], [bore, w * 0.56],
      [bore, -w * 0.56]
    ], 48), MAT.bearing));

    // 滚子：沿锥面排布，自身也带锥度
    var rc = (raceMidOuter + raceMidInner) / 2;
    var rl = w * 0.72;
    // 滚子轴线平行于轴心(X)，并绕 Z 倾斜半个锥角以贴合锥形滚道
    var rollGeo = new THREE.CylinderGeometry(
      rollR * 0.78, rollR * 1.0, rl, 12);
    rollGeo.rotateZ(Math.PI / 2 + halfAngle);
    for (var k = 0; k < nRoll; k++) {
      var a2 = k * Math.PI * 2 / nRoll;
      var mm = new THREE.Mesh(rollGeo, MAT.roller);
      mm.position.set(0, Math.cos(a2) * rc, Math.sin(a2) * rc);
      mm.rotation.x = a2;
      g.add(mm);
    }
    g.add(makeCage(rc, rollR, w, -w * 0.26));
    g.add(makeCage(rc, rollR, w, w * 0.24));

    if (flip) g.rotation.y = Math.PI;
    return g;
  }

  /* 保持架：一圈薄环 */
  function makeCage(rm, rollR, w, x) {
    return new THREE.Mesh(lathe([
      [rm - rollR * 1.18, x], [rm + rollR * 1.18, x],
      [rm + rollR * 1.18, x + w * 0.06], [rm - rollR * 1.18, x + w * 0.06],
      [rm - rollR * 1.18, x]
    ], 48), MAT.brass);
  }

  /* ---------------- 法兰 ---------------- */
  function makeFlange(rOut, rIn, thick, boltR, nBolt, hubR, hubLen) {
    var g = new THREE.Group();
    var body = new THREE.Mesh(lathe([
      [rIn, -thick / 2], [rOut, -thick / 2], [rOut, -thick / 2 + 12],
      [rOut - 16, -thick / 2 + 12], [rOut - 16, thick / 2],
      [rIn, thick / 2], [rIn, -thick / 2]
    ], 56), MAT.shaft);
    g.add(body);

    if (hubLen) {
      var hub = new THREE.Mesh(lathe([
        [rIn, -thick / 2 - hubLen], [hubR, -thick / 2 - hubLen],
        [hubR, -thick / 2], [rIn, -thick / 2], [rIn, -thick / 2 - hubLen]
      ], 44), MAT.shaft);
      g.add(hub);
    }

    var bg = new THREE.CylinderGeometry(boltR, boltR, thick + 26, 6);
    bg.rotateZ(Math.PI / 2);
    for (var i = 0; i < nBolt; i++) {
      var a = i * Math.PI * 2 / nBolt + Math.PI / nBolt;
      var m = new THREE.Mesh(bg, MAT.bolt);
      m.position.set(0, Math.cos(a) * (rOut - 44), Math.sin(a) * (rOut - 44));
      g.add(m);
    }
    return g;
  }

  /* ---------------- 油封 ---------------- */
  function makeSeal(bore, outer, width) {
    var g = new THREE.Group();
    g.add(new THREE.Mesh(lathe([
      [bore, -width / 2], [outer, -width / 2], [outer, width / 2],
      [bore, width / 2], [bore, -width / 2]
    ], 40), MAT.rubber));
    g.add(new THREE.Mesh(lathe([
      [outer - 3, -width / 2], [outer, -width / 2], [outer, width / 2],
      [outer - 3, width / 2], [outer - 3, -width / 2]
    ], 40), MAT.brass));
    return g;
  }

  /* ---------------- 六角螺塞 ---------------- */
  function makePlug(r, len, hex) {
    var g = new THREE.Group();
    var body = new THREE.CylinderGeometry(r, r, len, 16);
    body.rotateZ(Math.PI / 2);
    g.add(new THREE.Mesh(body, MAT.bolt));
    var head = new THREE.CylinderGeometry(hex, hex, len * 0.4, 6);
    head.rotateZ(Math.PI / 2);
    var hm = new THREE.Mesh(head, MAT.bolt);
    hm.position.x = -len * 0.7;
    g.add(hm);
    return g;
  }

  /* ---------------- 啮合相位 ----------------
     两个齿轮啮合时，一齿轮的齿中心必须对准另一齿轮的齿槽中心。
     axisDir: 从本齿轮指向配对齿轮的方向（单位向量，XZ 平面）
     返回该齿轮应加的相位角，使齿中心正好落在 axisDir 上（isTooth=true）
     或正好落在齿槽中心（isTooth=false）。                          */
  function meshPhase(teeth, axisDir, isTooth) {
    var P = Math.PI * 2 / teeth;
    // 齿轮在 YZ 平面内：Y 向角 0，Z 向角 +90°
    var ang = Math.atan2(axisDir.z, axisDir.y);
    var ph = ang;
    if (!isTooth) ph += P * 0.5;
    // gearGeometry 生成时齿在 XY 平面、轴心 Z；
    // 建模时整块绕 Y 转了 +90°，齿的实际位置角 = 原角 - 90°，
    // 因此想要齿落在 ang，需要传入 ang + 90°。
    ph += Math.PI / 2;
    ph = ((ph % P) + P) % P;
    return ph;
  }

  /* ---------------- 爆炸位移表（绝对目标位移，单位 mm） ---------------- */
  var EX = {
    // 箱体：上下分离，整体向后退（-Z），把正前方让给轴系
    'housing-lower': [0, -480, -720],
    'housing-upper': [0, 624, -720],
    'inspection-cover': [0, 848, -720],
    'breather': [0, 976, -720],
    'housing-bolts': [0, 480, -720],
    'lifting-eyes': [0, 1040, -1040],
    'oil-drain-plug': [-448, -784, -560],
    'oil-level-gauge': [496, -784, -416],

    // 输入轴系（左上方）：轴向左上抽出，套环沿轴向再往左，小齿轮向上弹开
    'input-shaft': [-608, 560, 0],
    'input-pinion': [-304, 800, 0],
    'input-bearing-fwd': [-832, 560, 0],
    'input-bearing-aft': [-688, 560, 0],
    'input-seal': [-1120, 560, 0],
    'input-flange': [-1296, 560, 0],

    // 中间轴系（正前方）：整体前拉，两齿轮上下分开，轴承向两侧外拉
    'intermediate-shaft': [0, -48, 720],
    'intermediate-wheel': [-336, 208, 1248],
    'intermediate-pinion': [336, -304, 1248],
    'intermediate-bearing-fwd': [-688, -48, 992],
    'intermediate-bearing-aft': [688, -48, 992],

    // 输出轴系（右下方）：轴向右下抽出，套环沿轴向再往右，大齿轮向下弹开
    'output-shaft': [608, -656, 0],
    'output-wheel': [336, -1000, 0],
    'output-bearing-fwd': [832, -656, 0],
    'output-bearing-aft': [688, -656, 0],
    'output-seal': [1120, -656, 0],
    'output-flange': [1296, -656, 0]
  };

  /* ---------------- 建模主流程 ---------------- */
  function build() {
    initMaterials();

    var root = new THREE.Group();
    var parts = [];
    var byId = {};

    function part(id, group, anchorLocal) {
      group.userData.partId = id;
      group.name = id;
      root.add(group);
      var e = EX[id] || [0, 400, 0];
      var off = new THREE.Vector3(e[0], e[1], e[2]);
      var dir = off.lengthSq() > 0 ? off.clone().normalize()
                                   : new THREE.Vector3(0, 1, 0);
      var p = {
        id: id,
        obj: group,
        dir: dir,
        dist: off.length(),
        basePos: new THREE.Vector3(0, 0, 0)
      };
      parts.push(p);
      byId[id] = p;
      return p;
    }

    /* ---- 下箱体 ---- */
    var lower = new THREE.Group();
    (function () {
      // U 形槽（开口朝上）
      var s = new THREE.Shape();
      var z0 = HZ0, z1 = HZ1, y0 = HY0, y1 = HY1, r = 78, w = WALL;
      s.moveTo(z0, y1);
      s.lineTo(z0, y0 + r);
      s.quadraticCurveTo(z0, y0, z0 + r, y0);
      s.lineTo(z1 - r, y0);
      s.quadraticCurveTo(z1, y0, z1, y0 + r);
      s.lineTo(z1, y1);
      s.lineTo(z1 - w, y1);
      s.lineTo(z1 - w, y0 + r);
      s.quadraticCurveTo(z1 - w, y0 + w, z1 - r, y0 + w);
      s.lineTo(z0 + r, y0 + w);
      s.quadraticCurveTo(z0 + w, y0 + w, z0 + w, y0 + r);
      s.lineTo(z0 + w, y1);
      s.closePath();

      var g = new THREE.ExtrudeGeometry(s, {
        depth: HX1 - HX0, bevelEnabled: false, curveSegments: 10
      });
      g.rotateY(Math.PI / 2);
      g.translate(HX0, 0, 0);
      lower.add(new THREE.Mesh(g, MAT.housing));

      // 端壁（带轴孔）
      function endPlate(x, holeY, holeR, holes) {
        var sh = roundRect(HZ0, HY0, HZ1, HY1, 78);
        var hs = holes || [[0, holeY, holeR]];
        for (var i = 0; i < hs.length; i++) {
          var hp = new THREE.Path();
          hp.absarc(hs[i][0], hs[i][1], hs[i][2], 0, Math.PI * 2, true);
          sh.holes.push(hp);
        }
        var eg = new THREE.ExtrudeGeometry(sh, {
          depth: 34, bevelEnabled: false, curveSegments: 10
        });
        eg.rotateY(Math.PI / 2);
        eg.translate(x, 0, 0);
        lower.add(new THREE.Mesh(eg, MAT.housing));
      }
      // 端壁轴承孔：32222 φ200(r100) / 32234 φ310(r155)，留 12mm 座孔余量
      endPlate(HX0, AX.input.y, 112);
      endPlate(HX1 - 34, AX.out.y, 167);

      // 顶部法兰边
      var flange = ringY(HX0 - 46, HZ0 - 46, HX1 + 46, HZ1 + 46, 90, 46,
                         SPLIT_Y - 40, 40);
      lower.add(new THREE.Mesh(flange, MAT.housing2));

      // 底部加强筋
      var ribG = new THREE.BoxGeometry(HX1 - HX0 - 40, 34, 46);
      for (var rz = -1; rz <= 1; rz += 2) {
        for (var ri = 0; ri < 4; ri++) {
          var rib = new THREE.Mesh(ribG, MAT.housing2);
          rib.position.set((HX0 + HX1) / 2 + (ri - 1.5) * 230,
                           HY0 + 74, rz * (HZ1 - WALL + 12));
          lower.add(rib);
        }
      }

      // 轴承座凸台
      function boss(x, y, rOut, len, dirn) {
        var b = new THREE.Mesh(lathe([
          [rOut * 0.72, 0], [rOut, 0], [rOut, len],
          [rOut * 0.72, len], [rOut * 0.72, 0]
        ], 44), MAT.castIron2);
        if (dirn < 0) b.geometry.rotateY(Math.PI);
        b.position.set(x, y, 0);
        lower.add(b);
        return b;
      }
      boss(HX0, AX.input.y, 150, 96, -1);
      boss(HX1, AX.out.y, 205, 100, 1);

      // 铭牌
      var plate = new THREE.Mesh(
        new THREE.BoxGeometry(200, 96, 8), MAT.brass);
      plate.position.set(60, HY0 + 210, HZ1 - 6);
      lower.add(plate);

      // 散热筋（前后侧面竖向薄片）
      var finGeo = new THREE.BoxGeometry(18, 620, 40);
      for (var fi = 0; fi < 6; fi++) {
        var fx = HX0 + 130 + fi * 158;
        for (var fz = -1; fz <= 1; fz += 2) {
          var fin = new THREE.Mesh(finGeo, MAT.housing2);
          fin.position.set(fx, HY0 + 420, fz * (HZ1 + 18));
          lower.add(fin);
        }
      }

      // 安装底脚
      var footGeo = new THREE.BoxGeometry(240, 56, HZ1 - HZ0 + 170);
      for (var ff = 0; ff < 2; ff++) {
        var foot = new THREE.Mesh(footGeo, MAT.housing2);
        foot.position.set(HX0 + 150 + ff * (HX1 - HX0 - 300), HY0 - 24, 0);
        lower.add(foot);
      }

      // 侧面圆形油位观察窗
      var winRim = new THREE.Mesh(lathe([
        [0, 0], [96, 0], [96, 26], [78, 30], [78, 34], [0, 34]
      ], 40), MAT.bolt);
      winRim.geometry.rotateY(-Math.PI / 2);
      winRim.position.set(-260, -520, HZ1 + 6);
      lower.add(winRim);
      var winGlass = new THREE.Mesh(
        new THREE.CylinderGeometry(76, 76, 10, 32), MAT.glass);
      winGlass.rotation.x = Math.PI / 2;
      winGlass.position.set(-260, -520, HZ1 + 22);
      lower.add(winGlass);
    })();
    part('housing-lower', lower);

    /* ---- 上箱盖 ---- */
    var upper = new THREE.Group();
    (function () {
      var t = WALL;
      // 侧壁
      upper.add(new THREE.Mesh(
        ringY(HX0, HZ0, HX1, HZ1, 78, t, SPLIT_Y, 150), MAT.housing));
      // 顶板
      upper.add(new THREE.Mesh(
        slabY(HX0, HZ0, HX1, HZ1, 78, SPLIT_Y + 150, 46), MAT.housing));
      // 底部法兰边
      upper.add(new THREE.Mesh(
        ringY(HX0 - 46, HZ0 - 46, HX1 + 46, HZ1 + 46, 90, 46,
              SPLIT_Y, 38), MAT.housing2));
      // 顶部凸台
      upper.add(new THREE.Mesh(
        slabY(HX0 + 120, HZ0 + 130, HX1 - 120, HZ1 - 130, 60,
              SPLIT_Y + 196, 40), MAT.housing2));
      // 加强筋
      for (var i = 0; i < 4; i++) {
        var rib = new THREE.Mesh(
          new THREE.BoxGeometry(26, 150, HZ1 - HZ0 + 30), MAT.housing2);
        rib.position.set(HX0 + 90 + i * 260, SPLIT_Y + 74, 0);
        upper.add(rib);
      }
    })();
    part('housing-upper', upper);

    /* ---- 检查孔盖 ---- */
    var cover = new THREE.Group();
    (function () {
      var y0 = SPLIT_Y + 236;
      cover.add(new THREE.Mesh(
        slabY(40, -150, 320, 150, 34, y0, 26), MAT.castIron2));
      var bg = new THREE.CylinderGeometry(13, 13, 34, 6);
      for (var i = 0; i < 4; i++) {
        var b = new THREE.Mesh(bg, MAT.bolt);
        b.position.set(40 + (i % 2 ? 250 : 30), y0 + 18, (i < 2 ? -1 : 1) * 118);
        cover.add(b);
      }
      // 吊环
      var ring = new THREE.Mesh(
        new THREE.TorusGeometry(30, 9, 10, 24), MAT.bolt);
      ring.rotation.y = Math.PI / 2;
      ring.position.set(180, y0 + 46, 0);
      cover.add(ring);
    })();
    part('inspection-cover', cover);

    /* ---- 透气帽 ---- */
    var breather = new THREE.Group();
    (function () {
      var base = new THREE.Mesh(
        lathe([[0, 0], [46, 0], [46, 34], [30, 40], [30, 120],
               [46, 126], [46, 150], [0, 150]], 32), MAT.bolt);
      base.geometry.rotateZ(-Math.PI / 2);
      base.position.set(-300, SPLIT_Y + 236, 190);
      breather.add(base);
    })();
    part('breather', breather);

    /* ---- 放油螺塞 ---- */
    var plug = new THREE.Group();
    (function () {
      var p = makePlug(34, 56, 46);
      p.rotation.z = -Math.PI / 2;
      p.position.set(0, HY0 + 22, 0);
      plug.add(p);
    })();
    part('oil-drain-plug', plug);

    /* ---- 油标尺 ---- */
    var gauge = new THREE.Group();
    (function () {
      var g = new THREE.Mesh(
        lathe([[0, 0], [26, 0], [26, 40], [34, 44], [34, 92],
               [26, 98], [26, 110], [0, 110]], 28), MAT.bolt);
      g.geometry.rotateZ(-Math.PI / 2);
      g.position.set(330, -560, HZ1 - 4);
      gauge.add(g);
      var glass = new THREE.Mesh(
        new THREE.CylinderGeometry(17, 17, 46, 20), MAT.glass);
      glass.rotation.x = Math.PI / 2;
      glass.position.set(330, -560, HZ1 + 62);
      gauge.add(glass);
    })();
    part('oil-level-gauge', gauge);

    /* ---- 箱体联接螺栓 ---- */
    var bolts = new THREE.Group();
    (function () {
      var head = new THREE.CylinderGeometry(21, 21, 22, 6);
      var shank = new THREE.CylinderGeometry(13, 13, 96, 12);
      var pts = [];
      var xs = [-370, -180, 10, 200, 390];
      for (var i = 0; i < xs.length; i++) {
        pts.push([xs[i], HZ1 + 20]);
        pts.push([xs[i], HZ0 - 20]);
      }
      pts.push([HX0 - 20, 0]);
      pts.push([HX1 + 20, 0]);
      for (var k = 0; k < pts.length; k++) {
        var h = new THREE.Mesh(head, MAT.bolt);
        h.position.set(pts[k][0], SPLIT_Y + 60, pts[k][1]);
        bolts.add(h);
        var s = new THREE.Mesh(shank, MAT.bolt);
        s.position.set(pts[k][0], SPLIT_Y + 8, pts[k][1]);
        bolts.add(s);
      }
    })();
    part('housing-bolts', bolts);

    /* ---- 吊耳 ---- */
    var eyes = new THREE.Group();
    (function () {
      var shape = new THREE.Shape();
      shape.moveTo(-46, 0); shape.lineTo(46, 0); shape.lineTo(46, 44);
      shape.lineTo(20, 44); shape.lineTo(20, 96); shape.lineTo(-20, 96);
      shape.lineTo(-20, 44); shape.lineTo(-46, 44); shape.closePath();
      var hole = new THREE.Path();
      hole.absarc(0, 66, 22, 0, Math.PI * 2, true);
      shape.holes.push(hole);
      var eg = new THREE.ExtrudeGeometry(shape, {
        depth: 26, bevelEnabled: false, curveSegments: 10
      });
      eg.translate(0, 0, -13);
      var pos = [[-390, HZ0 + 80], [440, HZ1 - 80]];
      for (var i = 0; i < pos.length; i++) {
        var m = new THREE.Mesh(eg, MAT.castIron2);
        m.rotation.y = Math.PI / 2;
        m.position.set(pos[i][0], SPLIT_Y + 196, pos[i][1]);
        eyes.add(m);
      }
    })();
    part('lifting-eyes', eyes);

    /* ---- 输入轴系 ---- */
    var inputShaft = new THREE.Group();
    (function () {
      // 轴颈按轴承内径定：前 32222 φ110(r55)、后 32220 φ100(r50)
      // 小齿轮孔 φ110(r55)，轴肩处过渡到 r50
      var s = makeShaft([
        [0, -610], [55, -610], [55, -120], [50, -120],
        [50, -30], [0, -30]
      ]);
      s.position.set(0, AX.input.y, 0);
      inputShaft.add(s);
      // 键槽凸台
      var key = new THREE.Mesh(new THREE.BoxGeometry(96, 12, 18), MAT.shaft);
      key.position.set(-300, AX.input.y + 57, 0);
      inputShaft.add(key);
    })();
    part('input-shaft', inputShaft);

    var inputPinion = new THREE.Group();
    (function () {
      var g = makeGear({
        teeth: 29, mt: MT1, thickness: B1,
        helix: B1 * Math.tan(BETA1) / (MT1 * 29 / 2),
        boreR: 55, sign: 1,
        // 配对的大齿轮在 -Y 方向；本齿轮此处出"齿"，对方出"槽"
        phase: meshPhase(29, new THREE.Vector3(0, -1, 0), true)
      });
      g.position.set(X_STAGE1, AX.input.y, 0);
      inputPinion.add(g);
    })();
    part('input-pinion', inputPinion);

    var ibf = new THREE.Group();
    (function () {
      var b = makeBearing(55, 100, 56, 15, true, true);  // 32222 左端，锥顶朝 +X（面向中间）
      b.position.set(-450, AX.input.y, 0);
      ibf.add(b);
    })();
    part('input-bearing-fwd', ibf);

    var iba = new THREE.Group();
    (function () {
      var b = makeBearing(50, 90, 49, 13, true, false); // 32220 右端，锥顶朝 -X（面向中间）
      b.position.set(-80, AX.input.y, 0);
      iba.add(b);
    })();
    part('input-bearing-aft', iba);

    var iseal = new THREE.Group();
    (function () {
      var s = makeSeal(55, 72, 20);   // 110×140×12
      s.position.set(-530, AX.input.y, 0);
      iseal.add(s);
    })();
    part('input-seal', iseal);

    var iflange = new THREE.Group();
    (function () {
      var f = makeFlange(160, 55, 58, 9, 8, 95, 74);  // φ320 外径 / 8×φ18
      f.position.set(-580, AX.input.y, 0);
      iflange.add(f);
    })();
    part('input-flange', iflange);

    /* ---- 中间轴系 ---- */
    var midShaft = new THREE.Group();
    (function () {
      // 前 22326 φ130(r65)、后 22324 φ120(r60)
      var s = makeShaft([
        [0, -462], [65, -462], [65, 140], [60, 140],
        [60, 462], [0, 462]
      ]);
      s.position.set(0, AX.mid.y, 0);
      midShaft.add(s);
    })();
    part('intermediate-shaft', midShaft);

    var midWheel = new THREE.Group();
    (function () {
      var g = makeGear({
        teeth: 76, mt: MT1, thickness: B1,
        helix: B1 * Math.tan(BETA1) / (MT1 * 76 / 2),
        boreR: 65, sign: -1,
        // 配对的小齿轮在 +Y 方向；此处必须出"槽"
        phase: meshPhase(76, new THREE.Vector3(0, 1, 0), false)
      });
      g.position.set(X_STAGE1, AX.mid.y, 0);
      midWheel.add(g);
    })();
    part('intermediate-wheel', midWheel);

    var midPinion = new THREE.Group();
    (function () {
      var g = makeGear({
        teeth: 38, mt: MT2, thickness: B2,
        helix: B2 * Math.tan(BETA2) / (MT2 * 38 / 2),
        boreR: 60, sign: -1,
        // 配对的大齿轮在 -Y 方向；此处出"齿"
        phase: meshPhase(38, new THREE.Vector3(0, -1, 0), true)
      });
      g.position.set(X_STAGE2, AX.mid.y, 0);
      midPinion.add(g);
    })();
    part('intermediate-pinion', midPinion);

    var mbf = new THREE.Group();
    (function () {
      var b = makeBearing(65, 140, 93, 17, false);  // 22326 φ130×φ280×93
      b.position.set(-400, AX.mid.y, 0);
      mbf.add(b);
    })();
    part('intermediate-bearing-fwd', mbf);

    var mba = new THREE.Group();
    (function () {
      var b = makeBearing(60, 130, 86, 15, false);  // 22324 φ120×φ260×86
      b.position.set(400, AX.mid.y, 0);
      mba.add(b);
    })();
    part('intermediate-bearing-aft', mba);

    /* ---- 输出轴系 ---- */
    var outShaft = new THREE.Group();
    (function () {
      // 前 32234 φ170(r85)、后 32232 φ160(r80)、油封 φ170(r85)、轴伸 φ220(r110)
      var s = makeShaft([
        [0, 30], [85, 30], [85, 420], [80, 420], [80, 500],
        [85, 500], [85, 545], [110, 545], [110, 660], [0, 660]
      ]);
      s.position.set(0, AX.out.y, 0);
      outShaft.add(s);
      var key = new THREE.Mesh(new THREE.BoxGeometry(110, 16, 28), MAT.shaft);
      key.position.set(600, AX.out.y + 112, 0);
      outShaft.add(key);
    })();
    part('output-shaft', outShaft);

    var outWheel = new THREE.Group();
    (function () {
      var g = makeGear({
        teeth: 65, mt: MT2, thickness: B2,
        helix: B2 * Math.tan(BETA2) / (MT2 * 65 / 2),
        boreR: 85, sign: 1,
        // 配对的小齿轮在 +Y 方向；此处必须出"槽"
        phase: meshPhase(65, new THREE.Vector3(0, 1, 0), false)
      });
      g.position.set(X_STAGE2, AX.out.y, 0);
      outWheel.add(g);
    })();
    part('output-wheel', outWheel);

    var obf = new THREE.Group();
    (function () {
      var b = makeBearing(85, 155, 91, 17, true, true);  // 32234 左端，锥顶朝 +X
      b.position.set(60, AX.out.y, 0);
      obf.add(b);
    })();
    part('output-bearing-fwd', obf);

    var oba = new THREE.Group();
    (function () {
      var b = makeBearing(80, 145, 84, 15, true, false); // 32232 右端，锥顶朝 -X
      b.position.set(430, AX.out.y, 0);
      oba.add(b);
    })();
    part('output-bearing-aft', oba);

    var oseal = new THREE.Group();
    (function () {
      var s = makeSeal(85, 108, 22);  // 170×205×15
      s.position.set(520, AX.out.y, 0);
      oseal.add(s);
    })();
    part('output-seal', oseal);

    var oflange = new THREE.Group();
    (function () {
      var f = makeFlange(240, 110, 64, 13, 12, 150, 86); // φ480 外径 / 12×φ26
      f.position.set(618, AX.out.y, 0);
      oflange.add(f);
    })();
    part('output-flange', oflange);

    /* ---- 计算包围盒（合箱 / 全爆） ---- */
    root.updateMatrixWorld(true);
    var boxA = new THREE.Box3().setFromObject(root);

    var boxB = new THREE.Box3();
    var tmpBox = new THREE.Box3();
    for (var pi = 0; pi < parts.length; pi++) {
      var pp = parts[pi];
      tmpBox.setFromObject(pp.obj);
      tmpBox.translate(pp.dir.clone().multiplyScalar(pp.dist));
      boxB.union(tmpBox);
    }

    // 转动系统：按轴分组，记录每个零件的轴心与所属轴
    var ROTOR = {
      input:        { axisY: AX.input.y, axisZ: 0, speed: 1,        dir: 1,
                      ids: ['input-shaft','input-pinion','input-bearing-fwd',
                            'input-bearing-aft','input-seal','input-flange'] },
      intermediate: { axisY: AX.mid.y,   axisZ: 0, speed: -29/76,    dir: -1,
                      ids: ['intermediate-shaft','intermediate-wheel',
                            'intermediate-pinion','intermediate-bearing-fwd',
                            'intermediate-bearing-aft'] },
      output:       { axisY: AX.out.y,   axisZ: 0, speed: 29/76*38/65, dir: 1,
                      ids: ['output-shaft','output-wheel','output-bearing-fwd',
                            'output-bearing-aft','output-seal','output-flange'] }
    };

    return {
      root: root,
      parts: parts,
      byId: byId,
      rotor: ROTOR,
      gearRatio: { z1: 29, z2: 76, z3: 38, z4: 65 },
      boxAssembled: boxA,
      boxExploded: boxB,
      splitY: SPLIT_Y,
      axes: AX,
      stage1X: X_STAGE1,
      stage2X: X_STAGE2
    };
  }

  window.GearboxModel = { build: build, MAT: MAT, initMaterials: initMaterials };
})();
