// A live picture of an event-driven system.
// Hubs are services, RabbitMQ is the broker in the middle, packets are messages.
// When a message reaches a service, a line is printed in the hero's event log.

import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const canvas = document.getElementById('scene');
const labelsEl = document.getElementById('labels');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const small = innerWidth < 760;

function webglAvailable() {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
}

if (!webglAvailable()) {
  document.body.classList.add('no-webgl');
} else {
  try {
    init();
    window.__sceneReady = true;
  } catch (err) {
    console.error(err);
    document.body.classList.add('no-webgl');
  }
}

function init() {
  const C = {
    accent: new THREE.Color('#3df5a7'),
    cyan: new THREE.Color('#5ac8fa'),
    white: new THREE.Color('#e6edf5'),
    edge: new THREE.Color('#1f6b52'),
    edgeDim: new THREE.Color('#1a2633'),
    node: new THREE.Color('#7f93a8'),
    dust: new THREE.Color('#3b4757'),
  };
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = arr => arr[(Math.random() * arr.length) | 0];

  /* ---------- Renderer, camera, post ---------- */
  const DPR = Math.min(devicePixelRatio, small ? 1.5 : 2);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(DPR);
  renderer.setSize(innerWidth, innerHeight, false);
  renderer.setClearColor(0x06070a, 1);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06070a); // color-managed; setClearColor came out grey through the composer
  const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 200);
  const baseZ = small ? 24 : 17;
  camera.position.set(0, 0, baseZ);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const q = new URLSearchParams(location.search);
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(innerWidth, innerHeight),
    Number(q.get('bs') ?? 0.75),
    Number(q.get('br') ?? 0.4),
    Number(q.get('bt') ?? 0.22)
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  const world = new THREE.Group();
  scene.add(world);

  /* ---------- Point sprite material ---------- */
  const pointMaterials = [];
  const projScale = () => (innerHeight * DPR) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
  function pointsMaterial() {
    const m = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: projScale() } },
      vertexShader: /* glsl */ `
        attribute float aSize;
        attribute vec3 aColor;
        uniform float uScale;
        varying vec3 vColor;
        varying float vFade;
        void main() {
          vColor = aColor;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uScale / -mv.z;
          vFade = smoothstep(46.0, 12.0, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor;
        varying float vFade;
        void main() {
          float d = length(gl_PointCoord - 0.5);
          if (d > 0.5) discard;
          float glow = pow(smoothstep(0.5, 0.0, d), 2.4);
          float core = smoothstep(0.14, 0.0, d);
          gl_FragColor = vec4(vColor * (glow + core) * vFade, 1.0);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    pointMaterials.push(m);
    return m;
  }

  /* ---------- Graph: hubs (services) + peripheral nodes ---------- */
  const HUBS = [
    { name: 'rabbitmq', p: [0, 0, 0], main: true },
    { name: 'gateway', p: [-4.4, 1.5, 1.0] },
    { name: 'pos', p: [-3.4, -2.8, -1.6] },
    { name: 'risk', p: [3.8, 2.3, -0.8] },
    { name: 'eligibility', p: [4.2, -1.7, 1.4] },
    { name: 'ledger', p: [0.6, -4.3, -0.4] },
    { name: 'notify', p: [-0.6, 4.3, 1.2] },
  ];
  const EVENTS = {
    gateway: ['payment.requested', 'request.received'],
    pos: ['payment.authorized', 'terminal.linked'],
    risk: ['risk.checked', 'limit.verified'],
    eligibility: ['eligibility.evaluated'],
    ledger: ['ledger.posted', 'settlement.queued'],
    notify: ['merchant.notified', 'receipt.sent'],
  };

  const nodes = HUBS.map(h => ({ name: h.name, pos: new THREE.Vector3(...h.p), hub: true, main: !!h.main }));
  const MAIN = 0;
  const hubIdx = nodes.map((n, i) => i).filter(i => i !== MAIN);

  const PERIPHERAL = small ? 70 : 150;
  for (let i = 0; i < PERIPHERAL; i++) {
    const dir = new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).normalize();
    const r = rand(5.6, 11.5);
    nodes.push({ name: null, pos: dir.multiplyScalar(r).multiply(new THREE.Vector3(1.25, 0.75, 0.9)), hub: false });
  }

  const edges = [];
  const adj = nodes.map(() => []);
  const edgeKey = new Set();
  function bentCurve(a, b, bend) {
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const d = b.clone().sub(a);
    const n = new THREE.Vector3().crossVectors(d, new THREE.Vector3(0.2, 1, 0.4)).normalize();
    mid.add(n.multiplyScalar(d.length() * bend));
    return new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
  }
  function addEdge(a, b, kind) {
    const key = a < b ? `${a}-${b}` : `${b}-${a}`;
    if (a === b || edgeKey.has(key)) return -1;
    edgeKey.add(key);
    const curve = bentCurve(nodes[a].pos, nodes[b].pos, kind === 'spoke' ? rand(0.08, 0.18) : rand(-0.12, 0.12));
    const i = edges.push({ a, b, kind, curve, len: curve.getLength() }) - 1;
    adj[a].push(i);
    adj[b].push(i);
    return i;
  }

  const spokeOf = {};
  hubIdx.forEach(h => { spokeOf[h] = addEdge(h, MAIN, 'spoke'); });
  addEdge(1, 2, 'link'); // gateway - pos
  addEdge(3, 4, 'link'); // risk - eligibility

  for (let i = HUBS.length; i < nodes.length; i++) {
    const p = nodes[i].pos;
    const byDist = nodes
      .map((n, j) => ({ j, d: n.pos.distanceToSquared(p), hub: n.hub && !n.main }))
      .filter(x => x.j !== i && x.j !== MAIN)
      .sort((x, y) => x.d - y.d);
    const nearestHub = byDist.find(x => x.hub);
    addEdge(i, nearestHub.j, 'leaf');
    const nearestNode = byDist.find(x => !x.hub);
    if (nearestNode && Math.random() < 0.75) addEdge(i, nearestNode.j, 'mesh');
    if (Math.random() < 0.25) {
      const second = byDist.filter(x => !x.hub)[1];
      if (second) addEdge(i, second.j, 'mesh');
    }
  }
  const walkEdges = node => adj[node].filter(e => edges[e].kind !== 'spoke');

  /* ---------- Edge lines ---------- */
  {
    const SEG = 28;
    const pos = [];
    const col = [];
    for (const e of edges) {
      const pts = e.curve.getPoints(SEG);
      const c = e.kind === 'spoke' ? C.edge : e.kind === 'link' ? C.edge : C.edgeDim;
      for (let i = 0; i < SEG; i++) {
        pos.push(pts[i].x, pts[i].y, pts[i].z, pts[i + 1].x, pts[i + 1].y, pts[i + 1].z);
        col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const m = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false });
    world.add(new THREE.LineSegments(g, m));
  }

  /* ---------- Nodes ---------- */
  const nodeSizes = new Float32Array(nodes.length);
  const baseNodeSizes = new Float32Array(nodes.length);
  const pulse = new Float32Array(nodes.length);
  {
    const pos = new Float32Array(nodes.length * 3);
    const col = new Float32Array(nodes.length * 3);
    nodes.forEach((n, i) => {
      n.pos.toArray(pos, i * 3);
      const c = n.main ? C.accent : n.hub ? C.white : C.node;
      c.toArray(col, i * 3);
      baseNodeSizes[i] = n.main ? 1.5 : n.hub ? 0.95 : rand(0.16, 0.32);
      nodeSizes[i] = baseNodeSizes[i];
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(nodeSizes, 1));
    var nodePoints = new THREE.Points(g, pointsMaterial());
    world.add(nodePoints);
  }

  // Rings around the broker
  const rings = [];
  for (let i = 0; i < 2; i++) {
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.25 + i * 0.45, 0.012, 8, 128),
      new THREE.MeshBasicMaterial({ color: i ? C.cyan : C.accent, transparent: true, opacity: i ? 0.35 : 0.7, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    ring.rotation.set(Math.PI / 2.4 + i * 0.6, i * 0.8, 0);
    world.add(ring);
    rings.push(ring);
  }

  /* ---------- Dust ---------- */
  {
    const N = small ? 300 : 700;
    const pos = new Float32Array(N * 3);
    const col = new Float32Array(N * 3);
    const size = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = rand(-34, 34);
      pos[i * 3 + 1] = rand(-22, 22);
      pos[i * 3 + 2] = rand(-30, 8);
      C.dust.toArray(col, i * 3);
      size[i] = rand(0.04, 0.12);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    var dust = new THREE.Points(g, pointsMaterial());
    scene.add(dust);
  }

  /* ---------- Packets (messages) ---------- */
  const P = small ? 70 : 160;
  const pPos = new Float32Array(P * 3);
  const pCol = new Float32Array(P * 3);
  const pSize = new Float32Array(P);
  const packets = [];
  const tmp = new THREE.Vector3();

  function travel(p, edge, from) {
    const e = edges[edge];
    p.edge = edge;
    p.dir = e.a === from ? 1 : -1;
    p.t = 0;
    const unitsPerSec = p.flow ? rand(4.5, 6.5) : rand(1.2, 2.4);
    p.speed = unitsPerSec / e.len;
  }
  function setColor(p, c) { c.toArray(pCol, p.i * 3); }

  function startFlow(p, hub) {
    p.flow = true;
    p.src = hub;
    p.event = pick(EVENTS[nodes[hub].name]);
    p.wait = rand(0.05, 0.5);
    setColor(p, C.accent);
    travel(p, spokeOf[hub], hub);
  }
  function startWalk(p, node) {
    p.flow = false;
    const options = walkEdges(node);
    setColor(p, C.cyan);
    travel(p, pick(options), node);
  }

  for (let i = 0; i < P; i++) {
    const p = { i, wait: 0 };
    packets.push(p);
    if (i < P * 0.45) {
      startFlow(p, pick(hubIdx));
      p.t = Math.random();
    } else {
      const start = HUBS.length + ((Math.random() * PERIPHERAL) | 0);
      startWalk(p, start);
      p.t = Math.random();
    }
  }

  function arrive(p, node) {
    const n = nodes[node];
    if (p.flow) {
      pulse[node] = 1;
      const ms = 1 + ((Math.random() * 9) | 0);
      if (n.main) {
        window.busLog?.({ event: p.event, from: nodes[p.src].name, to: 'rabbitmq', ms });
        const target = pick(hubIdx.filter(h => h !== p.src));
        setColor(p, C.white);
        p.wait = rand(0, 0.12);
        travel(p, spokeOf[target], MAIN);
      } else {
        window.busLog?.({ event: p.event, from: 'rabbitmq', to: n.name, ms });
        startFlow(p, node);
      }
    } else {
      startWalk(p, node);
    }
  }

  const pg = new THREE.BufferGeometry();
  pg.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  pg.setAttribute('aColor', new THREE.BufferAttribute(pCol, 3));
  pg.setAttribute('aSize', new THREE.BufferAttribute(pSize, 1));
  world.add(new THREE.Points(pg, pointsMaterial()));

  // Click anywhere in the hero to push a burst of payments through the system.
  const hero = document.querySelector('.hero');
  hero.addEventListener('pointerdown', e => {
    if (e.target.closest('a, button, .bus')) return;
    const walkers = packets.filter(p => !p.flow);
    for (let k = 0; k < 14 && walkers.length; k++) {
      const p = walkers.splice((Math.random() * walkers.length) | 0, 1)[0];
      startFlow(p, 2); // pos
      p.event = 'payment.authorized';
      p.wait = k * 0.06;
    }
    pulse[2] = 1.5;
    hero.classList.add('burst');
    setTimeout(() => hero.classList.remove('burst'), 500);
  });

  /* ---------- Labels ---------- */
  const labels = hubIdx.concat(MAIN).map(i => {
    const el = document.createElement('div');
    el.className = 'node-label' + (nodes[i].main ? ' hub-main' : '');
    el.textContent = nodes[i].name;
    labelsEl.appendChild(el);
    return { i, el };
  });

  /* ---------- Input ---------- */
  const mouse = { x: 0, y: 0, tx: 0, ty: 0 };
  addEventListener('pointermove', e => {
    mouse.tx = (e.clientX / innerWidth) * 2 - 1;
    mouse.ty = (e.clientY / innerHeight) * 2 - 1;
  }, { passive: true });

  addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight, false);
    composer.setSize(innerWidth, innerHeight);
    const s = projScale();
    pointMaterials.forEach(m => { m.uniforms.uScale.value = s; });
  });

  /* ---------- Loop ---------- */
  const clock = new THREE.Clock();
  let autoRot = 0;
  let heroX = small ? 0 : 3.4;
  const speedScale = reduceMotion ? 0.25 : 1;

  renderer.setAnimationLoop(() => {
    const dt = Math.min(clock.getDelta(), 0.05) * speedScale;
    const time = clock.elapsedTime;

    // scroll: in the hero the system sits to the right; later it drifts back and dims
    const s = scrollY / innerHeight;
    const heroK = THREE.MathUtils.clamp(1 - s * 1.1, 0, 1);
    canvas.style.opacity = (0.28 + 0.72 * heroK).toFixed(3);
    const targetX = (small ? 0 : 3.4) * heroK;
    heroX += (targetX - heroX) * 0.08;
    world.position.x = heroX;
    world.position.y = small ? 2.2 * heroK : 0;
    camera.position.z += (baseZ + Math.min(s, 3) * 2.5 - camera.position.z) * 0.08;

    // rotation: slow drift + mouse + scroll
    mouse.x += (mouse.tx - mouse.x) * 0.05;
    mouse.y += (mouse.ty - mouse.y) * 0.05;
    autoRot += dt * 0.06;
    world.rotation.y = autoRot + mouse.x * 0.45 + s * 0.8;
    world.rotation.x = 0.12 + mouse.y * 0.25;
    dust.rotation.y = autoRot * 0.3;

    rings[0].rotation.z += dt * 0.6;
    rings[1].rotation.z -= dt * 0.35;
    const ringPulse = 1 + pulse[MAIN] * 0.18;
    rings.forEach(r => r.scale.setScalar(ringPulse));

    // packets
    for (const p of packets) {
      if (p.wait > 0) {
        p.wait -= dt;
        pSize[p.i] = 0;
        continue;
      }
      p.t += p.speed * dt;
      const e = edges[p.edge];
      if (p.t >= 1) {
        arrive(p, p.dir > 0 ? e.b : e.a);
        if (p.wait > 0) { pSize[p.i] = 0; continue; }
      }
      const ed = edges[p.edge];
      ed.curve.getPoint(p.dir > 0 ? p.t : 1 - p.t, tmp);
      tmp.toArray(pPos, p.i * 3);
      pSize[p.i] = p.flow ? 0.36 : 0.2;
    }
    pg.attributes.position.needsUpdate = true;
    pg.attributes.aColor.needsUpdate = true;
    pg.attributes.aSize.needsUpdate = true;

    // node pulses
    for (let i = 0; i < HUBS.length; i++) {
      pulse[i] *= Math.exp(-dt * 4);
      nodeSizes[i] = baseNodeSizes[i] * (1 + pulse[i] * 0.7) * (1 + Math.sin(time * 2 + i) * 0.04);
    }
    nodePoints.geometry.attributes.aSize.needsUpdate = true;

    composer.render();

    // labels follow their hubs
    world.updateMatrixWorld();
    const labelAlpha = heroK;
    for (const l of labels) {
      tmp.copy(nodes[l.i].pos).applyMatrix4(world.matrixWorld);
      const depth = THREE.MathUtils.clamp(0.6 + tmp.z * 0.1, 0.3, 1); // nearer = brighter
      tmp.project(camera);
      if (labelAlpha < 0.02 || tmp.z > 1) { l.el.style.opacity = '0'; continue; }
      const x = (tmp.x * 0.5 + 0.5) * innerWidth;
      const y = (-tmp.y * 0.5 + 0.5) * innerHeight;
      l.el.style.transform = `translate(${(x + 14).toFixed(1)}px, ${(y - 10).toFixed(1)}px)`;
      l.el.style.opacity = (labelAlpha * depth * (0.75 + pulse[l.i] * 0.5)).toFixed(3);
    }
  });
}
