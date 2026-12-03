// 3D hero for Delvastrix Medsys: dotted globe + animated supply routes + floating capsules + medical cross.
// Bundled with esbuild into ../hero3d.js. Falls back to the static illustration when WebGL is unavailable.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Color, Vector3, MathUtils,
  SphereGeometry, MeshBasicMaterial, MeshStandardMaterial, Mesh, ShaderMaterial,
  BufferGeometry, Float32BufferAttribute, Points, PointsMaterial, Line, LineBasicMaterial,
  QuadraticBezierCurve3, CapsuleGeometry, BoxGeometry, AmbientLight, DirectionalLight, PointLight,
  AdditiveBlending, BackSide, Clock,
} from 'three';

(function init() {
  var stage = document.getElementById('hero-stage');
  var canvas = document.getElementById('hero-canvas');
  if (!stage || !canvas) return;

  function fallback() { stage.classList.add('no-3d'); }

  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  var renderer;
  try {
    renderer = new WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (e) { fallback(); return; }

  renderer.setClearColor(0x000000, 0);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

  var scene = new Scene();
  var camera = new PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0, 11);

  var TEAL = 0x13a89e, AMBER = 0xe0a526, NAVY = 0x0b2545, WHITE = 0xffffff;

  // ---------- lights ----------
  scene.add(new AmbientLight(0xbfe9e5, 0.9));
  var key = new DirectionalLight(0xffffff, 2.2); key.position.set(4, 5, 6); scene.add(key);
  var rim = new PointLight(TEAL, 40, 30); rim.position.set(-6, -2, 4); scene.add(rim);
  var warm = new PointLight(AMBER, 18, 30); warm.position.set(6, -4, 3); scene.add(warm);

  var world = new Group();   // everything that follows the mouse
  scene.add(world);

  // ---------- globe ----------
  var R = 2.1;
  var globe = new Group();
  world.add(globe);

  globe.add(new Mesh(
    new SphereGeometry(R * 0.985, 64, 64),
    new MeshStandardMaterial({ color: 0x0f3a66, roughness: 0.5, metalness: 0.25 })
  ));

  // Simplified continent outlines [lat, lon] used only to decide where land dots go.
  var LAND = [
    // Europe + northern Asia
    [[36,-9],[44,-9],[48,-5],[51,2],[54,8],[58,10],[60,5],[65,12],[71,25],[70,40],[68,60],[73,70],[77,105],[72,130],[66,170],[60,160],[52,157],[60,150],[55,135],[45,135],[40,127],[35,125],[30,122],[22,114],[22,100],[30,80],[36,70],[38,58],[40,50],[37,36],[36,28],[40,26],[40,20],[45,14],[44,8],[43,3]],
    // India
    [[30,70],[32,78],[28,88],[22,92],[20,87],[15,80],[8,77],[12,74],[20,72],[24,68]],
    // South-East Asia
    [[22,100],[22,108],[12,109],[9,105],[1,104],[7,100],[13,98],[18,95]],
    // Arabia
    [[32,36],[28,34],[13,43],[12,45],[17,55],[22,59],[26,56],[30,48]],
    // Africa
    [[36,-5],[37,10],[33,22],[31,32],[22,37],[12,43],[11,51],[2,46],[-5,40],[-15,41],[-26,33],[-34,26],[-35,19],[-29,16],[-17,12],[-5,12],[4,9],[5,-2],[5,-8],[10,-15],[15,-17],[21,-17],[28,-11],[35,-6]],
    // Madagascar
    [[-12,49],[-16,50],[-25,47],[-25,44],[-17,44]],
    // North America
    [[66,-168],[71,-156],[70,-130],[68,-110],[70,-95],[62,-92],[58,-94],[58,-78],[62,-70],[55,-58],[47,-53],[44,-66],[40,-74],[35,-76],[30,-81],[25,-80],[29,-85],[29,-90],[26,-97],[21,-97],[18,-94],[21,-87],[16,-88],[10,-84],[8,-77],[8,-80],[13,-91],[17,-101],[23,-106],[31,-114],[34,-120],[40,-124],[48,-124],[55,-133],[58,-140],[60,-150],[56,-160],[55,-163],[60,-166]],
    // South America
    [[12,-72],[11,-62],[5,-52],[0,-50],[-5,-35],[-13,-39],[-23,-42],[-29,-49],[-35,-57],[-41,-62],[-47,-66],[-54,-68],[-55,-72],[-48,-75],[-40,-73],[-30,-71],[-18,-70],[-6,-81],[2,-80],[8,-77]],
    // Australia
    [[-11,132],[-12,142],[-19,147],[-25,153],[-33,152],[-38,146],[-38,140],[-34,135],[-32,127],[-35,117],[-32,115],[-22,114],[-17,122],[-14,127]],
    // Greenland
    [[60,-45],[70,-22],[83,-30],[82,-60],[76,-72],[68,-54]],
    // British Isles
    [[50,-5],[51,1],[53,0],[56,-2],[58,-3],[58,-6],[55,-6],[53,-5]],
    // Japan (rough)
    [[31,131],[34,136],[38,141],[43,145],[44,142],[40,140],[35,133]],
    // Indonesia (rough)
    [[-6,95],[5,98],[-2,106],[-6,106]], [[-6,106],[-8,115],[-8,114],[-6,108]], [[-1,109],[2,118],[-3,116]]
  ];
  function inPoly(lat, lon, poly) {
    var inside = false;
    for (var i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      var yi = poly[i][0], xi = poly[i][1], yj = poly[j][0], xj = poly[j][1];
      if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }
  function isLand(lat, lon) {
    for (var k = 0; k < LAND.length; k++) if (inPoly(lat, lon, LAND[k])) return true;
    return false;
  }

  // dots on the sphere (fibonacci lattice): bright on land, very faint on ocean
  var N = 11000, landPos = [], seaPos = [];
  var golden = Math.PI * (3 - Math.sqrt(5));
  for (var i = 0; i < N; i++) {
    var y = 1 - (i / (N - 1)) * 2;
    var r = Math.sqrt(1 - y * y);
    var th = golden * i;
    var x3 = Math.cos(th) * r, z3 = Math.sin(th) * r;
    // convert to lat/lon matching latLon() below
    var lat = Math.asin(y) * 180 / Math.PI;
    var theta = Math.atan2(z3, -x3);              // inverse of latLon's mapping
    var lon = theta * 180 / Math.PI - 180;
    if (lon < -180) lon += 360;
    var tgt = isLand(lat, lon) ? landPos : (i % 3 === 0 ? seaPos : null);
    if (tgt) tgt.push(x3 * R, y * R, z3 * R);
  }
  function dots(arr, color, size, opacity) {
    var g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(arr, 3));
    globe.add(new Points(g, new PointsMaterial({ color: color, size: size, transparent: true, opacity: opacity, sizeAttenuation: true, depthWrite: false })));
  }
  dots(seaPos, 0x3b86ad, 0.02, 0.5);
  dots(landPos, 0x6ff0e2, 0.046, 1);

  // atmosphere glow (fresnel)
  var glow = new Mesh(
    new SphereGeometry(R * 1.18, 64, 64),
    new ShaderMaterial({
      uniforms: { c: { value: new Color(TEAL) } },
      vertexShader: 'varying vec3 vN; void main(){ vN = normalize(normalMatrix * normal); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
      fragmentShader: 'varying vec3 vN; uniform vec3 c; void main(){ float i = pow(0.72 - dot(vN, vec3(0.0,0.0,1.0)), 3.0); gl_FragColor = vec4(c, 1.0) * i; }',
      blending: AdditiveBlending, side: BackSide, transparent: true, depthWrite: false,
    })
  );
  world.add(glow);

  // ---------- supply routes (arcs between points on the globe) ----------
  function latLon(lat, lon, rad) {
    var phi = MathUtils.degToRad(90 - lat), theta = MathUtils.degToRad(lon + 180);
    return new Vector3(-rad * Math.sin(phi) * Math.cos(theta), rad * Math.cos(phi), rad * Math.sin(phi) * Math.sin(theta));
  }
  // decorative network nodes (no claims about specific operations)
  var nodes = [
    [20.6, 78.9], [6.5, 3.4], [-1.3, 36.8], [-26.2, 28.0], [30.0, 31.2],
    [9.0, 38.7], [5.6, -0.2], [-6.8, 39.3], [25.2, 55.3], [51.5, -0.1],
  ];
  var links = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 8], [4, 9], [2, 7], [1, 6], [8, 2]];

  var arcs = [];
  links.forEach(function (l) {
    var a = latLon(nodes[l[0]][0], nodes[l[0]][1], R);
    var b = latLon(nodes[l[1]][0], nodes[l[1]][1], R);
    var mid = a.clone().add(b).multiplyScalar(0.5);
    var lift = 1 + 0.35 + a.distanceTo(b) * 0.1;
    mid.normalize().multiplyScalar(R * lift);
    var curve = new QuadraticBezierCurve3(a, mid, b);
    var geo = new BufferGeometry().setFromPoints(curve.getPoints(64));
    globe.add(new Line(geo, new LineBasicMaterial({ color: AMBER, transparent: true, opacity: 0.55 })));
    var pulse = new Mesh(new SphereGeometry(0.045, 12, 12), new MeshBasicMaterial({ color: 0xffe08a }));
    globe.add(pulse);
    arcs.push({ curve: curve, pulse: pulse, t: Math.random(), speed: 0.12 + Math.random() * 0.12 });
  });
  nodes.forEach(function (n, idx) {
    var p = latLon(n[0], n[1], R * 1.003);
    var m = new Mesh(new SphereGeometry(idx === 0 ? 0.09 : 0.06, 16, 16), new MeshBasicMaterial({ color: idx === 0 ? AMBER : 0xffffff }));
    m.position.copy(p);
    globe.add(m);
  });
  globe.rotation.set(0.35, -1.4, 0.08);
  globe.scale.setScalar(1.12);

  // ---------- floating capsules (pills) ----------
  var floaters = [];
  function addCapsule(color, color2, x, y, z, s, spin) {
    var g = new Group();
    var half = new CapsuleGeometry(0.16, 0.2, 8, 16);
    var m1 = new Mesh(half, new MeshStandardMaterial({ color: color, roughness: 0.25, metalness: 0.1 }));
    var m2 = new Mesh(new CapsuleGeometry(0.162, 0.2, 8, 16), new MeshStandardMaterial({ color: color2, roughness: 0.25, metalness: 0.1 }));
    m1.position.y = 0.2; m2.position.y = -0.2;
    // clip each half by scale trick: use overlapping capsules, offset enough to read as two-tone
    g.add(m1); g.add(m2);
    g.position.set(x, y, z); g.scale.setScalar(s);
    g.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    world.add(g);
    floaters.push({ o: g, base: new Vector3(x, y, z), ph: Math.random() * 6.28, spin: spin });
  }
  addCapsule(TEAL, WHITE, -2.7, 2.0, 1.0, 1.1, 0.5);
  addCapsule(AMBER, WHITE, 2.7, 2.3, 0.6, 0.9, -0.4);
  addCapsule(WHITE, TEAL, 2.8, -2.2, 1.2, 1.1, 0.35);
  addCapsule(TEAL, AMBER, -2.7, -2.3, 0.8, 0.8, -0.55);
  addCapsule(WHITE, AMBER, 0.4, 3.0, 0.2, 0.7, 0.6);

  // medical cross
  var cross = new Group();
  var crossMat = new MeshStandardMaterial({ color: WHITE, roughness: 0.3, metalness: 0.05, emissive: 0x0a3d3a, emissiveIntensity: 0.25 });
  cross.add(new Mesh(new BoxGeometry(0.62, 0.2, 0.2), crossMat));
  cross.add(new Mesh(new BoxGeometry(0.2, 0.62, 0.2), crossMat));
  cross.position.set(-2.55, 0.3, 1.6);
  world.add(cross);
  floaters.push({ o: cross, base: cross.position.clone(), ph: 1.7, spin: 0.45 });

  // little molecule cluster
  var mol = new Group();
  var atomMat = new MeshStandardMaterial({ color: TEAL, roughness: 0.3, metalness: 0.2 });
  var atomMat2 = new MeshStandardMaterial({ color: AMBER, roughness: 0.3, metalness: 0.2 });
  var pts = [[0, 0, 0, 0.14, 1], [0.38, 0.22, 0, 0.09, 0], [-0.32, 0.26, 0.1, 0.09, 0], [0.05, -0.4, 0.12, 0.1, 0]];
  pts.forEach(function (p) {
    var a = new Mesh(new SphereGeometry(p[3], 24, 24), p[4] ? atomMat2 : atomMat);
    a.position.set(p[0], p[1], p[2]); mol.add(a);
    if (p[3] < 0.12) {
      var len = Math.sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
      var bond = new Mesh(new BoxGeometry(0.025, len, 0.025), new MeshBasicMaterial({ color: 0xcfeeea }));
      bond.position.set(p[0] / 2, p[1] / 2, p[2] / 2);
      bond.lookAt(new Vector3(p[0], p[1], p[2]).multiplyScalar(2));
      bond.rotateX(Math.PI / 2);
      mol.add(bond);
    }
  });
  mol.position.set(2.45, 0.3, 1.8);
  mol.scale.setScalar(1.4);
  world.add(mol);
  floaters.push({ o: mol, base: mol.position.clone(), ph: 3.1, spin: -0.5 });

  // ---------- interaction ----------
  var target = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
  stage.addEventListener('pointermove', function (e) {
    var r = stage.getBoundingClientRect();
    target.x = ((e.clientX - r.left) / r.width - 0.5) * 2;
    target.y = ((e.clientY - r.top) / r.height - 0.5) * 2;
  });
  stage.addEventListener('pointerleave', function () { target.x = 0; target.y = 0; });

  // ---------- sizing ----------
  function resize() {
    var w = stage.clientWidth, h = stage.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.position.z = w / h < 0.9 ? 13.5 : 11;
    camera.updateProjectionMatrix();
  }
  resize();
  if (window.ResizeObserver) new ResizeObserver(resize).observe(stage); else window.addEventListener('resize', resize);

  // ---------- loop (pauses when off-screen / tab hidden) ----------
  var clock = new Clock(), visible = true, raf = 0;
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) loop(); }, { threshold: 0.01 }).observe(stage);
  }

  function frame(dt, t) {
    cur.x += (target.x - cur.x) * 0.05;
    cur.y += (target.y - cur.y) * 0.05;
    world.rotation.y = cur.x * 0.35;
    world.rotation.x = cur.y * 0.22;
    if (!reduceMotion) {
      globe.rotation.y += dt * 0.12;
      arcs.forEach(function (a) {
        a.t = (a.t + dt * a.speed) % 1;
        a.pulse.position.copy(a.curve.getPoint(a.t));
      });
      floaters.forEach(function (f) {
        f.o.position.y = f.base.y + Math.sin(t * 0.9 + f.ph) * 0.14;
        f.o.rotation.y += dt * f.spin;
        f.o.rotation.x += dt * f.spin * 0.4;
      });
    }
    renderer.render(scene, camera);
  }

  function loop() {
    if (!visible || document.hidden) { raf = 0; return; }
    if (raf) cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
    frame(Math.min(clock.getDelta(), 0.05), clock.elapsedTime);
  }
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { clock.getDelta(); loop(); } });

  canvas.addEventListener('webglcontextlost', function (e) { e.preventDefault(); fallback(); });

  stage.classList.add('is-3d');
  frame(0.016, 0);   // first paint
  loop();
})();
