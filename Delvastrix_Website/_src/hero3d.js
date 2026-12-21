// 3D hero for Delvastrix Medsys: photo-real Earth (day/night, clouds, ocean glint, atmosphere)
// with animated gold supply routes and floating capsules.
// Also pulls in the interactive 3D Product Studio. Bundled with esbuild into ../hero3d.js.
import {
  WebGLRenderer, Scene, PerspectiveCamera, Group, Color, Vector3, MathUtils,
  SphereGeometry, MeshBasicMaterial, MeshStandardMaterial, Mesh, ShaderMaterial,
  BufferGeometry, Float32BufferAttribute, Points, PointsMaterial, Line, LineBasicMaterial,
  QuadraticBezierCurve3, CapsuleGeometry, AmbientLight, DirectionalLight,
  AdditiveBlending, BackSide, Clock, TextureLoader, SRGBColorSpace, ACESFilmicToneMapping,
} from 'three';
import './studio3d.js';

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
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  var scene = new Scene();
  var camera = new PerspectiveCamera(36, 1, 0.1, 200);
  camera.position.set(0, 0, 11);

  var TEAL = 0x13a89e, AMBER = 0xe0a526, WHITE = 0xffffff;
  var SUN = new Vector3(1.0, 0.35, 0.75).normalize();   // fixed sun: day side faces the visitor, terminator on the left

  scene.add(new AmbientLight(0xbfd8ff, 0.35));
  var sunLight = new DirectionalLight(0xfff4e0, 2.6);
  sunLight.position.copy(SUN).multiplyScalar(20);
  scene.add(sunLight);

  var world = new Group();          // follows the mouse
  scene.add(world);

  // ---------- stars ----------
  (function stars() {
    var pos = [];
    for (var i = 0; i < 900; i++) {
      var v = new Vector3(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar(40 + Math.random() * 30);
      if (v.z > 10) v.z = -v.z;     // keep stars behind the globe
      pos.push(v.x, v.y, v.z);
    }
    var g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    scene.add(new Points(g, new PointsMaterial({ color: 0xcfe6ff, size: 0.12, transparent: true, opacity: 0.7, sizeAttenuation: true, depthWrite: false })));
  })();

  // ---------- Earth ----------
  var R = 2.35;
  var earth = new Group();
  world.add(earth);

  var loader = new TextureLoader();
  var maxAniso = renderer.capabilities.getMaxAnisotropy ? Math.min(8, renderer.capabilities.getMaxAnisotropy()) : 4;
  var pending = 4;
  function ready() { stage.classList.add('earth-ready'); }
  setTimeout(ready, 5000);
  function tex(url, srgb) {
    var t = loader.load(url, function () { if (--pending === 0) ready(); }, undefined, function () { if (--pending === 0) ready(); });
    if (srgb) t.colorSpace = SRGBColorSpace;
    t.anisotropy = maxAniso;
    return t;
  }
  var dayMap = tex('assets/earth/day.jpg', true);
  var nightMap = tex('assets/earth/night.jpg', true);
  var specMap = tex('assets/earth/specular.jpg', false);
  var cloudMap = tex('assets/earth/clouds.jpg', false);

  var earthMat = new ShaderMaterial({
    uniforms: {
      dayMap: { value: dayMap },
      nightMap: { value: nightMap },
      specMap: { value: specMap },
      sunDir: { value: SUN },
    },
    vertexShader: [
      'varying vec2 vUv;',
      'varying vec3 vNormalW;',
      'varying vec3 vPosW;',
      'void main(){',
      '  vUv = uv;',
      '  vNormalW = normalize(mat3(modelMatrix) * normal);',
      '  vec4 wp = modelMatrix * vec4(position, 1.0);',
      '  vPosW = wp.xyz;',
      '  gl_Position = projectionMatrix * viewMatrix * wp;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform sampler2D dayMap;',
      'uniform sampler2D nightMap;',
      'uniform sampler2D specMap;',
      'uniform vec3 sunDir;',
      'varying vec2 vUv;',
      'varying vec3 vNormalW;',
      'varying vec3 vPosW;',
      'void main(){',
      '  vec3 n = normalize(vNormalW);',
      '  vec3 v = normalize(cameraPosition - vPosW);',
      '  float d = dot(n, sunDir);',
      '  float dayMix = smoothstep(-0.18, 0.22, d);',
      '  vec3 day = texture2D(dayMap, vUv).rgb;',
      '  vec3 night = texture2D(nightMap, vUv).rgb * vec3(1.0, 0.78, 0.48) * 2.2;',
      '  float ocean = texture2D(specMap, vUv).r;',
      '  vec3 h = normalize(sunDir + v);',
      '  float glint = pow(max(dot(n, h), 0.0), 80.0) * ocean * 0.9;',
      '  vec3 lit = day * (0.18 + 1.05 * max(d, 0.0)) + vec3(1.0, 0.95, 0.85) * glint;',
      '  vec3 col = mix(night, lit, dayMix);',
      '  float fres = pow(1.0 - max(dot(n, v), 0.0), 3.5);',
      '  col += vec3(0.32, 0.62, 1.0) * fres * (0.1 + 0.9 * dayMix) * 0.6;',
      '  gl_FragColor = vec4(col, 1.0);',
      '  #include <tonemapping_fragment>',
      '  #include <colorspace_fragment>',
      '}',
    ].join('\n'),
  });
  var earthMesh = new Mesh(new SphereGeometry(R, 96, 96), earthMat);
  earth.add(earthMesh);

  var clouds = new Mesh(
    new SphereGeometry(R * 1.012, 96, 96),
    new MeshStandardMaterial({ color: WHITE, alphaMap: cloudMap, transparent: true, depthWrite: false, roughness: 1, metalness: 0, opacity: 0.95 })
  );
  earth.add(clouds);

  // atmosphere halo (back-face fresnel)
  var halo = new Mesh(
    new SphereGeometry(R * 1.16, 64, 64),
    new ShaderMaterial({
      uniforms: { sunDir: { value: SUN } },
      vertexShader: 'varying vec3 vN; varying vec3 vNW; varying vec3 vP; void main(){ vN = normalize(normalMatrix * normal); vNW = normalize(mat3(modelMatrix) * normal); vec4 mv = modelViewMatrix * vec4(position,1.0); vP = mv.xyz; gl_Position = projectionMatrix * mv; }',
      // back faces: 0 at the outer silhouette, rising toward the planet's limb, so the glow fades out softly
      fragmentShader: 'uniform vec3 sunDir; varying vec3 vN; varying vec3 vNW; varying vec3 vP; void main(){ float d = dot(-vN, normalize(-vP)); float i = pow(clamp(d * 1.85, 0.0, 1.0), 2.6); float lit = 0.3 + 0.7 * smoothstep(-0.35, 0.5, dot(vNW, sunDir)); gl_FragColor = vec4(vec3(0.35,0.65,1.0) * lit * 1.25, i * 0.9); }',
      blending: AdditiveBlending, side: BackSide, transparent: true, depthWrite: false,
    })
  );
  world.add(halo);

  // ---------- supply routes ----------
  function latLon(lat, lon, rad) {
    var phi = MathUtils.degToRad(90 - lat), theta = MathUtils.degToRad(lon + 180);
    return new Vector3(-rad * Math.sin(phi) * Math.cos(theta), rad * Math.cos(phi), rad * Math.sin(phi) * Math.sin(theta));
  }
  // decorative network nodes (illustrative, no claims about specific operations)
  var nodes = [
    [20.6, 78.9], [6.5, 3.4], [-1.3, 36.8], [-26.2, 28.0], [30.0, 31.2],
    [9.0, 38.7], [5.6, -0.2], [-6.8, 39.3], [25.2, 55.3], [51.5, -0.1], [1.35, 103.8],
  ];
  var links = [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [0, 8], [4, 9], [2, 7], [1, 6], [8, 2], [0, 10]];

  var arcs = [];
  links.forEach(function (l) {
    var a = latLon(nodes[l[0]][0], nodes[l[0]][1], R * 1.005);
    var b = latLon(nodes[l[1]][0], nodes[l[1]][1], R * 1.005);
    var mid = a.clone().add(b).multiplyScalar(0.5);
    mid.normalize().multiplyScalar(R * (1.18 + a.distanceTo(b) * 0.07));
    var curve = new QuadraticBezierCurve3(a, mid, b);
    var geo = new BufferGeometry().setFromPoints(curve.getPoints(72));
    earth.add(new Line(geo, new LineBasicMaterial({ color: 0xffc94d, transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false })));
    var pulse = new Mesh(new SphereGeometry(0.04, 12, 12), new MeshBasicMaterial({ color: 0xfff1b8 }));
    earth.add(pulse);
    arcs.push({ curve: curve, pulse: pulse, t: Math.random(), speed: 0.12 + Math.random() * 0.12 });
  });
  nodes.forEach(function (n, idx) {
    var m = new Mesh(
      new SphereGeometry(idx === 0 ? 0.075 : 0.045, 16, 16),
      new MeshBasicMaterial({ color: idx === 0 ? 0xffc94d : 0x9ffcf2 })
    );
    m.position.copy(latLon(n[0], n[1], R * 1.01));
    earth.add(m);
  });

  // start with Africa / Middle East / India facing the visitor (longitude ~45E)
  var START_LON = 45;
  earth.rotation.set(0.32, MathUtils.degToRad(-(START_LON + 90)), 0.06);

  // ---------- floating capsules ----------
  var floaters = [];
  function addCapsule(c1, c2, x, y, z, s, spin) {
    var g = new Group();
    var m1 = new Mesh(new CapsuleGeometry(0.16, 0.2, 8, 20), new MeshStandardMaterial({ color: c1, roughness: 0.22, metalness: 0.05 }));
    var m2 = new Mesh(new CapsuleGeometry(0.162, 0.2, 8, 20), new MeshStandardMaterial({ color: c2, roughness: 0.22, metalness: 0.05 }));
    m1.position.y = 0.2; m2.position.y = -0.2;
    g.add(m1); g.add(m2);
    g.position.set(x, y, z); g.scale.setScalar(s);
    g.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    world.add(g);
    floaters.push({ o: g, base: new Vector3(x, y, z), ph: Math.random() * 6.28, spin: spin });
  }
  addCapsule(TEAL, WHITE, -2.9, 2.1, 1.2, 0.95, 0.5);
  addCapsule(AMBER, WHITE, 2.9, 2.2, 0.8, 0.8, -0.4);
  addCapsule(WHITE, TEAL, 2.9, -2.2, 1.2, 0.95, 0.35);

  // ---------- interaction ----------
  var target = { x: 0, y: 0 }, cur = { x: 0, y: 0 };
  stage.addEventListener('pointermove', function (e) {
    var r = stage.getBoundingClientRect();
    target.x = ((e.clientX - r.left) / r.width - 0.5) * 2;
    target.y = ((e.clientY - r.top) / r.height - 0.5) * 2;
  });
  stage.addEventListener('pointerleave', function () { target.x = 0; target.y = 0; });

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

  var clock = new Clock(), visible = true, raf = 0;
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (en) { visible = en[0].isIntersecting; if (visible) loop(); }, { threshold: 0.01 }).observe(stage);
  }

  function frame(dt, t) {
    cur.x += (target.x - cur.x) * 0.05;
    cur.y += (target.y - cur.y) * 0.05;
    world.rotation.y = cur.x * 0.3;
    world.rotation.x = cur.y * 0.18;
    if (!reduceMotion) {
      earth.rotation.y += dt * 0.045;
      clouds.rotation.y += dt * 0.012;          // clouds drift a little faster than the ground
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
  frame(0.016, 0);
  loop();
})();
