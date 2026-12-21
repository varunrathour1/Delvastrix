// Interactive 3D Product Studio: every featured product is modelled procedurally, branded with
// canvas-drawn labels, and has a hands-on action (pop a tablet, press the plunger, explode the mask...).
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Vector2, Vector3, Box3, Raycaster, MathUtils,
  Mesh, Sprite, SpriteMaterial, MeshPhysicalMaterial, MeshBasicMaterial,
  BoxGeometry, CylinderGeometry, SphereGeometry, CapsuleGeometry, TorusGeometry, LatheGeometry, PlaneGeometry,
  CircleGeometry, CanvasTexture, SRGBColorSpace, DoubleSide, PMREMGenerator, ACESFilmicToneMapping,
  DirectionalLight, AmbientLight, Clock,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

var NAVY = '#0b2545', TEAL = '#13a89e', GOLD = '#e0a526';
var FONT = "'Plus Jakarta Sans', Inter, Arial, sans-serif";

var PRODUCTS = [
  { id: 'paracetamol', name: 'Paracetamol Tablets – 500 mg', cat: 'Pharmaceuticals',
    desc: 'Analgesic and antipyretic tablets, 500 mg, supplied in blister strips.', act: ['Pop a tablet', 'Reset the strip'], thumb: 'paracetamol-tablets-500-mg' },
  { id: 'vitc', name: 'Vitamin C Tablets', cat: 'Pharmaceuticals',
    desc: 'Vitamin C (ascorbic acid) tablets in a bottle pack.', act: ['Open the cap', 'Close the cap'], thumb: 'vitamin-c-tablets' },
  { id: 'syringe', name: 'Disposable Syringe – 5 ml', cat: 'Medical Devices & Disposables',
    desc: 'Single-use disposable syringe with a 5 ml graduated barrel.', act: ['Press the plunger', 'Draw back'], thumb: 'disposable-syringe-5-ml' },
  { id: 'cannula', name: 'IV Cannula – 18G', cat: 'Medical Devices & Disposables',
    desc: 'Intravenous cannula, 18G (green colour code), with wings and an injection port.', act: ['Withdraw the needle', 'Re-insert the needle'], thumb: 'iv-cannula-18g' },
  { id: 'protein', name: 'Protein Supplement Powder', cat: 'Nutraceuticals',
    desc: 'Protein supplement powder in a tub with a scoop.', act: ['Open & scoop', 'Close the lid'], thumb: 'protein-supplement-powder' },
  { id: 'multivit', name: 'Multivitamin Supplement', cat: 'Nutraceuticals',
    desc: 'Daily multivitamin supplement in a bottle pack.', act: ['Open the cap', 'Close the cap'], thumb: 'multivitamin-supplement' },
  { id: 'gloves', name: 'Surgical Gloves', cat: 'Healthcare Essentials',
    desc: 'Surgical gloves in a dispenser box for clinical use.', act: ['Pull a glove', 'Put it back'], thumb: 'surgical-gloves' },
  { id: 'mask', name: '3-Ply Face Mask', cat: 'Healthcare Essentials',
    desc: 'Three-ply face mask: an outer layer, a middle filter layer and an inner layer.', act: ['Explode the 3 layers', 'Fold them back'], thumb: '3-ply-face-mask' },
];

// ---------- helpers ----------
function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
function ease(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
function seg(p, a, b) { return ease(clamp01((p - a) / (b - a))); }

function phys(color, o) {
  return new MeshPhysicalMaterial(Object.assign({ color: color, roughness: 0.4, metalness: 0, clearcoat: 0.3, clearcoatRoughness: 0.3 }, o || {}));
}
function glass(o) {
  return new MeshPhysicalMaterial(Object.assign({ color: 0xffffff, roughness: 0.06, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.28, depthWrite: false, side: DoubleSide }, o || {}));
}
var steel = function () { return phys(0xdfe4ea, { metalness: 1, roughness: 0.18, clearcoat: 0 }); };

function canvasTex(w, h, draw, transparent) {
  var c = document.createElement('canvas');
  c.width = w; c.height = h;
  var x = c.getContext('2d');
  if (!transparent) { x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h); }
  draw(x, w, h);
  var t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function text(x, str, px, color, cx, cy, weight, align) {
  x.font = Math.min(weight || 700, 700) + ' ' + px + 'px ' + FONT;
  x.fillStyle = color;
  x.textAlign = align || 'center';
  x.textBaseline = 'middle';
  x.fillText(str, cx, cy);
}

var LOGO = null;   // assets/logo-mark.png once loaded

// logo mark (or a medical cross fallback) + DELVASTRIX MEDSYS wordmark
function brand(x, cx, cy, px, color, crossColor) {
  x.font = '700 ' + px + 'px ' + FONT;
  var label = 'DELVASTRIX MEDSYS';
  var tw = x.measureText(label).width;
  var s = LOGO ? px * 1.7 : px * 0.9, gap = px * 0.45;
  var startX = cx - (tw + s + gap) / 2;
  if (LOGO) {
    x.drawImage(LOGO, startX, cy - s / 2, s, s);
  } else {
    x.fillStyle = crossColor || TEAL;
    var bar = s / 3;
    x.fillRect(startX + bar, cy - s / 2, bar, s);
    x.fillRect(startX, cy - bar / 2, s, bar);
  }
  x.fillStyle = color;
  x.textAlign = 'left';
  x.textBaseline = 'middle';
  x.fillText(label, startX + s + gap, cy + px * 0.04);
}

function grad(x, w, h, stops, vertical) {
  var g = vertical ? x.createLinearGradient(0, 0, 0, h) : x.createLinearGradient(0, 0, w, h);
  stops.forEach(function (s, i) { g.addColorStop(i / (stops.length - 1), s); });
  x.fillStyle = g;
  x.fillRect(0, 0, w, h);
}

function pillSprite(label) {
  var tex = canvasTex(512, 128, function (x, w, h) {
    x.fillStyle = 'rgba(11,37,69,0.88)';
    var r = 56;
    x.beginPath();
    x.moveTo(r, 8); x.lineTo(w - r, 8); x.arc(w - r, h / 2, h / 2 - 8, -Math.PI / 2, Math.PI / 2);
    x.lineTo(r, h - 8); x.arc(r, h / 2, h / 2 - 8, Math.PI / 2, -Math.PI / 2);
    x.fill();
    x.strokeStyle = '#5fe3d6'; x.lineWidth = 4; x.stroke();
    text(x, label, 52, '#ffffff', w / 2, h / 2 + 2, 700);
  }, true);
  var s = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthTest: false, opacity: 0 }));
  s.scale.set(1.25, 0.31, 1);
  s.renderOrder = 10;
  return s;
}

// =====================================================================
// Product builders. Each returns { group, update(p, t) } with the model resting on y = 0.
// =====================================================================

function buildParacetamol() {
  var g = new Group();

  var faceTex = canvasTex(1024, 640, function (x, w, h) {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
    x.fillStyle = NAVY; x.fillRect(0, 0, w, 120);
    brand(x, w / 2, 60, 44, '#ffffff', '#5fe3d6');
    x.fillStyle = TEAL; x.fillRect(0, h - 70, w, 70);
    x.fillStyle = GOLD; x.fillRect(0, h - 82, w, 12);
    text(x, 'PARACETAMOL', 112, NAVY, w / 2, 260, 800);
    text(x, 'Tablets  500 mg', 64, TEAL, w / 2, 370, 700);
    x.strokeStyle = '#d5dde6'; x.lineWidth = 3;
    x.beginPath(); x.moveTo(140, 440); x.lineTo(w - 140, 440); x.stroke();
    text(x, 'Pharmaceuticals', 40, '#5b6b7d', w / 2, 500, 600);
    text(x, 'delvastrix-medsys', 34, '#ffffff', w / 2, h - 35, 600);
  });
  var sideTex = canvasTex(512, 512, function (x, w, h) {
    x.fillStyle = NAVY; x.fillRect(0, 0, w, h);
    x.save(); x.translate(w / 2, h / 2); x.rotate(-Math.PI / 2);
    text(x, 'PARACETAMOL 500', 54, '#ffffff', 0, 0, 800);
    x.restore();
  });
  var white = phys(0xffffff, { roughness: 0.5 });
  var face = phys(0xffffff, { map: faceTex, roughness: 0.42, clearcoat: 0.5 });
  var side = phys(0xffffff, { map: sideTex, roughness: 0.45, clearcoat: 0.5 });
  var box = new Mesh(new BoxGeometry(2.1, 1.3, 0.62), [side, side, white, white, face, face]);
  box.position.set(-0.15, 0.65, -0.55);
  box.rotation.y = 0.18;
  g.add(box);

  // blister strip lying in front of the carton
  var foilTex = canvasTex(1024, 512, function (x, w, h) {
    grad(x, w, h, ['#c9d1da', '#eef2f6', '#b9c3cf', '#e5eaf0'], false);
    x.globalAlpha = 0.55;
    x.save(); x.rotate(-0.2);
    for (var row = -1; row < 8; row++) {
      for (var col = -1; col < 4; col++) {
        text(x, 'PARACETAMOL 500 mg  •  DELVASTRIX', 26, NAVY, col * 380 + (row % 2) * 160, row * 70, 700, 'left');
      }
    }
    x.restore();
  });
  var blister = new Group();
  var plate = new Mesh(new BoxGeometry(2.1, 0.96, 0.03), [steel(), steel(), steel(), steel(), phys(0xffffff, { map: foilTex, metalness: 0.75, roughness: 0.3 }), steel()]);
  blister.add(plate);
  var bubbleMat = glass({ opacity: 0.34 });
  var tabMat = phys(0xffffff, { roughness: 0.65, clearcoat: 0.1 });
  var domeGeo = new SphereGeometry(0.17, 28, 14, 0, Math.PI * 2, 0, Math.PI / 2);
  var tabGeo = new CylinderGeometry(0.13, 0.13, 0.075, 32);
  var tablets = [], bubbles = [];
  for (var r = 0; r < 2; r++) {
    for (var c = 0; c < 5; c++) {
      var px = -0.76 + c * 0.38, py = r === 0 ? 0.22 : -0.22;
      var dome = new Mesh(domeGeo, bubbleMat);
      dome.position.set(px, py, 0.015);
      dome.scale.set(1, 0.62, 1);
      dome.rotation.x = Math.PI / 2;
      blister.add(dome);
      var tab = new Mesh(tabGeo, tabMat);
      tab.rotation.x = Math.PI / 2;
      tab.position.set(px, py, 0.06);
      blister.add(tab);
      tablets.push(tab); bubbles.push(dome);
    }
  }
  blister.position.set(0.15, 0.09, 0.7);
  blister.rotation.set(-1.32, 0, -0.12);
  g.add(blister);

  // the tablets that pop out on the action (front row, middle three)
  var popping = [7, 6, 8];
  function update(p) {
    popping.forEach(function (idx, i) {
      var t = seg(p, i * 0.18, 0.55 + i * 0.18);
      var tab = tablets[idx];
      var base = bubbles[idx].position;
      var arc = Math.sin(t * Math.PI) * 0.55;
      tab.position.set(base.x + t * (0.35 * (i - 1)), base.y - t * 0.55, 0.06 + arc + t * 0.06);
      tab.rotation.x = Math.PI / 2 + t * Math.PI * 2;
      bubbles[idx].scale.y = 0.62 - t * 0.46;
    });
  }
  return { group: g, update: update };
}

function buildBottle(o) {
  var g = new Group();
  var prof = [[0, 0], [0.62, 0], [0.7, 0.03], [0.73, 0.12], [0.73, 1.55], [0.69, 1.72], [0.56, 1.86], [0.4, 1.93], [0.37, 1.95], [0.37, 2.13], [0, 2.13]];
  var body = new Mesh(new LatheGeometry(prof.map(function (q) { return new Vector2(q[0], q[1]); }), 72), phys(o.bottle, { roughness: 0.28, clearcoat: 0.8 }));
  g.add(body);

  var labelTex = canvasTex(2048, 640, o.drawLabel);
  var label = new Mesh(new CylinderGeometry(0.738, 0.738, 1.22, 96, 1, true, Math.PI, Math.PI * 2), phys(0xffffff, { map: labelTex, roughness: 0.38, clearcoat: 0.7 }));
  label.position.y = 0.84;
  g.add(label);

  var cap = new Group();
  var capMat = phys(o.cap, { roughness: 0.35, clearcoat: 0.6 });
  var capBody = new Mesh(new CylinderGeometry(0.47, 0.48, 0.48, 72), capMat);
  capBody.position.y = 0.24;
  cap.add(capBody);
  for (var i = 0; i < 36; i++) {
    var rib = new Mesh(new BoxGeometry(0.03, 0.4, 0.03), capMat);
    var a = (i / 36) * Math.PI * 2;
    rib.position.set(Math.cos(a) * 0.48, 0.24, Math.sin(a) * 0.48);
    rib.rotation.y = -a;
    cap.add(rib);
  }
  var top = new Mesh(new CylinderGeometry(0.42, 0.42, 0.012, 48), phys(0xffffff, { color: o.capTop || o.cap, roughness: 0.3 }));
  top.position.y = 0.485;
  cap.add(top);
  cap.position.y = 1.9;
  g.add(cap);

  var pills = [];
  for (var k = 0; k < 4; k++) {
    var pill = o.capsulePills
      ? new Mesh(new CapsuleGeometry(0.09, 0.2, 8, 16), phys(k % 2 ? o.pill : o.pill2 || o.pill, { roughness: 0.25, clearcoat: 0.8 }))
      : new Mesh(new CylinderGeometry(0.15, 0.15, 0.08, 32), phys(o.pill, { roughness: 0.6 }));
    pill.visible = false;
    g.add(pill);
    pills.push(pill);
  }

  function update(p, t) {
    var lift = seg(p, 0, 0.45);
    var swing = seg(p, 0.3, 0.75);
    cap.position.set(swing * 1.05, 1.9 + lift * 0.75 - swing * 0.35, swing * 0.15);
    cap.rotation.set(0, lift * Math.PI * 2.5, -swing * 0.85);
    pills.forEach(function (pill, i) {
      var q = seg(p, 0.45 + i * 0.1, 0.85 + i * 0.05);
      pill.visible = q > 0.001;
      var ang = i * 1.7 + t * 0.6;
      pill.position.set(Math.cos(ang) * 0.35 * q - 0.1 * q, 2.05 + q * (0.55 + i * 0.22), Math.sin(ang) * 0.35 * q);
      pill.rotation.set(t * (1 + i * 0.3), t * 0.8, i);
    });
  }
  return { group: g, update: update };
}

function buildVitC() {
  return buildBottle({
    bottle: 0xffffff, cap: 0xf28c1e, pill: 0xf6a623,
    drawLabel: function (x, w, h) {
      grad(x, w, h, ['#ffb347', '#f7931e', '#f15a24'], false);
      // front panel centred at u = 0.5
      var cx = w / 2;
      x.fillStyle = 'rgba(255,255,255,0.96)';
      x.fillRect(cx - 470, 0, 940, 110);
      brand(x, cx, 56, 46, NAVY, TEAL);
      text(x, 'VITAMIN C', 150, '#ffffff', cx, 270, 800);
      text(x, 'TABLETS', 72, '#fff4e0', cx, 395, 700);
      x.fillStyle = NAVY; x.fillRect(cx - 470, h - 120, 940, 120);
      text(x, 'Ascorbic acid', 48, '#ffffff', cx, h - 60, 600);
      // orange slice motif on the sides
      [cx - 700, cx + 700].forEach(function (ox) {
        x.fillStyle = 'rgba(255,255,255,0.25)';
        x.beginPath(); x.arc(ox, h / 2, 150, 0, Math.PI * 2); x.fill();
        x.strokeStyle = 'rgba(255,255,255,0.6)'; x.lineWidth = 6;
        for (var s = 0; s < 8; s++) {
          var a = (s / 8) * Math.PI * 2;
          x.beginPath(); x.moveTo(ox, h / 2); x.lineTo(ox + Math.cos(a) * 140, h / 2 + Math.sin(a) * 140); x.stroke();
        }
      });
    },
  });
}

function buildMultivit() {
  return buildBottle({
    bottle: 0x16325c, cap: 0xffffff, capTop: 0x13a89e, pill: 0xe0a526, pill2: 0xc0392b, capsulePills: true,
    drawLabel: function (x, w, h) {
      grad(x, w, h, ['#0b2545', '#13315c', '#0e6e6a'], false);
      var cx = w / 2;
      var dots = ['#e0a526', '#e74c3c', '#2ecc71', '#5fe3d6', '#f39c12', '#9b59b6'];
      for (var i = 0; i < 40; i++) {
        x.fillStyle = dots[i % dots.length];
        x.globalAlpha = 0.35;
        var dx = (i * 211) % w, dy = 140 + ((i * 97) % (h - 280));
        if (Math.abs(dx - cx) < 520) continue;
        x.beginPath(); x.arc(dx, dy, 18 + (i % 4) * 8, 0, Math.PI * 2); x.fill();
      }
      x.globalAlpha = 1;
      brand(x, cx, 70, 46, '#ffffff', '#5fe3d6');
      text(x, 'MULTI', 120, '#e0a526', cx, 220, 800);
      text(x, 'VITAMIN', 120, '#ffffff', cx, 345, 800);
      text(x, 'SUPPLEMENT', 56, '#5fe3d6', cx, 460, 700);
      x.fillStyle = GOLD; x.fillRect(cx - 420, h - 70, 840, 8);
      text(x, 'Nutraceuticals', 40, '#c3d4e4', cx, h - 32, 600);
    },
  });
}

function buildProtein() {
  var g = new Group();
  var labelTex = canvasTex(2048, 768, function (x, w, h) {
    grad(x, w, h, ['#071a33', '#0b2545', '#102f57'], true);
    var cx = w / 2;
    x.fillStyle = TEAL; x.fillRect(0, h - 140, w, 22);
    x.fillStyle = GOLD; x.fillRect(0, h - 110, w, 8);
    brand(x, cx, 90, 50, '#ffffff', '#5fe3d6');
    text(x, 'PROTEIN', 190, GOLD, cx, 300, 800);
    text(x, 'SUPPLEMENT POWDER', 76, '#ffffff', cx, 445, 700);
    text(x, 'Nutraceuticals', 46, '#9fb6cc', cx, h - 50, 600);
    // lightning stripes on the sides
    x.globalAlpha = 0.18; x.fillStyle = '#5fe3d6';
    [cx - 760, cx + 560].forEach(function (ox) {
      x.beginPath(); x.moveTo(ox, 120); x.lineTo(ox + 200, 120); x.lineTo(ox + 90, 360); x.lineTo(ox + 220, 360); x.lineTo(ox + 20, 640); x.lineTo(ox + 80, 420); x.lineTo(ox - 40, 420); x.closePath(); x.fill();
    });
    x.globalAlpha = 1;
  });
  var side = new Mesh(new CylinderGeometry(1.02, 0.96, 1.6, 96, 1, true, Math.PI, Math.PI * 2), phys(0xffffff, { map: labelTex, roughness: 0.32, clearcoat: 0.8, side: DoubleSide }));
  side.position.y = 0.8;
  g.add(side);
  var bottom = new Mesh(new CircleGeometry(0.96, 64), phys(0x0b2545));
  bottom.rotation.x = Math.PI / 2;
  g.add(bottom);
  var powder = new Mesh(new CircleGeometry(1.0, 64), phys(0xead9b8, { roughness: 1, clearcoat: 0 }));
  powder.rotation.x = -Math.PI / 2;
  powder.position.y = 1.5;
  g.add(powder);
  var rim = new Mesh(new TorusGeometry(1.02, 0.03, 12, 96), phys(0x0b2545, { roughness: 0.3 }));
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 1.6;
  g.add(rim);

  var lid = new Group();
  var lidMat = phys(0xe0a526, { roughness: 0.3, metalness: 0.35, clearcoat: 1 });
  var lidBody = new Mesh(new CylinderGeometry(1.08, 1.08, 0.3, 96), lidMat);
  lidBody.position.y = 0.15;
  lid.add(lidBody);
  var lidTop = new Mesh(new CircleGeometry(0.98, 64), phys(0xffffff, {
    map: canvasTex(512, 512, function (x, w, h) {
      grad(x, w, h, ['#f2c14e', '#e0a526'], true);
      x.strokeStyle = 'rgba(255,255,255,0.7)'; x.lineWidth = 10;
      x.beginPath(); x.arc(w / 2, h / 2, 220, 0, Math.PI * 2); x.stroke();
      text(x, 'DELVASTRIX', 62, NAVY, w / 2, h / 2 - 20, 800);
      text(x, 'MEDSYS', 44, NAVY, w / 2, h / 2 + 45, 700);
    }), roughness: 0.3, metalness: 0.3, clearcoat: 1,
  }));
  lidTop.rotation.x = -Math.PI / 2;
  lidTop.position.y = 0.302;
  lid.add(lidTop);
  lid.position.y = 1.5;
  g.add(lid);

  var scoop = new Group();
  var scoopMat = phys(0xffffff, { roughness: 0.3, clearcoat: 0.8, side: DoubleSide });
  var cup = new Mesh(new CylinderGeometry(0.26, 0.22, 0.28, 40, 1, true), scoopMat);
  scoop.add(cup);
  var cupBase = new Mesh(new CircleGeometry(0.22, 40), scoopMat);
  cupBase.rotation.x = -Math.PI / 2; cupBase.position.y = -0.14;
  scoop.add(cupBase);
  var heap = new Mesh(new SphereGeometry(0.25, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), phys(0xead9b8, { roughness: 1, clearcoat: 0 }));
  heap.scale.y = 0.55; heap.position.y = 0.1;
  scoop.add(heap);
  var handle = new Mesh(new BoxGeometry(0.75, 0.05, 0.12), phys(0x13a89e, { roughness: 0.3, clearcoat: 0.8 }));
  handle.position.set(0.6, 0.1, 0);
  scoop.add(handle);
  scoop.position.set(0, 1.2, 0);
  scoop.visible = false;
  g.add(scoop);

  function update(p, t) {
    var a = seg(p, 0, 0.5);
    lid.position.set(-a * 1.55, 1.5 + Math.sin(a * Math.PI) * 0.9 + a * 0.35, -a * 0.3);
    lid.rotation.set(0, 0, a * 1.1);
    var b = seg(p, 0.45, 1);
    scoop.visible = b > 0.001;
    scoop.position.set(b * 0.5, 1.2 + b * 1.25 + Math.sin(t * 2) * 0.04 * b, b * 0.15);
    scoop.rotation.set(0, b * 0.6, -b * 0.25);
  }
  return { group: g, update: update };
}

function buildSyringe() {
  var g = new Group();
  var s = new Group();
  // axis = +x (needle side)
  function along(mesh) { mesh.rotation.z = -Math.PI / 2; return mesh; }

  var gradTex = canvasTex(512, 1024, function (x, w, h) {
    // canvas top = needle end. 5 ml range spans the barrel between v=0.92 (0 ml) and v=0.17 (5 ml)
    x.clearRect(0, 0, w, h);
    var top = h * 0.08, bottom = h * 0.83;
    x.strokeStyle = NAVY; x.fillStyle = NAVY;
    for (var i = 0; i <= 25; i++) {
      var y = top + (bottom - top) * (i / 25);
      var major = i % 5 === 0;
      x.lineWidth = major ? 7 : 4;
      x.beginPath(); x.moveTo(w * 0.5 - (major ? 70 : 40), y); x.lineTo(w * 0.5 + (major ? 10 : 0), y); x.stroke();
      if (major) {
        x.save(); x.translate(w * 0.5 + 40, y); x.rotate(-Math.PI / 2);
        text(x, String(i / 5), 46, NAVY, 0, 0, 700);
        x.restore();
      }
    }
    x.save(); x.translate(w * 0.5 - 130, (top + bottom) / 2); x.rotate(-Math.PI / 2);
    text(x, 'DELVASTRIX  5 ml', 44, TEAL, 0, 0, 800);
    x.restore();
  }, true);

  var barrel = along(new Mesh(new CylinderGeometry(0.24, 0.24, 2.6, 64, 1, true), glass({ opacity: 0.3 })));
  s.add(barrel);
  var marks = along(new Mesh(new CylinderGeometry(0.243, 0.243, 2.6, 64, 1, true, Math.PI, Math.PI * 2), new MeshBasicMaterial({ map: gradTex, transparent: true, depthWrite: false })));
  s.add(marks);
  var tip = along(new Mesh(new CylinderGeometry(0.08, 0.24, 0.24, 48, 1, true), glass({ opacity: 0.4 })));
  tip.position.x = 1.42;
  s.add(tip);
  var nozzle = along(new Mesh(new CylinderGeometry(0.05, 0.07, 0.22, 24), glass({ opacity: 0.5 })));
  nozzle.position.x = 1.64;
  s.add(nozzle);
  var hub = along(new Mesh(new CylinderGeometry(0.075, 0.11, 0.32, 24), phys(0x1f6feb, { roughness: 0.25, clearcoat: 1, transparent: true, opacity: 0.9 })));
  hub.position.x = 1.86;
  s.add(hub);
  var needle = along(new Mesh(new CylinderGeometry(0.013, 0.013, 1.0, 12), steel()));
  needle.position.x = 2.5;
  s.add(needle);
  var drop = new Mesh(new SphereGeometry(0.05, 20, 16), phys(0x8fd3ff, { roughness: 0.05, transmission: 0, transparent: true, opacity: 0.85, clearcoat: 1 }));
  drop.position.x = 3.02;
  s.add(drop);
  var flange = new Mesh(new BoxGeometry(0.07, 1.0, 0.34), glass({ opacity: 0.55, depthWrite: true }));
  flange.position.x = -1.3;
  s.add(flange);

  var liquidMat = phys(0x6ec6ff, { roughness: 0.1, transparent: true, opacity: 0.5, clearcoat: 1, depthWrite: false });
  var liquid = along(new Mesh(new CylinderGeometry(0.225, 0.225, 1, 48), liquidMat));
  s.add(liquid);

  var plunger = new Group();
  var stopper = along(new Mesh(new CylinderGeometry(0.228, 0.228, 0.2, 48), phys(0x1c1f24, { roughness: 0.6, clearcoat: 0.2 })));
  plunger.add(stopper);
  var rodMat = phys(0xf4f6f8, { roughness: 0.3, clearcoat: 0.6 });
  var rodA = new Mesh(new BoxGeometry(2.5, 0.34, 0.05), rodMat);
  var rodB = new Mesh(new BoxGeometry(2.5, 0.05, 0.34), rodMat);
  rodA.position.x = rodB.position.x = -1.35;
  plunger.add(rodA); plunger.add(rodB);
  var thumb = along(new Mesh(new CylinderGeometry(0.36, 0.36, 0.06, 48), rodMat));
  thumb.position.x = -2.6;
  plunger.add(thumb);
  s.add(plunger);

  s.scale.setScalar(0.78);
  s.position.set(-0.15, 1.05, 0);
  s.rotation.set(0.25, 0, 0.12);
  g.add(s);

  function update(p) {
    var a = seg(p, 0, 0.85);
    var stopX = MathUtils.lerp(-0.85, 1.18, a);
    plunger.position.x = stopX;
    var start = stopX + 0.1, end = 1.3;
    var len = Math.max(end - start, 0.001);
    liquid.visible = len > 0.02;
    liquid.scale.set(1, len, 1);
    liquid.position.x = (start + end) / 2;
    var d = seg(p, 0.75, 1);
    drop.visible = d > 0.01;
    drop.scale.setScalar(0.4 + d * 0.8);
    drop.position.set(3.04 + d * 0.05, -d * 0.12, 0);
  }
  return { group: g, update: update };
}

function buildCannula() {
  var g = new Group();
  var c = new Group();
  function along(mesh) { mesh.rotation.z = -Math.PI / 2; return mesh; }
  var green = phys(0x2fb34a, { roughness: 0.22, clearcoat: 1, transparent: true, opacity: 0.92 });
  var greenSolid = phys(0x27a043, { roughness: 0.3, clearcoat: 0.8 });

  var catheter = along(new Mesh(new CylinderGeometry(0.045, 0.065, 1.45, 24, 1, true), phys(0xf6f7f8, { transparent: true, opacity: 0.75, roughness: 0.2, clearcoat: 1, side: DoubleSide })));
  catheter.position.x = 1.02;
  c.add(catheter);
  var hub = along(new Mesh(new CylinderGeometry(0.13, 0.19, 0.62, 40), green));
  hub.position.x = 0;
  c.add(hub);
  var wingGeo = new BoxGeometry(0.5, 0.03, 0.52);
  [-1, 1].forEach(function (sgn) {
    var w = new Mesh(wingGeo, greenSolid);
    w.position.set(0.05, -0.02, sgn * 0.42);
    w.rotation.x = sgn * 0.12;
    c.add(w);
  });
  var port = new Mesh(new CylinderGeometry(0.09, 0.1, 0.22, 32), phys(0xf6f7f8, { roughness: 0.3, clearcoat: 0.8 }));
  port.position.set(0.05, 0.22, 0);
  c.add(port);
  var portCap = new Mesh(new CylinderGeometry(0.13, 0.13, 0.12, 32), greenSolid);
  portCap.position.set(0.05, 0.38, 0);
  c.add(portCap);

  // needle assembly: steel needle + clear flashback chamber + green end plug (18G colour code)
  var needleSet = new Group();
  var needle = along(new Mesh(new CylinderGeometry(0.032, 0.032, 2.25, 16), steel()));
  needle.position.x = 0.75;
  needleSet.add(needle);
  var bevel = along(new Mesh(new CylinderGeometry(0.0, 0.032, 0.14, 16), steel()));
  bevel.position.x = 1.94;
  needleSet.add(bevel);
  var chamber = along(new Mesh(new CylinderGeometry(0.16, 0.16, 0.95, 40), glass({ opacity: 0.35 })));
  chamber.position.x = -0.8;
  needleSet.add(chamber);
  var grip = along(new Mesh(new CylinderGeometry(0.175, 0.175, 0.5, 40), phys(0xf6f7f8, { roughness: 0.4, transparent: true, opacity: 0.7 })));
  grip.position.x = -0.55;
  needleSet.add(grip);
  var plug = along(new Mesh(new CylinderGeometry(0.15, 0.17, 0.22, 40), greenSolid));
  plug.position.x = -1.38;
  needleSet.add(plug);
  c.add(needleSet);

  c.position.set(0.1, 0.95, 0);
  c.rotation.set(0.35, 0.2, 0.1);
  c.scale.setScalar(1.05);
  g.add(c);

  function update(p) {
    var a = seg(p, 0, 1);
    needleSet.position.x = -a * 2.35;
    needleSet.position.y = Math.sin(a * Math.PI) * 0.06;
  }
  return { group: g, update: update };
}

function buildGloves() {
  var g = new Group();
  var frontTex = canvasTex(1024, 512, function (x, w, h) {
    grad(x, w, h, ['#ffffff', '#eef7f6'], true);
    x.fillStyle = TEAL; x.fillRect(0, 0, w, 96);
    brand(x, w / 2, 48, 40, '#ffffff', '#ffffff');
    text(x, 'SURGICAL', 108, NAVY, w / 2, 210, 800);
    text(x, 'GLOVES', 108, NAVY, w / 2, 320, 800);
    x.fillStyle = GOLD; x.fillRect(w / 2 - 160, 392, 320, 8);
    text(x, 'Healthcare Essentials', 38, '#5b6b7d', w / 2, 448, 600);
  });
  var topTex = canvasTex(1024, 512, function (x, w, h) {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
    x.fillStyle = TEAL; x.fillRect(0, 0, w, 40); x.fillRect(0, h - 40, w, 40);
    x.fillStyle = '#1b2733';
    x.beginPath(); x.ellipse(w / 2, h / 2, 300, 120, 0, 0, Math.PI * 2); x.fill();
    x.strokeStyle = '#c9d4de'; x.lineWidth = 10; x.stroke();
  });
  var endTex = canvasTex(512, 512, function (x, w, h) {
    x.fillStyle = TEAL; x.fillRect(0, 0, w, h);
    text(x, 'GLOVES', 80, '#ffffff', w / 2, h / 2, 800);
  });
  var front = phys(0xffffff, { map: frontTex, roughness: 0.45, clearcoat: 0.4 });
  var topM = phys(0xffffff, { map: topTex, roughness: 0.45, clearcoat: 0.4 });
  var endM = phys(0xffffff, { map: endTex, roughness: 0.45, clearcoat: 0.4 });
  var box = new Mesh(new BoxGeometry(2.3, 1.1, 1.2), [endM, endM, topM, endM, front, front]);
  box.position.y = 0.55;
  g.add(box);

  var glove = new Group();
  var latex = phys(0xf2e2c2, { roughness: 0.5, clearcoat: 0.4, sheen: 0.6, sheenColor: 0xffffff });
  var palm = new Mesh(new SphereGeometry(0.5, 32, 24), latex);
  palm.scale.set(0.82, 1.0, 0.3);
  glove.add(palm);
  var fingerLens = [0.42, 0.5, 0.47, 0.36];
  fingerLens.forEach(function (len, i) {
    var f = new Mesh(new CapsuleGeometry(0.085, len, 8, 16), latex);
    var fx = -0.27 + i * 0.18;
    f.position.set(fx, 0.45 + len / 2, 0);
    f.rotation.z = -fx * 0.25;
    glove.add(f);
  });
  var thumb = new Mesh(new CapsuleGeometry(0.095, 0.38, 8, 16), latex);
  thumb.position.set(0.47, 0.05, 0.02);
  thumb.rotation.z = -0.9;
  glove.add(thumb);
  var cuff = new Mesh(new CylinderGeometry(0.36, 0.33, 0.75, 40, 1, true), latex);
  cuff.material = latex.clone(); cuff.material.side = DoubleSide;
  cuff.scale.z = 0.42;
  cuff.position.y = -0.62;
  glove.add(cuff);
  var roll = new Mesh(new TorusGeometry(0.36, 0.035, 10, 48), latex);
  roll.rotation.x = Math.PI / 2;
  roll.scale.y = 0.42;
  roll.position.y = -1.0;
  glove.add(roll);
  glove.scale.setScalar(0.85);
  glove.position.set(0, 0.35, 0);
  g.add(glove);

  function update(p, t, cam) {
    var a = seg(p, 0, 0.6);
    var wave = seg(p, 0.5, 1);
    var face = cam ? Math.atan2(cam.x, cam.z) : 0;
    glove.position.set(a * 0.25, 0.35 + a * 1.45, a * 0.35);
    glove.rotation.set(0, a * face, Math.sin(t * 3.2) * 0.22 * wave);
  }
  return { group: g, update: update };
}

function buildMask() {
  var g = new Group();
  var m = new Group();
  function layerGeo() {
    var geo = new PlaneGeometry(2.3, 1.25, 64, 40);
    var pos = geo.attributes.position;
    for (var i = 0; i < pos.count; i++) {
      var x = pos.getX(i), y = pos.getY(i);
      var nx = x / 1.15;
      var z = -0.42 * nx * nx + 0.035 * Math.sin(y * 15) * (1 - Math.abs(y) * 0.6);
      var pinch = 1 - 0.12 * nx * nx;
      pos.setXYZ(i, x, y * pinch, z);
    }
    geo.computeVertexNormals();
    return geo;
  }
  var outerTex = canvasTex(1024, 512, function (x, w, h) {
    grad(x, w, h, ['#8fd0f5', '#6fb8e8'], true);
    x.globalAlpha = 0.08; x.fillStyle = '#ffffff';
    for (var i = 0; i < 2600; i++) x.fillRect((i * 73) % w, (i * 151) % h, 2, 2);
    x.globalAlpha = 0.85;
    x.save(); x.translate(w - 170, h - 70);
    text(x, 'DELVASTRIX', 30, '#ffffff', 0, 0, 800);
    x.restore();
    x.globalAlpha = 1;
  });
  var outer = new Mesh(layerGeo(), phys(0xffffff, { map: outerTex, roughness: 0.85, clearcoat: 0, side: DoubleSide, sheen: 0.4, sheenColor: 0xdff4ff }));
  var middle = new Mesh(layerGeo(), phys(0xffffff, { roughness: 1, clearcoat: 0, side: DoubleSide, transparent: true, opacity: 0.92 }));
  var inner = new Mesh(layerGeo(), phys(0xf7fbff, { roughness: 0.9, clearcoat: 0, side: DoubleSide }));
  outer.position.z = 0.02; inner.position.z = -0.02;
  m.add(inner); m.add(middle); m.add(outer);

  var wire = new Mesh(new BoxGeometry(0.75, 0.035, 0.02), phys(0xffffff, { roughness: 0.5 }));
  wire.position.set(0, 0.57, 0.045);
  outer.add(wire);

  var loopMat = phys(0xffffff, { roughness: 0.7, clearcoat: 0 });
  [-1, 1].forEach(function (sgn) {
    var loop = new Mesh(new TorusGeometry(0.48, 0.016, 8, 48, Math.PI), loopMat);
    loop.rotation.z = -sgn * Math.PI / 2;
    loop.scale.set(1, 1, 1);
    loop.position.set(sgn * 1.12, 0, -0.42);
    var holder = new Group();
    holder.add(loop);
    holder.scale.x = 0.75;
    inner.add(holder);
  });

  var labels = [pillSprite('Outer layer'), pillSprite('Filter layer'), pillSprite('Inner layer')];
  labels.forEach(function (l) { g.add(l); });

  m.position.y = 1.0;
  m.rotation.x = -0.08;
  g.add(m);

  var tmp = new Vector3();
  function update(p) {
    var a = seg(p, 0, 0.8);
    outer.position.z = 0.02 + a * 0.75;
    inner.position.z = -0.02 - a * 0.75;
    m.rotation.y = -a * 0.75;
    var layers = [outer, middle, inner];
    labels.forEach(function (l, i) {
      var o = seg(p, 0.55 + i * 0.1, 0.9 + i * 0.05);
      l.material.opacity = o;
      l.visible = o > 0.01;
      tmp.set(0.15, 0.8 + i * 0.32, 0);
      layers[i].localToWorld(tmp);
      g.worldToLocal(tmp);
      l.position.copy(tmp);
    });
  }
  return { group: g, update: update };
}

var BUILDERS = {
  paracetamol: buildParacetamol, vitc: buildVitC, multivit: buildMultivit, protein: buildProtein,
  syringe: buildSyringe, cannula: buildCannula, gloves: buildGloves, mask: buildMask,
};

// =====================================================================
// Studio runtime
// =====================================================================
(function studio() {
  var section = document.getElementById('studio');
  var stage = document.getElementById('studio-stage');
  var canvas = document.getElementById('studio-canvas');
  if (!section || !stage || !canvas) return;

  var ui = {
    name: document.getElementById('studio-name'),
    cat: document.getElementById('studio-cat'),
    desc: document.getElementById('studio-desc'),
    action: document.getElementById('studio-action'),
    actionLabel: document.getElementById('studio-action-label'),
    reset: document.getElementById('studio-reset'),
    enquire: document.getElementById('studio-enquire'),
    picks: Array.prototype.slice.call(document.querySelectorAll('.studio-pick')),
    zoomIn: document.getElementById('studio-zoom-in'),
    zoomOut: document.getElementById('studio-zoom-out'),
  };

  var started = false, pendingId = null;
  var api = { select: function (id) { pendingId = id; } };

  document.addEventListener('studio:select', function (e) { api.select(e.detail); });

  function start() {
    if (started) return;
    started = true;
    var logoReady = new Promise(function (resolve) {
      var img = new Image();
      img.onload = function () { LOGO = img; resolve(); };
      img.onerror = function () { resolve(); };
      img.src = 'assets/logo-mark.png';
    });
    var fontsReady = document.fonts && document.fonts.load
      ? Promise.all([document.fonts.load("700 40px 'Plus Jakarta Sans'"), document.fonts.load("600 40px 'Plus Jakarta Sans'")])
      : Promise.resolve();
    var ready = Promise.all([logoReady, fontsReady]);
    ready.then(boot, boot);
  }

  if ('IntersectionObserver' in window) {
    var io = new IntersectionObserver(function (en) {
      if (en[0].isIntersecting) { io.disconnect(); start(); }
    }, { rootMargin: '400px 0px' });
    io.observe(section);
  } else {
    start();
  }

  function boot() {
    var renderer;
    try {
      renderer = new WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
    } catch (e) { stage.classList.add('no-3d'); return; }
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;

    var scene = new Scene();
    var pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.add(new AmbientLight(0xffffff, 0.25));
    var key = new DirectionalLight(0xffffff, 1.6);
    key.position.set(3, 6, 5);
    scene.add(key);
    var rimL = new DirectionalLight(0x5fe3d6, 1.1);
    rimL.position.set(-5, 3, -4);
    scene.add(rimL);

    var camera = new PerspectiveCamera(35, 1, 0.1, 100);
    camera.position.set(2.8, 2.6, 6.4);

    // pedestal
    var pedestal = new Group();
    var plinth = new Mesh(new CylinderGeometry(2.05, 2.2, 0.22, 96), phys(0x0f2a4d, { metalness: 0.35, roughness: 0.25, clearcoat: 1 }));
    plinth.position.y = -0.11;
    pedestal.add(plinth);
    var ring = new Mesh(new TorusGeometry(2.07, 0.018, 12, 160), new MeshBasicMaterial({ color: 0x5fe3d6 }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.002;
    pedestal.add(ring);
    var shadowTex = canvasTex(256, 256, function (x, w, h) {
      var gr = x.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      gr.addColorStop(0, 'rgba(0,0,0,0.55)');
      gr.addColorStop(0.55, 'rgba(0,0,0,0.18)');
      gr.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = gr; x.fillRect(0, 0, w, h);
    }, true);
    var shadow = new Mesh(new PlaneGeometry(3.6, 3.6), new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.004;
    pedestal.add(shadow);
    scene.add(pedestal);

    var controls = new OrbitControls(camera, canvas);
    controls.target.set(0, 1.0, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.minDistance = 3.6;
    controls.maxDistance = 11;
    controls.minPolarAngle = 0.2;
    controls.maxPolarAngle = 1.52;
    controls.autoRotate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    controls.autoRotateSpeed = 1.1;
    canvas.style.touchAction = 'pan-y';

    var resumeTimer = 0;
    controls.addEventListener('start', function () {
      controls.autoRotate = false;
      clearTimeout(resumeTimer);
      stage.classList.add('touched');
    });
    controls.addEventListener('end', function () {
      clearTimeout(resumeTimer);
      resumeTimer = setTimeout(function () { controls.autoRotate = true; }, 6000);
    });
    // wheel zoom only after the visitor engages with the canvas, so page scrolling is never hijacked
    canvas.addEventListener('pointerdown', function () { controls.enableZoom = true; });
    stage.addEventListener('pointerleave', function () { controls.enableZoom = false; });

    function zoomBy(f) {
      var off = camera.position.clone().sub(controls.target);
      var len = MathUtils.clamp(off.length() * f, controls.minDistance, controls.maxDistance);
      camera.position.copy(controls.target).add(off.setLength(len));
    }
    if (ui.zoomIn) ui.zoomIn.addEventListener('click', function () { zoomBy(0.82); });
    if (ui.zoomOut) ui.zoomOut.addEventListener('click', function () { zoomBy(1.22); });

    var cache = {};
    var current = null, outgoing = null;

    function get(id) {
      if (!cache[id]) {
        var built = BUILDERS[id]();
        built.update(0, 0);
        var center = new Box3().setFromObject(built.group).getCenter(new Vector3());
        var root = new Group();
        root.add(built.group);
        root.visible = false;
        scene.add(root);
        cache[id] = { id: id, root: root, update: built.update, p: 0, target: 0, intro: 0, bounce: 0, focusY: MathUtils.clamp(center.y + 0.1, 0.7, 1.35) };
      }
      return cache[id];
    }

    function info(id) { for (var i = 0; i < PRODUCTS.length; i++) if (PRODUCTS[i].id === id) return PRODUCTS[i]; return PRODUCTS[0]; }

    function syncUi() {
      if (!current) return;
      var d = info(current.id);
      if (ui.name) ui.name.textContent = d.name;
      if (ui.cat) ui.cat.textContent = d.cat;
      if (ui.desc) ui.desc.textContent = d.desc;
      if (ui.actionLabel) ui.actionLabel.textContent = current.target ? d.act[1] : d.act[0];
      if (ui.action) ui.action.setAttribute('aria-pressed', String(!!current.target));
      if (ui.enquire) { ui.enquire.dataset.product = d.name; ui.enquire.dataset.category = d.cat; }
      ui.picks.forEach(function (b) {
        var on = b.dataset.model === current.id;
        b.classList.toggle('active', on);
        b.setAttribute('aria-selected', String(on));
      });
    }

    function select(id) {
      if (!BUILDERS[id]) return;
      if (current && current.id === id) { current.bounce = 1; return; }
      if (current) { outgoing = current; outgoing.leaving = 1; }
      current = get(id);
      current.p = 0; current.target = 0; current.intro = 0; current.leaving = 0;
      current.root.visible = true;
      current.update(0, 0);
      syncUi();
    }
    api.select = select;

    function toggleAction() {
      if (!current) return;
      current.target = current.target ? 0 : 1;
      current.bounce = 0.6;
      stage.classList.add('touched');
      syncUi();
    }

    ui.picks.forEach(function (b) { b.addEventListener('click', function () { select(b.dataset.model); }); });
    if (ui.action) ui.action.addEventListener('click', toggleAction);
    if (ui.reset) ui.reset.addEventListener('click', function () {
      if (current) { current.target = 0; syncUi(); }
      camera.position.set(2.8, 2.6, 6.4);
      controls.target.set(0, 1.0, 0);
      controls.autoRotate = true;
      fit();
    });

    // tap the product to play its action
    var ray = new Raycaster(), ndc = new Vector2(), down = null;
    canvas.addEventListener('pointerdown', function (e) { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
    canvas.addEventListener('pointerup', function (e) {
      if (!down || !current) return;
      var moved = Math.hypot(e.clientX - down.x, e.clientY - down.y);
      var quick = performance.now() - down.t < 450;
      down = null;
      if (moved > 6 || !quick) return;
      var r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      if (ray.intersectObject(current.root, true).length) toggleAction();
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!current || e.pointerType !== 'mouse') return;
      var r = canvas.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, camera);
      canvas.style.cursor = ray.intersectObject(current.root, true).length ? 'pointer' : 'grab';
    });

    function fit() {
      var w = stage.clientWidth, h = stage.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      // keep the ~4.4 unit wide product area in frame on narrow screens
      var need = camera.aspect < 1.25 ? 7.0 / Math.max(camera.aspect, 0.6) * 0.85 : 6.3;
      var off = camera.position.clone().sub(controls.target);
      camera.position.copy(controls.target).add(off.setLength(MathUtils.clamp(need, controls.minDistance, controls.maxDistance)));
    }
    fit();
    if (window.ResizeObserver) new ResizeObserver(fit).observe(stage); else window.addEventListener('resize', fit);

    var clock = new Clock(), visible = true, raf = 0;
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) loop(); }, { threshold: 0.01 }).observe(stage);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) { clock.getDelta(); loop(); } });

    function backOut(t) { var c1 = 1.70158, c3 = c1 + 1; return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2); }

    function frame(dt, t) {
      if (current) {
        current.p += (current.target - current.p) * Math.min(1, dt * 3.2);
        if (Math.abs(current.target - current.p) < 0.0005) current.p = current.target;
        current.update(current.p, t, camera.position);
        var dy = (current.focusY - controls.target.y) * Math.min(1, dt * 4);
        controls.target.y += dy;
        camera.position.y += dy;
        current.intro = Math.min(1, current.intro + dt * 1.8);
        current.bounce = Math.max(0, current.bounce - dt * 1.6);
        var s = backOut(current.intro) * (1 + Math.sin(current.bounce * Math.PI * 4) * 0.06 * current.bounce);
        current.root.scale.setScalar(Math.max(s, 0.0001));
        current.root.rotation.y = (1 - current.intro) * -1.2;
        current.root.position.y = Math.sin(t * 1.4) * 0.03;
      }
      if (outgoing) {
        outgoing.leaving = Math.max(0, outgoing.leaving - dt * 3.5);
        outgoing.root.scale.setScalar(Math.max(outgoing.leaving, 0.0001));
        outgoing.root.rotation.y += dt * 4;
        if (outgoing.leaving <= 0) { outgoing.root.visible = false; outgoing.root.rotation.y = 0; outgoing = null; }
      }
      controls.update(dt);
      renderer.render(scene, camera);
    }

    function loop() {
      if (!visible || document.hidden) { raf = 0; return; }
      if (raf) cancelAnimationFrame(raf);
      raf = requestAnimationFrame(loop);
      frame(Math.min(clock.getDelta(), 0.05), clock.elapsedTime);
    }

    select(pendingId || 'paracetamol');
    stage.classList.add('is-3d');
    loop();
  }
})();
