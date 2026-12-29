import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import serif2027 from './assets/luxury_serif_2027.json';

const MAX_SPARKS = 850;
const TRAIL_LEN = 10;
const MAX_ROCKETS = 24;
const WATER_BURST_SLOTS = 8;

const GALA_PALETTES = [
  { head: 0xfff8e6, mid: 0xffd57a, tail: 0xc97b2c }, // 香槟流金
  { head: 0xfff0e0, mid: 0xff4b5c, tail: 0x991829 }, // 绯红宝石
  { head: 0xfff4dd, mid: 0xffb85c, tail: 0xb85525 }, // 琥珀暖金
  { head: 0xfff2ee, mid: 0xf47a8e, tail: 0x8f2940 }, // 玫瑰金绯
];

/**
 * 解析 Prata Didone 高对比细衬线 SVG d 字符串（仅含 M/L/Q 指令）
 * 直接翻转 y -> -y 以适配 Three.js 右手坐标系（保持正面法线朝外）
 */
function parseDidoneToShapes(d, scale = 1) {
  const tokens = d.match(/[MLQ]|-?\d*\.?\d+/g) || [];
  const subpaths = [];
  let current = null;
  let i = 0;

  while (i < tokens.length) {
    const t = tokens[i];
    if (t === 'M') {
      if (current) subpaths.push(current);
      const x = parseFloat(tokens[i + 1]) * scale;
      const y = -parseFloat(tokens[i + 2]) * scale;
      current = new THREE.Shape();
      current.moveTo(x, y);
      i += 3;
    } else if (t === 'L' && current) {
      const x = parseFloat(tokens[i + 1]) * scale;
      const y = -parseFloat(tokens[i + 2]) * scale;
      current.lineTo(x, y);
      i += 3;
    } else if (t === 'Q' && current) {
      const cx = parseFloat(tokens[i + 1]) * scale;
      const cy = -parseFloat(tokens[i + 2]) * scale;
      const x = parseFloat(tokens[i + 3]) * scale;
      const y = -parseFloat(tokens[i + 4]) * scale;
      current.quadraticCurveTo(cx, cy, x, y);
      i += 5;
    } else {
      i += 1;
    }
  }
  if (current) {
    current.closePath();
    subpaths.push(current);
  }
  subpaths.forEach((sp) => sp.closePath());

  if (subpaths.length <= 1) return subpaths;

  // 第一条最大面积为外轮廓，其余为内孔（如「0」的中心镂空）
  const areaOf = (sp) => {
    const pts = sp.getPoints(24);
    let a = 0;
    for (let k = 0; k < pts.length; k++) {
      const p1 = pts[k];
      const p2 = pts[(k + 1) % pts.length];
      a += p1.x * p2.y - p2.x * p1.y;
    }
    return Math.abs(a * 0.5);
  };
  subpaths.sort((a, b) => areaOf(b) - areaOf(a));
  const outer = subpaths[0];
  for (let k = 1; k < subpaths.length; k++) {
    const hole = new THREE.Path();
    hole.curves = subpaths[k].curves;
    hole.currentPoint.copy(subpaths[k].currentPoint);
    outer.holes.push(hole);
  }
  return [outer];
}

function createSoftGlowTexture(innerRgba, midRgba, outerRgba) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
  grad.addColorStop(0.0, innerRgba);
  grad.addColorStop(0.32, midRgba);
  grad.addColorStop(0.7, outerRgba);
  grad.addColorStop(1.0, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createStarFlareTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const cx = 128;
  const cy = 128;

  const core = ctx.createRadialGradient(cx, cy, 0, cx, cy, 52);
  core.addColorStop(0.0, 'rgba(255, 253, 244, 1.0)');
  core.addColorStop(0.14, 'rgba(255, 232, 174, 0.88)');
  core.addColorStop(0.45, 'rgba(255, 192, 102, 0.16)');
  core.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, 256, 256);

  const drawRay = (horizontal, len, halfW) => {
    const grad = horizontal
      ? ctx.createLinearGradient(cx - len, cy, cx + len, cy)
      : ctx.createLinearGradient(cx, cy - len, cx, cy + len);
    grad.addColorStop(0.0, 'rgba(255, 224, 152, 0)');
    grad.addColorStop(0.34, 'rgba(255, 236, 184, 0.45)');
    grad.addColorStop(0.5, 'rgba(255, 254, 246, 1.0)');
    grad.addColorStop(0.66, 'rgba(255, 236, 184, 0.45)');
    grad.addColorStop(1.0, 'rgba(255, 224, 152, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    if (horizontal) {
      ctx.moveTo(cx - len, cy);
      ctx.quadraticCurveTo(cx, cy - halfW, cx + len, cy);
      ctx.quadraticCurveTo(cx, cy + halfW, cx - len, cy);
    } else {
      ctx.moveTo(cx, cy - len);
      ctx.quadraticCurveTo(cx + halfW, cy, cx, cy + len);
      ctx.quadraticCurveTo(cx - halfW, cy, cx, cy - len);
    }
    ctx.closePath();
    ctx.fill();
  };

  drawRay(true, 124, 4.6);
  drawRay(false, 124, 4.6);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 程序化高定暗夜丝绸压纹纸贴图 + 烫金双线框凹凸贴图
 */
function createSilkEnvelopeTextures() {
  const size = 512;
  const colCanvas = document.createElement('canvas');
  colCanvas.width = size;
  colCanvas.height = size;
  const c = colCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const b = bumpCanvas.getContext('2d');

  // 曜石午夜蓝底色
  const bg = c.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#0f1830');
  bg.addColorStop(0.5, '#0b1224');
  bg.addColorStop(1, '#121d38');
  c.fillStyle = bg;
  c.fillRect(0, 0, size, size);

  b.fillStyle = '#808080';
  b.fillRect(0, 0, size, size);

  // 细腻丝绸织纹（水平 + 垂直交织）
  for (let y = 0; y < size; y += 2) {
    const shade = (Math.sin(y * 0.45) * 0.5 + 0.5) * 0.04;
    c.fillStyle = `rgba(255, 240, 210, ${shade.toFixed(3)})`;
    c.fillRect(0, y, size, 1);
    const bv = Math.round(118 + Math.sin(y * 0.9) * 14);
    b.fillStyle = `rgb(${bv},${bv},${bv})`;
    b.fillRect(0, y, size, 1);
  }
  for (let x = 0; x < size; x += 3) {
    const shade = (Math.cos(x * 0.37) * 0.5 + 0.5) * 0.025;
    c.fillStyle = `rgba(180, 200, 240, ${shade.toFixed(3)})`;
    c.fillRect(x, 0, 1, size);
  }

  // 极细随机棉纤维肌理
  for (let i = 0; i < 650; i++) {
    const x = Math.random() * size;
    const y = Math.random() * size;
    c.fillStyle = i % 2 === 0 ? 'rgba(255,244,220,0.03)' : 'rgba(0,0,0,0.06)';
    c.fillRect(x, y, 1 + Math.random() * 5, 1);
  }

  // 装饰艺术双层香槟烫金边饰（细微压纹）
  c.strokeStyle = 'rgba(245, 208, 134, 0.34)';
  c.lineWidth = 2;
  c.strokeRect(22, 22, size - 44, size - 44);
  c.strokeStyle = 'rgba(245, 208, 134, 0.16)';
  c.lineWidth = 1;
  c.strokeRect(32, 32, size - 64, size - 64);

  const map = new THREE.CanvasTexture(colCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.anisotropy = 4;
  return { map, bumpMap };
}

function createWaxSealTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // 深勃艮第绯红火漆渐晕
  const bg = ctx.createRadialGradient(204, 184, 22, 256, 256, 260);
  bg.addColorStop(0.0, '#c73a42');
  bg.addColorStop(0.48, '#8d1922');
  bg.addColorStop(0.84, '#5a0d14');
  bg.addColorStop(1.0, '#3a060b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // 内嵌精致双圈金纹
  ctx.strokeStyle = 'rgba(255, 226, 158, 0.78)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(256, 256, 198, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 234, 186, 0.36)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(256, 256, 176, 0, Math.PI * 2);
  ctx.stroke();

  // 压印烫金「福」
  ctx.fillStyle = '#ffebc0';
  ctx.shadowColor = 'rgba(32, 3, 6, 0.72)';
  ctx.shadowBlur = 10;
  ctx.shadowOffsetY = 4;
  ctx.font = 'bold 224px "Songti SC", "Noto Serif SC", "STSong", "SimSun", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('福', 256, 270);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function createInnerCardTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 340;
  const ctx = canvas.getContext('2d');

  // 暖象牙棉纸香槟金渐变
  const grad = ctx.createLinearGradient(0, 0, 512, 340);
  grad.addColorStop(0.0, '#fff7e5');
  grad.addColorStop(0.55, '#f2dfb8');
  grad.addColorStop(1.0, '#dfc188');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 340);

  // 细微棉纸纹理
  for (let i = 0; i < 400; i++) {
    ctx.fillStyle = i % 2 === 0 ? 'rgba(130, 88, 36, 0.03)' : 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(Math.random() * 512, Math.random() * 340, 2, 2);
  }

  ctx.strokeStyle = 'rgba(156, 98, 36, 0.42)';
  ctx.lineWidth = 2.5;
  ctx.strokeRect(24, 24, 464, 292);
  ctx.strokeStyle = 'rgba(142, 25, 34, 0.25)';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(36, 36, 440, 268);

  ctx.fillStyle = '#7c1a22';
  ctx.font = '600 62px "Songti SC", "Noto Serif SC", "STSong", "SimSun", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('二〇二七', 256, 142);

  ctx.fillStyle = '#6c4218';
  ctx.font = '500 30px "Songti SC", "Noto Serif SC", "STSong", "SimSun", serif';
  ctx.fillText('岁岁平安 · 万事顺遂', 256, 214);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 2D Canvas 降级渲染（仅在不支持 WebGL 时启用）
 */
class FallbackGala2D {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;
    this.state = 'envelope';
    this.pureSky = false;
    this.sparks = [];
    this.stars = [];
    this.lastTime = performance.now();
    this.ambientTimer = 1.8;
    this.resize();
    for (let i = 0; i < 160; i++) {
      this.stars.push({ x: Math.random(), y: Math.random() * 0.72, r: 0.6 + Math.random() * 1.4, phase: Math.random() * 6.28 });
    }
    window.addEventListener('resize', () => this.resize());
    this.loop(this.lastTime);
  }
  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  hitTestEnvelope() { return this.state === 'envelope'; }
  openEnvelope() { this.state = 'revealed'; this.triggerSalvo(5); }
  replayEnvelope() { this.state = 'envelope'; this.pureSky = false; this.sparks = []; }
  setPureSkyMode(v) { this.pureSky = Boolean(v); }
  launchFireworkAtScreen(x, y) {
    const pan = (x / Math.max(1, this.width)) * 2 - 1;
    const type = Math.floor(Math.random() * 4);
    const pal = GALA_PALETTES[Math.floor(Math.random() * GALA_PALETTES.length)];
    for (let i = 0; i < 56; i++) {
      const a = (Math.PI * 2 * i) / 56 + (Math.random() - 0.5) * 0.1;
      const sp = 90 + Math.random() * 140;
      this.sparks.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, age: 0, life: 1.8, col: `#${pal.mid.toString(16).padStart(6, '0')}`, hist: [] });
    }
    this.callbacks.onBurst?.(type, pan);
  }
  triggerSalvo(n = 6) {
    for (let i = 0; i < n; i++) {
      setTimeout(() => {
        if (this.state !== 'revealed') return;
        this.launchFireworkAtScreen(this.width * (0.16 + Math.random() * 0.68), this.height * (0.14 + Math.random() * 0.3));
      }, i * 220);
    }
  }
  loop(now) {
    requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const ctx = this.ctx;
    ctx.fillStyle = '#040712';
    ctx.fillRect(0, 0, this.width, this.height);
    for (const s of this.stars) {
      ctx.fillStyle = `rgba(255,238,200,${(0.35 + 0.45 * Math.sin(now * 0.002 + s.phase)).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(s.x * this.width, s.y * this.height, s.r, 0, Math.PI * 2);
      ctx.fill();
    }
    if (this.state === 'revealed') {
      ctx.fillStyle = '#ffebbf';
      ctx.font = `400 ${Math.min(116, this.width * 0.22)}px "Songti SC", Georgia, serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('2027', this.width / 2, this.pureSky ? this.height * 0.42 : this.height * 0.24);
      this.ambientTimer -= dt;
      if (this.ambientTimer <= 0) {
        this.ambientTimer = 2.6;
        this.launchFireworkAtScreen(this.width * (0.18 + Math.random() * 0.64), this.height * (0.14 + Math.random() * 0.28));
      }
    }
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.age += dt;
      if (p.age >= p.life) { this.sparks.splice(i, 1); continue; }
      p.hist.unshift([p.x, p.y]);
      if (p.hist.length > 8) p.hist.pop();
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 80 * dt;
      p.vx *= 0.97;
      ctx.strokeStyle = p.col;
      ctx.globalAlpha = 1 - p.age / p.life;
      ctx.lineWidth = 2;
      ctx.beginPath();
      p.hist.forEach(([hx, hy], idx) => (idx === 0 ? ctx.moveTo(hx, hy) : ctx.lineTo(hx, hy)));
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
}

/**
 * Three.js 高奢珠宝晚宴大片级 3D 新年贺卡场景
 */
export class NewYearScene {
  constructor(canvas, fallbackCanvas, callbacks = {}) {
    this.canvas = canvas;
    this.fallbackCanvas = fallbackCanvas;
    this.callbacks = callbacks;
    this.isFallback = false;

    this.state = 'envelope'; // 'envelope' | 'opening' | 'revealed'
    this.pureSky = false;
    this.openProgress = 0;
    this.revealProgress = 0;
    this.ambientTimer = 1.9;
    this.salvoTimeouts = [];

    this.pointer = new THREE.Vector2();
    this.raycaster = new THREE.Raycaster();
    this.tmpColor = new THREE.Color();
    this.tmpVec = new THREE.Vector3();

    this.cameraBaseZ = 10.6;
    this.visibleHeight = 8.1;
    this.yearTargetY = 2.05;
    this.yearBaseScale = 0.95;
    this.envelopeBaseY = 0.42;
    this.yearFlashBoost = 0;
    this.yearAssembly = 0;

    try {
      this.initThree();
    } catch {
      this.isFallback = true;
      this.canvas.hidden = true;
      this.fallbackCanvas.hidden = false;
      this.fallback = new FallbackGala2D(this.fallbackCanvas, callbacks);
      return;
    }

    this.boundResize = () => this.handleResize();
    window.addEventListener('resize', this.boundResize);

    this.lastTime = performance.now();
    this.elapsed = 0;
    this.rafId = 0;
    this.animate(this.lastTime);
  }

  initThree() {
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight, false);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x03050e);

    this.camera = new THREE.PerspectiveCamera(
      42,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      160,
    );
    this.camera.position.set(0, 0.15, this.cameraBaseZ);

    this.buildEnvironmentMap();

    // 晚宴级三点灯光 + 4 盏动态烟花反射点光
    this.scene.add(new THREE.AmbientLight(0x3a322d, 0.62));

    this.keyLight = new THREE.DirectionalLight(0xffe9c2, 2.25);
    this.keyLight.position.set(4.8, 6.6, 8.8);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xffa458, 1.15);
    this.rimLight.position.set(-6.2, -1.6, 4.6);
    this.scene.add(this.rimLight);

    this.movingSpecLight = new THREE.PointLight(0xffe3ac, 9.5, 20, 1.55);
    this.movingSpecLight.position.set(0, 2.2, 4.8);
    this.scene.add(this.movingSpecLight);

    this.flashLights = [];
    for (let i = 0; i < 4; i++) {
      const light = new THREE.PointLight(0xffd27d, 0, 28, 1.35);
      light.position.set(0, 3, 2);
      this.scene.add(light);
      this.flashLights.push({ light, intensity: 0 });
    }
    this.flashCursor = 0;

    // 场景分层
    this.buildSkyDome();
    this.buildStarfield();
    this.buildMirrorWater();
    this.buildCoutureEnvelope();
    this.buildLuxurySerif2027();
    this.buildRibbonFireworks();

    // 选择性 HDR 电影级辉光管线
    this.composer = null;
    try {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      const pr = Math.min(window.devicePixelRatio || 1, 2);
      const composer = new EffectComposer(this.renderer);
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      composer.addPass(new RenderPass(this.scene, this.camera));
      this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.32, 0.48, 0.85);
      composer.addPass(this.bloomPass);
      composer.addPass(new OutputPass());
      this.composer = composer;
    } catch {
      this.composer = null;
    }

    this.handleResize();
  }

  buildEnvironmentMap() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x110e13);

    const panels = [
      { pos: [0, 9, 6], rot: [Math.PI * 0.35, 0, 0], size: [20, 6], color: 0xfff0cc, intensity: 3.1 },
      { pos: [10, 2, 5], rot: [0, -Math.PI * 0.38, 0], size: [10, 11], color: 0xffca72, intensity: 2.8 },
      { pos: [-10, -1, 4], rot: [0, Math.PI * 0.38, 0], size: [12, 8], color: 0xff8c42, intensity: 2.0 },
      { pos: [0, -8, 4], rot: [-Math.PI * 0.42, 0, 0], size: [20, 7], color: 0xff9a52, intensity: 1.4 },
      { pos: [0, 3, -9], rot: [0, 0, 0], size: [22, 12], color: 0x261a14, intensity: 1.5 },
    ];
    panels.forEach((p) => {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(p.color).multiplyScalar(p.intensity),
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(p.size[0], p.size[1]), mat);
      mesh.position.set(...p.pos);
      mesh.rotation.set(...p.rot);
      envScene.add(mesh);
    });

    this.envTarget = pmrem.fromScene(envScene, 0.03);
    this.scene.environment = this.envTarget.texture;
    pmrem.dispose();
  }

  buildSkyDome() {
    const geo = new THREE.SphereGeometry(76, 32, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x02040b) },
        uMid: { value: new THREE.Color(0x070e22) },
        uHorizon: { value: new THREE.Color(0x1a1320) },
        uWarmMist: { value: new THREE.Color(0x3a2118) },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uWarmMist;
        varying vec3 vDir;
        void main() {
          float h = clamp(vDir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.32, 0.62, h));
          col = mix(col, uTop, smoothstep(0.58, 0.96, h));
          float mist = exp(-pow((vDir.y + 0.08) * 5.2, 2.0));
          col += uWarmMist * mist * 0.36;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.scene.add(new THREE.Mesh(geo, mat));
  }

  buildStarfield() {
    const count = 1400;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const palette = [
      new THREE.Color(0xfff8ea),
      new THREE.Color(0xffe1ad),
      new THREE.Color(0xdbe6ff),
    ];

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const inBand = Math.random() < 0.42;
      let x = (Math.random() - 0.5) * 68;
      let y = Math.random() * 28 - 2.0;
      let z = -18 - Math.random() * 36;
      if (inBand) {
        const u = (Math.random() - 0.5) * 60;
        x = u;
        y = u * 0.34 + (Math.random() + Math.random() - 1) * 7.5 + 4.0;
      }
      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      const c = palette[Math.floor(Math.random() * palette.length)];
      const br = 0.5 + Math.random() * 0.48;
      colors[i3] = c.r * br;
      colors[i3 + 1] = c.g * br;
      colors[i3 + 2] = c.b * br;
      sizes[i] = 1.0 + Math.random() * 2.5;
      phases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.starMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vColor = aColor;
          vAlpha = 0.46 + 0.54 * sin(uTime * (1.1 + fract(aPhase * 2.7) * 1.4) + aPhase);
          gl_PointSize = aSize * uPixelRatio * (26.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float g = pow(1.0 - d * 2.0, 2.3);
          gl_FragColor = vec4(vColor, g * vAlpha);
        }
      `,
    });

    this.scene.add(new THREE.Points(geo, this.starMat));
  }

  /**
   * 午夜微澜镜面海平面：实时倒映「2027」暖金光柱与最多 8 朵绽放烟花
   */
  buildMirrorWater() {
    this.waterBursts = [];
    for (let i = 0; i < WATER_BURST_SLOTS; i++) {
      this.waterBursts.push({
        pos: new THREE.Vector2(0, 0),
        col: new THREE.Color(0xffd27d),
        pow: 0,
      });
    }
    this.waterBurstCursor = 0;

    const geo = new THREE.PlaneGeometry(110, 68, 1, 1);
    geo.rotateX(-Math.PI / 2);

    this.waterMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uReveal: { value: 0 },
        uCenterGlow: { value: 0 },
        uBurstPos: { value: this.waterBursts.map((b) => b.pos) },
        uBurstCol: { value: this.waterBursts.map((b) => b.col) },
        uBurstPow: { value: this.waterBursts.map((b) => b.pow) },
      },
      vertexShader: `
        varying vec3 vWorld;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorld = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uReveal;
        uniform float uCenterGlow;
        uniform vec2 uBurstPos[${WATER_BURST_SLOTS}];
        uniform vec3 uBurstCol[${WATER_BURST_SLOTS}];
        uniform float uBurstPow[${WATER_BURST_SLOTS}];
        varying vec3 vWorld;

        void main() {
          float distZ = clamp((-vWorld.z + 4.0) / 38.0, 0.0, 1.0);
          // 柔和海天雾化边界，无生硬切线
          float horizonFade = 1.0 - smoothstep(0.35, 0.98, distZ);

          // 多层细密横向水波涟漪
          float w1 = sin(vWorld.z * 2.8 + uTime * 1.15 + sin(vWorld.x * 0.65) * 1.8);
          float w2 = sin(vWorld.z * 6.4 - uTime * 1.7 + vWorld.x * 1.1);
          float w3 = sin(vWorld.z * 11.5 + uTime * 2.2 - vWorld.x * 1.8);
          float ripple = w1 * 0.45 + w2 * 0.35 + w3 * 0.2;
          float sparkMask = smoothstep(0.12, 0.92, ripple * 0.5 + 0.5);

          // 基底暗夜海水
          vec3 water = mix(vec3(0.015, 0.024, 0.052), vec3(0.045, 0.038, 0.062), distZ * 0.85);
          water += vec3(0.08, 0.055, 0.04) * pow(1.0 - distZ, 2.6) * 0.28;

          // 中央「2027」香槟金波光倒影柱
          float rx = vWorld.x + ripple * 0.24;
          float col2027 = exp(-pow(rx / 2.65, 2.0)) * (0.28 + 0.72 * sparkMask);
          float zBand = exp(-pow((vWorld.z + 4.5) / 14.0, 2.0));
          water += vec3(0.96, 0.76, 0.42) * col2027 * zBand * (0.22 + uCenterGlow * 0.28) * uReveal;

          // 8 路实时烟花水面光影倒影
          for (int i = 0; i < ${WATER_BURST_SLOTS}; i++) {
            float p = uBurstPow[i];
            if (p > 0.004) {
              float bx = (vWorld.x - uBurstPos[i].x) + ripple * 0.32;
              float bz = (vWorld.z - (uBurstPos[i].y * 1.15 - 3.0));
              float gx = exp(-pow(bx / 1.85, 2.0));
              float gz = exp(-pow(bz / 9.5, 2.0));
              float sheen = 0.35 + 0.65 * sparkMask;
              water += uBurstCol[i] * gx * gz * sheen * p * 0.65;
            }
          }

          // 近景柔和压暗延伸至底部导航栏下方，绝不产生水平断层线
          float nearFade = 0.62 + 0.38 * (1.0 - smoothstep(-6.0, 10.0, vWorld.z));
          water *= nearFade;
          float alpha = horizonFade;
          gl_FragColor = vec4(water, alpha * 0.86);
        }
      `,
    });

    this.waterMesh = new THREE.Mesh(geo, this.waterMat);
    this.waterMesh.position.set(0, -2.1, -6);
    this.scene.add(this.waterMesh);
  }

  registerWaterBurst(wx, wz, colorHex, power = 1.0) {
    if (!this.waterBursts) return;
    const slot = this.waterBursts[this.waterBurstCursor];
    this.waterBurstCursor = (this.waterBurstCursor + 1) % WATER_BURST_SLOTS;
    slot.pos.set(wx, wz);
    slot.col.setHex(colorHex);
    slot.pow = power;
  }

  /**
   * 高定午夜丝绸压纹 3D 烫金信封 + 勃艮第锯齿火漆印章「福」
   */
  buildCoutureEnvelope() {
    this.envelopeGroup = new THREE.Group();
    const W = 4.3;
    const H = 2.72;
    const hw = W / 2;
    const hh = H / 2;

    const { map: silkMap, bumpMap: silkBump } = createSilkEnvelopeTextures();

    const silkMat = new THREE.MeshStandardMaterial({
      map: silkMap,
      bumpMap: silkBump,
      bumpScale: 0.014,
      color: 0xffffff,
      metalness: 0.24,
      roughness: 0.56,
      emissive: 0x0b1630,
      emissiveIntensity: 0.42,
      envMapIntensity: 0.95,
      side: THREE.DoubleSide,
    });

    const silkFlapMat = new THREE.MeshStandardMaterial({
      map: silkMap,
      bumpMap: silkBump,
      bumpScale: 0.016,
      color: 0xd8e0f2,
      metalness: 0.26,
      roughness: 0.52,
      emissive: 0x0f1d3e,
      emissiveIntensity: 0.4,
      envMapIntensity: 1.05,
      side: THREE.DoubleSide,
    });

    const satinGoldMat = new THREE.MeshStandardMaterial({
      color: 0xf4cf84,
      metalness: 0.92,
      roughness: 0.22,
      emissive: 0x3b2408,
      emissiveIntensity: 0.25,
      envMapIntensity: 1.6,
    });

    // 厚实背板
    const backBody = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.1), silkMat);
    backBody.position.z = -0.14;
    this.envelopeGroup.add(backBody);

    // 内部暖象牙棉纸鎏金邀请函
    const innerTex = createInnerCardTexture();
    const innerMat = new THREE.MeshStandardMaterial({
      map: innerTex,
      roughness: 0.44,
      metalness: 0.16,
      emissive: 0x3d2810,
      emissiveIntensity: 0.22,
    });
    this.innerCard = new THREE.Mesh(new THREE.BoxGeometry(W * 0.87, H * 0.83, 0.04), innerMat);
    this.innerCard.position.set(0, -0.02, -0.03);
    this.envelopeGroup.add(this.innerCard);

    // 三片丝绸三角前折页
    const leftShape = new THREE.Shape();
    leftShape.moveTo(-hw, hh); leftShape.lineTo(0, -0.06); leftShape.lineTo(-hw, -hh); leftShape.closePath();
    const leftFlap = new THREE.Mesh(new THREE.ShapeGeometry(leftShape), silkMat);
    leftFlap.position.z = 0.065;
    this.envelopeGroup.add(leftFlap);

    const rightShape = new THREE.Shape();
    rightShape.moveTo(hw, hh); rightShape.lineTo(0, -0.06); rightShape.lineTo(hw, -hh); rightShape.closePath();
    const rightFlap = new THREE.Mesh(new THREE.ShapeGeometry(rightShape), silkMat);
    rightFlap.position.z = 0.07;
    this.envelopeGroup.add(rightFlap);

    const bottomShape = new THREE.Shape();
    bottomShape.moveTo(-hw, -hh); bottomShape.lineTo(0, 0.18); bottomShape.lineTo(hw, -hh); bottomShape.closePath();
    const bottomFlap = new THREE.Mesh(new THREE.ShapeGeometry(bottomShape), silkFlapMat);
    bottomFlap.position.z = 0.092;
    this.envelopeGroup.add(bottomFlap);

    // 纤细香槟烫金包边
    const addEdge = (a, b, radius = 0.022) => {
      const start = new THREE.Vector3(...a);
      const end = new THREE.Vector3(...b);
      const diff = new THREE.Vector3().subVectors(end, start);
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, diff.length(), 10), satinGoldMat);
      cyl.position.copy(start).addScaledVector(diff, 0.5);
      cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
      return cyl;
    };
    this.envelopeGroup.add(addEdge([-hw, hh, 0.1], [hw, hh, 0.1], 0.024));
    this.envelopeGroup.add(addEdge([-hw, -hh, 0.1], [hw, -hh, 0.1], 0.024));
    this.envelopeGroup.add(addEdge([-hw, -hh, 0.1], [-hw, hh, 0.1], 0.024));
    this.envelopeGroup.add(addEdge([hw, -hh, 0.1], [hw, hh, 0.1], 0.024));
    this.envelopeGroup.add(addEdge([-hw, -hh, 0.112], [0, 0.18, 0.112], 0.015));
    this.envelopeGroup.add(addEdge([hw, -hh, 0.112], [0, 0.18, 0.112], 0.015));

    // 上翻盖铰链枢轴
    this.flapPivot = new THREE.Group();
    this.flapPivot.position.set(0, hh, 0.11);

    const topShape = new THREE.Shape();
    topShape.moveTo(-hw, 0); topShape.lineTo(hw, 0); topShape.lineTo(0, -1.66); topShape.closePath();
    const topFlap = new THREE.Mesh(new THREE.ShapeGeometry(topShape), silkFlapMat);
    topFlap.position.z = 0.02;
    this.flapPivot.add(topFlap);
    this.flapPivot.add(addEdge([-hw, 0, 0.032], [0, -1.66, 0.032], 0.018));
    this.flapPivot.add(addEdge([hw, 0, 0.032], [0, -1.66, 0.032], 0.018));

    // 手工波浪边缘勃艮第火漆印章「福」（正面独立圆片保证永远端正）
    this.sealGroup = new THREE.Group();
    this.sealGroup.position.set(0, -1.52, 0.088);

    const waxShape = new THREE.Shape();
    const segs = 72;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const r = 0.45 + Math.sin(a * 9) * 0.016 + Math.cos(a * 15) * 0.01;
      const x = Math.cos(a) * r;
      const y = Math.sin(a) * r;
      if (i === 0) waxShape.moveTo(x, y);
      else waxShape.lineTo(x, y);
    }
    const waxMat = new THREE.MeshStandardMaterial({
      color: 0x6f1119,
      metalness: 0.18,
      roughness: 0.42,
      emissive: 0x240407,
      emissiveIntensity: 0.28,
    });
    const waxBase = new THREE.Mesh(
      new THREE.ExtrudeGeometry(waxShape, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.024, bevelSize: 0.02, bevelSegments: 4 }),
      waxMat,
    );
    waxBase.position.z = -0.05;
    this.sealGroup.add(waxBase);

    const sealFaceMat = new THREE.MeshStandardMaterial({
      map: createWaxSealTexture(),
      metalness: 0.34,
      roughness: 0.32,
      emissive: 0x35090d,
      emissiveIntensity: 0.34,
    });
    const sealFrontFace = new THREE.Mesh(new THREE.CircleGeometry(0.40, 40), sealFaceMat);
    sealFrontFace.position.z = 0.068;
    this.sealGroup.add(sealFrontFace);

    const sealRim = new THREE.Mesh(new THREE.TorusGeometry(0.405, 0.026, 14, 48), satinGoldMat);
    sealRim.position.z = 0.056;
    this.sealGroup.add(sealRim);

    this.flapPivot.add(this.sealGroup);
    this.envelopeGroup.add(this.flapPivot);

    // 极克制暖金背光晕
    this.envelopeHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSoftGlowTexture('rgba(255, 224, 152, 0.34)', 'rgba(208, 128, 62, 0.13)', 'rgba(142, 25, 34, 0.03)'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.envelopeHalo.scale.set(8.4, 5.8, 1);
    this.envelopeHalo.position.set(0, 0, -0.75);
    this.envelopeGroup.add(this.envelopeHalo);

    this.envelopeHitBox = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.5, H + 0.5, 0.6),
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    this.envelopeGroup.add(this.envelopeHitBox);

    this.envelopeGroup.position.set(0, this.envelopeBaseY, 0);
    this.scene.add(this.envelopeGroup);
  }

  /**
   * 高奢 Didone 细衬线珠宝级雕塑「2027」+ 天体星盘金环 + 香槟气泡星尘 + 钻石星芒
   */
  buildLuxurySerif2027() {
    this.yearGroup = new THREE.Group();
    this.yearGroup.visible = false;

    const unitScale = 0.0195; // 82 * 0.0195 ≈ 1.60 高度
    const tracking = 0.24; // 优雅宽松的杂志字距
    const chars = ['2', '0', '2', '7'];

    // 双材质珠宝切面：18K 浅香槟白金正面 + 温润玫瑰暖金倒角侧壁
    this.yearFrontMat = new THREE.MeshPhysicalMaterial({
      color: 0xffecc2,
      metalness: 0.92,
      roughness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      emissive: 0x3b240c,
      emissiveIntensity: 0.3,
      envMapIntensity: 2.05,
    });
    this.yearBevelMat = new THREE.MeshPhysicalMaterial({
      color: 0xe6a858,
      metalness: 0.95,
      roughness: 0.12,
      clearcoat: 0.9,
      clearcoatRoughness: 0.1,
      emissive: 0x6e3b10,
      emissiveIntensity: 0.52,
      envMapIntensity: 2.2,
    });

    const glyphGroup = new THREE.Group();
    let cursorX = 0;
    const digitAnchors = [];

    chars.forEach((ch, idx) => {
      const g = serif2027[ch];
      const shapes = parseDidoneToShapes(g.d, unitScale);
      const geo = new THREE.ExtrudeGeometry(shapes, {
        depth: 0.14,
        bevelEnabled: true,
        bevelThickness: 0.036,
        bevelSize: 0.018,
        bevelSegments: 5,
        curveSegments: 22,
      });
      geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, [this.yearFrontMat, this.yearBevelMat]);
      mesh.position.set(cursorX, 0, idx % 2 === 0 ? 0.05 : -0.05);
      glyphGroup.add(mesh);

      const adv = g.advanceWidth * unitScale;
      digitAnchors.push({ x: cursorX + adv * 0.5, w: adv, h: 1.6, z: mesh.position.z });
      cursorX += adv + (idx < chars.length - 1 ? tracking : 0);
    });

    // 整体水平垂直精确居中
    const box = new THREE.Box3().setFromObject(glyphGroup);
    const center = new THREE.Vector3();
    box.getCenter(center);
    glyphGroup.position.set(-center.x, -center.y, -center.z);
    this.yearGroup.add(glyphGroup);

    // 背后 3 道极细天体星盘香槟金环（慢速反向优雅旋转）
    this.astrolabeGroup = new THREE.Group();
    this.astrolabeGroup.position.set(0, 0, -0.45);
    const ringMat = new THREE.MeshStandardMaterial({
      color: 0xf4cf84,
      metalness: 0.94,
      roughness: 0.2,
      emissive: 0x5c3810,
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.58,
    });
    const ringSpecs = [
      { r: 2.38, t: 0.0085, arc: Math.PI * 1.66, rot: [0.76, -0.14, 0.36], speed: 0.085 },
      { r: 2.66, t: 0.007, arc: Math.PI * 1.24, rot: [-0.88, 0.16, -0.78], speed: -0.06 },
      { r: 2.18, t: 0.008, arc: Math.PI * 2.0, rot: [1.18, 0.12, 0.2], speed: 0.105 },
    ];
    this.astrolabeRings = ringSpecs.map((rs) => {
      const m = new THREE.Mesh(new THREE.TorusGeometry(rs.r, rs.t, 8, 128, rs.arc), ringMat);
      m.rotation.set(...rs.rot);
      this.astrolabeGroup.add(m);
      return { mesh: m, speed: rs.speed };
    });
    this.yearGroup.add(this.astrolabeGroup);

    // 极克制柔和香槟背景雾光
    this.yearGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: createSoftGlowTexture('rgba(255, 224, 152, 0.24)', 'rgba(220, 142, 62, 0.08)', 'rgba(142, 25, 34, 0.02)'),
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.65,
      }),
    );
    this.yearGlow.scale.set(9.0, 4.4, 1);
    this.yearGlow.position.set(0, 0, -0.7);
    this.yearGroup.add(this.yearGlow);

    // 650 颗香槟气泡微尘（轻盈环绕，绝不遮挡细衬线轮廓）
    const dCount = 650;
    const dPos = new Float32Array(dCount * 3);
    const dCol = new Float32Array(dCount * 3);
    const dSize = new Float32Array(dCount);
    const dAlpha = new Float32Array(dCount);
    this.champagneMeta = [];
    const cPal = [new THREE.Color(0xfff6e0), new THREE.Color(0xffd782), new THREE.Color(0xf2b56e)];
    for (let i = 0; i < dCount; i++) {
      const tx = (Math.random() - 0.5) * 6.2;
      const ty = (Math.random() - 0.5) * 2.4;
      const tz = (Math.random() - 0.5) * 1.4;
      const sx = tx * 1.5;
      const sy = ty - 2.6 + (Math.random() - 0.5) * 1.6;
      const sz = tz + 1.2;
      this.champagneMeta.push({
        tx, ty, tz, sx, sy, sz,
        phase: Math.random() * 6.28,
        speed: 0.6 + Math.random() * 1.2,
        baseSize: 1.0 + Math.pow(Math.random(), 2.2) * 2.6,
      });
      const cc = cPal[i % 3];
      const i3 = i * 3;
      dPos[i3] = sx; dPos[i3 + 1] = sy; dPos[i3 + 2] = sz;
      dCol[i3] = cc.r; dCol[i3 + 1] = cc.g; dCol[i3 + 2] = cc.b;
      dSize[i] = 1.6; dAlpha[i] = 0;
    }
    const dGeo = new THREE.BufferGeometry();
    dGeo.setAttribute('position', new THREE.BufferAttribute(dPos, 3));
    dGeo.setAttribute('aColor', new THREE.BufferAttribute(dCol, 3));
    dGeo.setAttribute('aSize', new THREE.BufferAttribute(dSize, 1));
    dGeo.setAttribute('aAlpha', new THREE.BufferAttribute(dAlpha, 1));

    this.yearDustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) } },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (24.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.004) discard;
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float g = pow(1.0 - d * 2.0, 2.2);
          gl_FragColor = vec4(vColor * 1.15, g * vAlpha);
        }
      `,
    });
    this.yearDustPoints = new THREE.Points(dGeo, this.yearDustMat);
    this.yearGroup.add(this.yearDustPoints);

    // 6 枚珠宝切面四角星芒（✦）轻盈闪烁于衬线转折点
    const flareTex = createStarFlareTexture();
    const flareCoords = [
      [-1.95, 0.72, 0.16],
      [-1.34, -0.74, 0.16],
      [-0.36, 0.62, 0.08],
      [0.48, -0.72, 0.16],
      [1.06, 0.68, 0.16],
      [2.16, 0.74, 0.08],
    ];
    this.yearFlares = flareCoords.map((pt, idx) => {
      const sp = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: flareTex,
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          opacity: 0,
        }),
      );
      sp.position.set(pt[0], pt[1], pt[2]);
      const baseScale = 0.48 + (idx % 3) * 0.14;
      sp.scale.set(baseScale, baseScale, 1);
      this.yearGroup.add(sp);
      return { sprite: sp, baseScale, phase: idx * 1.18, speed: 1.4 + (idx % 3) * 0.4 };
    });

    this.yearGroup.position.set(0, this.yearTargetY, -0.35);
    this.scene.add(this.yearGroup);
  }

  updateYear2027(dt) {
    if (!this.yearGroup || !this.yearGroup.visible) return;

    this.yearFlashBoost *= Math.pow(0.1, dt);
    if (this.yearAssembly < 1) {
      this.yearAssembly = Math.min(1, this.yearAssembly + dt * 0.85);
    }
    const a = this.yearAssembly;
    const ease = 1 - Math.pow(1 - a, 3);

    this.yearFrontMat.emissiveIntensity = 0.28 + this.yearFlashBoost * 0.36;
    this.yearBevelMat.emissiveIntensity = 0.48 + this.yearFlashBoost * 0.55;
    this.yearGlow.material.opacity = 0.62 * ease + this.yearFlashBoost * 0.22;

    if (this.astrolabeRings) {
      for (const r of this.astrolabeRings) {
        r.mesh.rotation.z += r.speed * dt;
      }
    }

    const posAttr = this.yearDustPoints.geometry.attributes.position;
    const alphaAttr = this.yearDustPoints.geometry.attributes.aAlpha;
    const sizeAttr = this.yearDustPoints.geometry.attributes.aSize;
    const pos = posAttr.array;
    const alphas = alphaAttr.array;
    const sizes = sizeAttr.array;

    for (let i = 0; i < this.champagneMeta.length; i++) {
      const m = this.champagneMeta[i];
      const i3 = i * 3;
      const driftY = Math.sin(this.elapsed * m.speed * 0.4 + m.phase) * 0.14;
      const driftX = Math.cos(this.elapsed * m.speed * 0.3 + m.phase) * 0.12;
      pos[i3] = THREE.MathUtils.lerp(m.sx, m.tx, ease) + driftX;
      pos[i3 + 1] = THREE.MathUtils.lerp(m.sy, m.ty, ease) + driftY;
      pos[i3 + 2] = THREE.MathUtils.lerp(m.sz, m.tz, ease);

      const tw = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.sin(this.elapsed * m.speed * 1.9 + m.phase), 1.8);
      alphas[i] = ease * tw * (0.58 + this.yearFlashBoost * 0.25);
      sizes[i] = m.baseSize * (0.75 + 0.5 * tw);
    }
    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
    sizeAttr.needsUpdate = true;

    for (const f of this.yearFlares) {
      const pulse = Math.pow(0.5 + 0.5 * Math.sin(this.elapsed * f.speed + f.phase), 2.2);
      f.sprite.material.opacity = ease * (0.14 + 0.82 * pulse) * (1 + this.yearFlashBoost * 0.38);
      const sc = f.baseScale * (0.58 + 0.65 * pulse + this.yearFlashBoost * 0.25);
      f.sprite.scale.set(sc, sc, 1);
    }
  }

  /**
   * 电影级 10 段丝绸长拖尾 3D 烟花系统（LineSegments + HDR 高光头部粒子）
   */
  buildRibbonFireworks() {
    this.sparks = new Array(MAX_SPARKS);
    for (let i = 0; i < MAX_SPARKS; i++) {
      this.sparks[i] = {
        active: false,
        x: 0, y: 0, z: 0,
        vx: 0, vy: 0, vz: 0,
        age: 0, life: 1,
        gravity: 1.8, drag: 0.96,
        flicker: true,
        headColor: new THREE.Color(0xfff6dc),
        midColor: new THREE.Color(0xffd27d),
        tailColor: new THREE.Color(0xb85525),
        hx: new Float32Array(TRAIL_LEN),
        hy: new Float32Array(TRAIL_LEN),
        hz: new Float32Array(TRAIL_LEN),
        headSize: 4.5,
      };
    }
    this.sparkCursor = 0;

    // 1. 丝绸尾迹 LineSegments（每颗火花 TRAIL_LEN-1 段，HDR 亮度触发选择性泛光）
    const segCount = MAX_SPARKS * (TRAIL_LEN - 1);
    this.linePos = new Float32Array(segCount * 2 * 3);
    this.lineCol = new Float32Array(segCount * 2 * 3);
    const lineGeo = new THREE.BufferGeometry();
    lineGeo.setAttribute('position', new THREE.BufferAttribute(this.linePos, 3));
    lineGeo.setAttribute('color', new THREE.BufferAttribute(this.lineCol, 3));
    this.fwLines = new THREE.LineSegments(
      lineGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: 0.96,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.fwLines.frustumCulled = false;
    this.scene.add(this.fwLines);

    // 2. 高光炽热头部火花粒子（HDR core）
    this.headPos = new Float32Array(MAX_SPARKS * 3);
    this.headCol = new Float32Array(MAX_SPARKS * 3);
    this.headSize = new Float32Array(MAX_SPARKS);
    this.headAlpha = new Float32Array(MAX_SPARKS);
    const headGeo = new THREE.BufferGeometry();
    headGeo.setAttribute('position', new THREE.BufferAttribute(this.headPos, 3));
    headGeo.setAttribute('aColor', new THREE.BufferAttribute(this.headCol, 3));
    headGeo.setAttribute('aSize', new THREE.BufferAttribute(this.headSize, 1));
    headGeo.setAttribute('aAlpha', new THREE.BufferAttribute(this.headAlpha, 1));
    this.headMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) } },
      vertexShader: `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (34.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.004) discard;
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = 1.0 - smoothstep(0.0, 0.32, d);
          float halo = pow(1.0 - d * 2.0, 2.5);
          gl_FragColor = vec4(mix(vColor, vec3(1.18, 1.08, 0.90), core * 0.42), halo * vAlpha);
        }
      `,
    });
    this.fwHeads = new THREE.Points(headGeo, this.headMat);
    this.fwHeads.frustumCulled = false;
    this.scene.add(this.fwHeads);

    // 3. 升空流星彗尾火箭池
    this.rockets = [];
    this.rocketTrailGeo = new THREE.BufferGeometry();
    this.rocketPos = new Float32Array(MAX_ROCKETS * 2 * 3);
    this.rocketCol = new Float32Array(MAX_ROCKETS * 2 * 3);
    this.rocketTrailGeo.setAttribute('position', new THREE.BufferAttribute(this.rocketPos, 3));
    this.rocketTrailGeo.setAttribute('color', new THREE.BufferAttribute(this.rocketCol, 3));
    this.rocketLines = new THREE.LineSegments(
      this.rocketTrailGeo,
      new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.rocketLines.frustumCulled = false;
    this.scene.add(this.rocketLines);
  }

  allocSpark() {
    for (let i = 0; i < MAX_SPARKS; i++) {
      const idx = (this.sparkCursor + i) % MAX_SPARKS;
      if (!this.sparks[idx].active) {
        this.sparkCursor = (idx + 1) % MAX_SPARKS;
        return this.sparks[idx];
      }
    }
    const idx = this.sparkCursor;
    this.sparkCursor = (this.sparkCursor + 1) % MAX_SPARKS;
    return this.sparks[idx];
  }

  spawnFlashLight(x, y, z, colorHex, power = 48) {
    const slot = this.flashLights[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % this.flashLights.length;
    slot.light.position.set(x, y, z + 2.2);
    slot.light.color.setHex(colorHex);
    slot.intensity = power;
    slot.light.intensity = power;
  }

  launchFireworkAtWorld(targetX, targetY, targetZ, options = {}) {
    const pan = THREE.MathUtils.clamp(targetX / 6.5, -0.85, 0.85);
    const type = typeof options.type === 'number' ? options.type : Math.floor(Math.random() * 4);
    const palette = options.palette || GALA_PALETTES[Math.floor(Math.random() * GALA_PALETTES.length)];

    if (options.instant) {
      this.explodeFirework(targetX, targetY, targetZ, type, palette, pan);
      return;
    }

    if (this.rockets.length >= MAX_ROCKETS) this.rockets.shift();
    const sx = targetX * 0.68 + (Math.random() - 0.5) * 1.6;
    const sy = -2.2;
    const sz = targetZ + (Math.random() - 0.5) * 1.0;
    const dur = 0.44 + Math.random() * 0.16;
    const g = 4.6;
    this.rockets.push({
      x: sx, y: sy, z: sz,
      px: sx, py: sy, pz: sz,
      vx: (targetX - sx) / dur,
      vy: (targetY - sy + 0.5 * g * dur * dur) / dur,
      vz: (targetZ - sz) / dur,
      g, age: 0, dur, type, palette, pan,
      tx: targetX, ty: targetY, tz: targetZ,
    });
    this.callbacks.onLaunch?.(pan);
  }

  launchFireworkAtScreen(clientX, clientY, instant = false) {
    if (this.isFallback) {
      this.fallback.launchFireworkAtScreen(clientX, clientY);
      return;
    }
    const rect = this.canvas.getBoundingClientRect();
    const ndcX = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ndcY = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.raycaster.setFromCamera(new THREE.Vector2(ndcX, ndcY), this.camera);
    const targetZ = -2.6 + (Math.random() - 0.5) * 2.2;
    const hit = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 0, 1), -targetZ), hit);
    if (hit) {
      const cx = THREE.MathUtils.clamp(hit.x, -8.5, 8.5);
      const cy = THREE.MathUtils.clamp(hit.y, -0.4, this.visibleHeight * 0.46);
      this.launchFireworkAtWorld(cx, cy, targetZ, { instant });
    }
  }

  launchRandomFirework() {
    const spreadX = Math.min(6.4, this.visibleHeight * this.camera.aspect * 0.36);
    const x = (Math.random() - 0.5) * 2 * spreadX;
    const minY = this.pureSky ? 0.2 : this.visibleHeight * 0.14;
    const maxY = this.visibleHeight * 0.44;
    const y = THREE.MathUtils.lerp(minY, maxY, Math.random());
    const z = -3.0 + (Math.random() - 0.5) * 2.2;
    this.launchFireworkAtWorld(x, y, z);
  }

  spawnStreak(cx, cy, cz, vx, vy, vz, palette, life, gravity, drag, headSize = 4.2, flicker = true) {
    const s = this.allocSpark();
    s.active = true;
    s.x = cx; s.y = cy; s.z = cz;
    s.vx = vx; s.vy = vy; s.vz = vz;
    s.age = 0; s.life = life;
    s.gravity = gravity; s.drag = drag;
    s.flicker = flicker;
    s.headSize = headSize;
    s.headColor.setHex(palette.head);
    s.midColor.setHex(palette.mid);
    s.tailColor.setHex(palette.tail);
    for (let k = 0; k < TRAIL_LEN; k++) {
      s.hx[k] = cx; s.hy[k] = cy; s.hz[k] = cz;
    }
  }

  explodeFirework(cx, cy, cz, type, palette, pan = 0) {
    this.callbacks.onBurst?.(type, pan);
    this.spawnFlashLight(cx, cy, cz, palette.mid, type === 0 ? 40 : 32);
    this.registerWaterBurst(cx, cz, palette.mid, 1.0);
    this.yearFlashBoost = Math.min(0.85, this.yearFlashBoost + 0.32);

    if (type === 0) {
      // 1. 金丝垂柳（Champagne Kamuro Willow）
      const count = 96;
      const goldPal = GALA_PALETTES[0];
      for (let i = 0; i < count; i++) {
        const u = Math.random(), v = Math.random();
        const th = u * Math.PI * 2;
        const ph = Math.acos(2 * v - 1);
        const sp = 2.6 + Math.random() * 2.0;
        this.spawnStreak(
          cx, cy, cz,
          Math.sin(ph) * Math.cos(th) * sp,
          Math.cos(ph) * sp * 0.8 + 0.55,
          Math.sin(ph) * Math.sin(th) * sp,
          goldPal, 2.3 + Math.random() * 0.9, 2.35, 0.955, 4.0, true,
        );
      }
    } else if (type === 1) {
      // 2. 绯金牡丹（Imperial Ruby & Gold Chrysanthemum）
      const outerCount = 72;
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < outerCount; i++) {
        const y = 1 - (i / (outerCount - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const th = goldenAngle * i + (Math.random() - 0.5) * 0.1;
        const sp = 3.8 + Math.random() * 0.8;
        this.spawnStreak(
          cx, cy, cz,
          Math.cos(th) * rad * sp, y * sp, Math.sin(th) * rad * sp,
          palette, 1.65 + Math.random() * 0.45, 1.85, 0.964, 4.3, true,
        );
      }
      const corePal = GALA_PALETTES[0];
      for (let i = 0; i < 36; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const sp = 1.9 + Math.random() * 0.9;
        this.spawnStreak(
          cx, cy, cz,
          Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp,
          corePal, 1.35 + Math.random() * 0.35, 1.75, 0.962, 3.8, false,
        );
      }
    } else if (type === 2) {
      // 3. 天体星环（Inclined Celestial Double Ring）
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler((Math.random() - 0.5) * 0.65, 0, (Math.random() - 0.5) * 0.6),
      );
      const rc = 64;
      for (let i = 0; i < rc; i++) {
        const a = (i / rc) * Math.PI * 2;
        this.tmpVec.set(Math.cos(a) * 4.2, Math.sin(a) * 4.2, 0).applyQuaternion(q);
        this.spawnStreak(cx, cy, cz, this.tmpVec.x, this.tmpVec.y, this.tmpVec.z, GALA_PALETTES[0], 1.55 + Math.random() * 0.35, 1.45, 0.966, 4.6, true);
      }
      for (let i = 0; i < 32; i++) {
        const th = Math.random() * Math.PI * 2;
        const ph = Math.acos(2 * Math.random() - 1);
        const sp = 1.45 + Math.random() * 0.95;
        this.spawnStreak(
          cx, cy, cz,
          Math.sin(ph) * Math.cos(th) * sp, Math.cos(ph) * sp, Math.sin(ph) * Math.sin(th) * sp,
          GALA_PALETTES[1], 1.2 + Math.random() * 0.3, 1.6, 0.962, 3.8, false,
        );
      }
    } else {
      // 4. 锦簇流萤（Brocade Palm Burst）
      const arms = 18;
      for (let i = 0; i < arms; i++) {
        const a = (i / arms) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
        const elev = (Math.random() - 0.3) * 0.85;
        const baseSp = 4.1 + Math.random() * 1.1;
        for (let k = 0; k < 4; k++) {
          const sp = baseSp * (0.68 + k * 0.12);
          this.spawnStreak(
            cx, cy, cz,
            Math.cos(a) * Math.cos(elev) * sp + (Math.random() - 0.5) * 0.3,
            Math.sin(elev) * sp + 0.65 + (Math.random() - 0.5) * 0.3,
            Math.sin(a) * Math.cos(elev) * sp + (Math.random() - 0.5) * 0.3,
            palette, 1.85 + Math.random() * 0.5, 2.25, 0.958, 4.4, true,
          );
        }
      }
    }
  }

  clearSalvoTimeouts() {
    this.salvoTimeouts.forEach((id) => window.clearTimeout(id));
    this.salvoTimeouts = [];
  }

  triggerSalvo(count = 6) {
    if (this.isFallback) { this.fallback.triggerSalvo(count); return; }
    const spreadX = Math.min(6.4, this.visibleHeight * this.camera.aspect * 0.38);
    for (let i = 0; i < count; i++) {
      this.salvoTimeouts.push(window.setTimeout(() => {
        if (this.state === 'envelope') return;
        const frac = count > 1 ? i / (count - 1) : 0.5;
        const x = (frac - 0.5) * 2 * spreadX * 0.92 + (Math.random() - 0.5) * 0.9;
        const minY = this.pureSky ? 0.15 : this.visibleHeight * 0.16;
        const maxY = this.visibleHeight * 0.44;
        const y = THREE.MathUtils.lerp(minY, maxY, Math.random());
        this.launchFireworkAtWorld(x, y, -2.8 + (Math.random() - 0.5) * 2.0, {
          type: i % 4,
          palette: GALA_PALETTES[i % GALA_PALETTES.length],
        });
      }, i * 200));
    }
  }

  hitTestEnvelope(clientX, clientY) {
    if (this.isFallback) return this.fallback.hitTestEnvelope(clientX, clientY);
    if (this.state !== 'envelope' || !this.envelopeHitBox) return false;
    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    return this.raycaster.intersectObject(this.envelopeHitBox, false).length > 0;
  }

  openEnvelope() {
    if (this.isFallback) { this.fallback.openEnvelope(); return; }
    if (this.state !== 'envelope') return;
    this.state = 'opening';
    this.openProgress = 0;
    this.revealProgress = 0;
    this.yearAssembly = 0;
    this.clearSalvoTimeouts();

    this.salvoTimeouts.push(
      window.setTimeout(() => {
        if (this.state === 'envelope') return;
        const spread = Math.min(4.8, this.visibleHeight * this.camera.aspect * 0.34);
        this.launchFireworkAtWorld(-spread * 0.8, this.yearTargetY + 0.1, -3.0, { type: 0, palette: GALA_PALETTES[0], instant: true });
        this.launchFireworkAtWorld(spread * 0.8, this.yearTargetY + 0.25, -2.6, { type: 1, palette: GALA_PALETTES[1], instant: true });
      }, 420),
      window.setTimeout(() => this.triggerSalvo(5), 580),
      window.setTimeout(() => {
        this.state = 'revealed';
        this.ambientTimer = 2.6;
        this.callbacks.onRevealed?.();
      }, 920),
    );
  }

  replayEnvelope() {
    if (this.isFallback) { this.fallback.replayEnvelope(); return; }
    this.clearSalvoTimeouts();
    this.state = 'envelope';
    this.pureSky = false;
    this.openProgress = 0;
    this.revealProgress = 0;
    this.yearAssembly = 0;
    this.yearFlashBoost = 0;

    this.envelopeGroup.visible = true;
    this.envelopeGroup.scale.setScalar(1);
    this.envelopeGroup.position.set(0, this.envelopeBaseY, 0);
    this.envelopeGroup.rotation.set(0, 0, 0);
    this.flapPivot.rotation.x = 0;
    this.innerCard.position.set(0, -0.02, -0.03);
    this.envelopeHalo.material.opacity = 1;

    this.yearGroup.visible = false;
    this.yearGroup.scale.setScalar(this.yearBaseScale || 1.0);
    this.yearGroup.position.set(0, this.yearTargetY, -0.35);
    this.yearFlares.forEach((f) => { f.sprite.material.opacity = 0; });
  }

  setPureSkyMode(enabled) {
    this.pureSky = Boolean(enabled);
    if (this.isFallback) this.fallback.setPureSkyMode(enabled);
  }

  handleResize() {
    if (this.isFallback) return;
    const width = window.innerWidth;
    const height = Math.max(1, window.innerHeight);
    const aspect = width / height;

    this.camera.aspect = aspect;
    const halfFovTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    this.cameraBaseZ = THREE.MathUtils.clamp(Math.max(10.6, 5.9 / (halfFovTan * 2 * aspect)), 10.6, 19.2);
    this.visibleHeight = 2 * this.cameraBaseZ * halfFovTan;

    // 精确补偿 lookAt Y 偏移，使桌面与移动端「2027」都在上半区开阔天际
    this.yearTargetY = aspect < 0.72 ? 0.35 + this.visibleHeight * 0.21 : 0.35 + this.visibleHeight * 0.265;
    this.yearBaseScale = aspect < 0.72 ? 0.96 : 0.96;
    this.envelopeBaseY = aspect < 0.72 ? this.visibleHeight * 0.05 : 0.36;

    const pr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(width, height, false);
    this.camera.updateProjectionMatrix();

    if (this.composer) {
      this.composer.setPixelRatio(pr);
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(width, height);
    }
    if (this.starMat) this.starMat.uniforms.uPixelRatio.value = pr;
    if (this.headMat) this.headMat.uniforms.uPixelRatio.value = pr;
    if (this.yearDustMat) this.yearDustMat.uniforms.uPixelRatio.value = pr;
  }

  updateFireworks(dt) {
    // 1. 升空彗尾火箭
    for (let i = 0; i < MAX_ROCKETS; i++) {
      const i6 = i * 6;
      if (i >= this.rockets.length) {
        this.rocketPos[i6] = this.rocketPos[i6 + 3] = 0;
        this.rocketPos[i6 + 1] = this.rocketPos[i6 + 4] = -999;
        this.rocketPos[i6 + 2] = this.rocketPos[i6 + 5] = 0;
        continue;
      }
      const r = this.rockets[i];
      r.px = r.x; r.py = r.y; r.pz = r.z;
      r.age += dt;
      r.vy -= r.g * dt;
      r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt;

      this.rocketPos[i6] = r.x;
      this.rocketPos[i6 + 1] = r.y;
      this.rocketPos[i6 + 2] = r.z;
      this.rocketPos[i6 + 3] = r.x - r.vx * 0.065;
      this.rocketPos[i6 + 4] = r.y - r.vy * 0.065;
      this.rocketPos[i6 + 5] = r.z - r.vz * 0.065;

      this.rocketCol[i6] = 1.4; this.rocketCol[i6 + 1] = 1.25; this.rocketCol[i6 + 2] = 0.85;
      this.rocketCol[i6 + 3] = 0.25; this.rocketCol[i6 + 4] = 0.14; this.rocketCol[i6 + 5] = 0.04;
    }
    for (let i = this.rockets.length - 1; i >= 0; i--) {
      const r = this.rockets[i];
      if (r.age >= r.dur) {
        this.rockets.splice(i, 1);
        this.explodeFirework(r.tx, r.ty, r.tz, r.type, r.palette, r.pan);
      }
    }
    this.rocketTrailGeo.attributes.position.needsUpdate = true;
    this.rocketTrailGeo.attributes.color.needsUpdate = true;

    // 2. 10 段丝绸拖尾火花
    const lPos = this.linePos;
    const lCol = this.lineCol;
    const hPos = this.headPos;
    const hCol = this.headCol;
    const hSize = this.headSize;
    const hAlpha = this.headAlpha;

    let segIdx = 0;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const s = this.sparks[i];
      if (!s.active) {
        hAlpha[i] = 0;
        hSize[i] = 0;
        for (let k = 0; k < TRAIL_LEN - 1; k++) {
          const o = (segIdx + k) * 6;
          lCol[o] = lCol[o + 1] = lCol[o + 2] = 0;
          lCol[o + 3] = lCol[o + 4] = lCol[o + 5] = 0;
        }
        segIdx += TRAIL_LEN - 1;
        continue;
      }

      s.age += dt;
      if (s.age >= s.life) {
        s.active = false;
        hAlpha[i] = 0;
        hSize[i] = 0;
        for (let k = 0; k < TRAIL_LEN - 1; k++) {
          const o = (segIdx + k) * 6;
          lCol[o] = lCol[o + 1] = lCol[o + 2] = 0;
          lCol[o + 3] = lCol[o + 4] = lCol[o + 5] = 0;
        }
        segIdx += TRAIL_LEN - 1;
        continue;
      }

      // 历史位移右移（保留 silky 长尾）
      for (let k = TRAIL_LEN - 1; k > 0; k--) {
        s.hx[k] = s.hx[k - 1];
        s.hy[k] = s.hy[k - 1];
        s.hz[k] = s.hz[k - 1];
      }
      const damp = Math.pow(s.drag, dt * 60);
      s.vx *= damp;
      s.vy = s.vy * damp - s.gravity * dt;
      s.vz *= damp;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.hx[0] = s.x; s.hy[0] = s.y; s.hz[0] = s.z;

      const t = s.age / s.life;
      let lifeFade = Math.pow(1 - t, 1.32);
      if (s.flicker && t > 0.52) {
        lifeFade *= 0.45 + 0.55 * Math.sin(s.age * 38 + i);
      }

      // 线段顶点颜色由 HDR 炽白金丝渐变到深琥珀/绯红消散
      for (let k = 0; k < TRAIL_LEN - 1; k++) {
        const o = (segIdx + k) * 6;
        lPos[o] = s.hx[k]; lPos[o + 1] = s.hy[k]; lPos[o + 2] = s.hz[k];
        lPos[o + 3] = s.hx[k + 1]; lPos[o + 4] = s.hy[k + 1]; lPos[o + 5] = s.hz[k + 1];

        const f0 = Math.pow(1 - k / (TRAIL_LEN - 1), 1.45) * lifeFade;
        const f1 = Math.pow(1 - (k + 1) / (TRAIL_LEN - 1), 1.45) * lifeFade;
        const u0 = k / (TRAIL_LEN - 1);
        const u1 = (k + 1) / (TRAIL_LEN - 1);

        const c0 = u0 < 0.14 ? s.headColor : s.midColor;
        const c1 = u1 < 0.45 ? s.midColor : s.tailColor;
        const boost0 = u0 < 0.14 ? 1.12 : 0.9;
        lCol[o] = c0.r * f0 * boost0; lCol[o + 1] = c0.g * f0 * boost0; lCol[o + 2] = c0.b * f0 * boost0;
        lCol[o + 3] = c1.r * f1 * 0.78; lCol[o + 4] = c1.g * f1 * 0.78; lCol[o + 5] = c1.b * f1 * 0.78;
      }

      const i3 = i * 3;
      hPos[i3] = s.x; hPos[i3 + 1] = s.y; hPos[i3 + 2] = s.z;
      hCol[i3] = s.midColor.r; hCol[i3 + 1] = s.midColor.g; hCol[i3 + 2] = s.midColor.b;
      hSize[i] = s.headSize * 0.82 * (1 - t * 0.45);
      hAlpha[i] = lifeFade * 0.8;

      segIdx += TRAIL_LEN - 1;
    }

    this.fwLines.geometry.attributes.position.needsUpdate = true;
    this.fwLines.geometry.attributes.color.needsUpdate = true;
    this.fwHeads.geometry.attributes.position.needsUpdate = true;
    this.fwHeads.geometry.attributes.aColor.needsUpdate = true;
    this.fwHeads.geometry.attributes.aSize.needsUpdate = true;
    this.fwHeads.geometry.attributes.aAlpha.needsUpdate = true;
  }

  animate(now) {
    this.rafId = requestAnimationFrame((t) => this.animate(t));
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    this.starMat.uniforms.uTime.value = this.elapsed;

    // 镜面海面实时波纹与烟花倒影衰减
    if (this.waterMat) {
      this.waterMat.uniforms.uTime.value = this.elapsed;
      const targetRev = this.state === 'envelope' ? 0.12 : 1.0;
      this.waterMat.uniforms.uReveal.value = THREE.MathUtils.lerp(this.waterMat.uniforms.uReveal.value, targetRev, dt * 2.4);
      this.waterMat.uniforms.uCenterGlow.value = this.yearFlashBoost;
      const powArr = this.waterMat.uniforms.uBurstPow.value;
      for (let i = 0; i < WATER_BURST_SLOTS; i++) {
        this.waterBursts[i].pow *= Math.pow(0.28, dt);
        powArr[i] = this.waterBursts[i].pow;
      }
    }

    // 缓慢优雅镜头漂移
    const camX = Math.sin(this.elapsed * 0.24) * (this.state === 'envelope' ? 0.38 : 0.62);
    const camY = 0.15 + Math.cos(this.elapsed * 0.18) * 0.14;
    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, camX, dt * 2.5);
    this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, camY, dt * 2.5);
    this.camera.position.z = THREE.MathUtils.lerp(this.camera.position.z, this.cameraBaseZ, dt * 3.0);
    this.camera.lookAt(0, this.state === 'envelope' ? this.envelopeBaseY * 0.35 : 0.35, 0);

    // 流动香槟高光
    this.movingSpecLight.position.x = Math.sin(this.elapsed * 0.65) * 4.8;
    this.movingSpecLight.position.y = 2.0 + Math.cos(this.elapsed * 0.48) * 1.4;

    for (const slot of this.flashLights) {
      if (slot.intensity > 0.1) {
        slot.intensity *= Math.pow(0.08, dt);
        slot.light.intensity = slot.intensity;
      } else {
        slot.intensity = 0;
        slot.light.intensity = 0;
      }
    }

    if (this.state === 'envelope') {
      this.envelopeGroup.position.y = this.envelopeBaseY + Math.sin(this.elapsed * 1.35) * 0.1;
      this.envelopeGroup.rotation.y = Math.sin(this.elapsed * 0.6) * 0.15;
      this.envelopeGroup.rotation.x = Math.cos(this.elapsed * 0.48) * 0.04 - 0.05;
    } else if (this.state === 'opening') {
      this.openProgress = Math.min(1, this.openProgress + dt * 1.15);
      const easeOut = 1 - Math.pow(1 - this.openProgress, 3);
      this.flapPivot.rotation.x = -Math.min(1, easeOut * 1.35) * Math.PI * 0.88;
      const lift = Math.max(0, (this.openProgress - 0.16) / 0.84);
      this.innerCard.position.y = -0.02 + lift * 1.98;
      this.innerCard.position.z = -0.03 + lift * 0.32;
      if (this.openProgress > 0.4) {
        const fade = (this.openProgress - 0.4) / 0.6;
        this.envelopeGroup.scale.setScalar(Math.max(0.01, 1 - fade * 0.92));
        this.envelopeGroup.position.y = this.envelopeBaseY + fade * 1.2;
        this.envelopeHalo.material.opacity = Math.max(0, 1 - fade);
      }
      if (this.openProgress > 0.24) {
        this.yearGroup.visible = true;
        this.revealProgress = Math.min(1, (this.openProgress - 0.24) / 0.76);
        const ye = 1 - Math.pow(1 - this.revealProgress, 3);
        const baseScale = this.yearBaseScale || 1.0;
        this.yearGroup.scale.setScalar(baseScale * (0.72 + ye * 0.28));
        this.yearGroup.position.y = this.yearTargetY - (1 - ye) * 0.7;
      }
    } else if (this.state === 'revealed') {
      this.envelopeGroup.visible = false;
      this.yearGroup.visible = true;
      const baseScale = this.yearBaseScale || 1.0;
      const targetY = this.pureSky ? 0.35 + this.visibleHeight * 0.06 : this.yearTargetY;
      this.yearGroup.position.y = THREE.MathUtils.lerp(this.yearGroup.position.y, targetY, dt * 3.4);
      this.yearGroup.position.x = THREE.MathUtils.lerp(this.yearGroup.position.x, 0, dt * 3.0);
      const targetScale = this.pureSky ? baseScale * 1.12 : baseScale;
      this.yearGroup.scale.setScalar(THREE.MathUtils.lerp(this.yearGroup.scale.x, targetScale, dt * 3.2));
      this.yearGroup.rotation.y = Math.sin(this.elapsed * 0.5) * 0.13;
      this.yearGroup.rotation.x = Math.cos(this.elapsed * 0.38) * 0.035;

      this.ambientTimer -= dt;
      if (this.ambientTimer <= 0) {
        this.ambientTimer = 2.6 + Math.random() * 1.3;
        this.launchRandomFirework();
      }
    }

    this.updateYear2027(dt);
    this.updateFireworks(dt);

    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose() {
    this.clearSalvoTimeouts();
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this.boundResize) window.removeEventListener('resize', this.boundResize);
    if (this.envTarget) this.envTarget.dispose();
    if (this.composer) this.composer.dispose();
    if (this.renderer) this.renderer.dispose();
  }
}
