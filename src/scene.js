import * as THREE from 'three';
import { FontLoader } from 'three/examples/jsm/loaders/FontLoader.js';
import { TextGeometry } from 'three/examples/jsm/geometries/TextGeometry.js';
import helvetikerBold from './assets/helvetiker_bold.typeface.json';

const MAX_PARTICLES = 6000;
const FIREWORK_PALETTES = [
  [0xffd97d, 0xfff3cc, 0xf5b947], // 香槟鎏金
  [0xff4d5a, 0xff9e7d, 0xffd27d], // 绯红暖金
  [0xff7a45, 0xffc857, 0xfff0c4], // 琥珀灯火
  [0xff6b8b, 0xffb38a, 0xffe4a0], // 珊瑚玫瑰金
  [0xffe8a8, 0xffae42, 0xe84855], // 红金交辉
];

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

function createWaxSealTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');

  // 绯红火漆底色与立体渐晕
  const bg = ctx.createRadialGradient(210, 190, 25, 256, 256, 260);
  bg.addColorStop(0.0, '#d9484f');
  bg.addColorStop(0.55, '#a8222a');
  bg.addColorStop(1.0, '#661117');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // 外圈烫金双环
  ctx.strokeStyle = 'rgba(255, 224, 152, 0.72)';
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.arc(256, 256, 206, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 232, 178, 0.42)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(256, 256, 184, 0, Math.PI * 2);
  ctx.stroke();

  // 中心烫金「福」字
  ctx.fillStyle = '#ffe7ae';
  ctx.shadowColor = 'rgba(40, 6, 8, 0.65)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  ctx.font = 'bold 232px "Songti SC", "Noto Serif SC", "STSong", "SimSun", serif';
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
  canvas.height = 360;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 512, 360);
  grad.addColorStop(0.0, '#fff2d0');
  grad.addColorStop(0.5, '#f6d48a');
  grad.addColorStop(1.0, '#dfab51');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 512, 360);

  // 精致暗金内框
  ctx.strokeStyle = 'rgba(138, 66, 26, 0.36)';
  ctx.lineWidth = 4;
  ctx.strokeRect(24, 24, 464, 312);

  ctx.strokeStyle = 'rgba(168, 38, 43, 0.28)';
  ctx.lineWidth = 2;
  ctx.strokeRect(36, 36, 440, 288);

  // 内页烫印字样
  ctx.fillStyle = '#8b2126';
  ctx.font = '600 66px "Songti SC", "Noto Serif SC", "STSong", "SimSun", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('二〇二七', 256, 148);

  ctx.fillStyle = '#6c3c13';
  ctx.font = '500 34px "Songti SC", "Noto Serif SC", "STSong", "SimSun", serif';
  ctx.fillText('岁岁平安 · 新春大吉', 256, 224);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * 2D Canvas 降级渲染（仅在浏览器不支持 WebGL 时启用）
 */
class FallbackFireworks2D {
  constructor(canvas, callbacks = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.callbacks = callbacks;
    this.state = 'envelope';
    this.pureSky = false;
    this.particles = [];
    this.stars = [];
    this.rafId = 0;
    this.lastTime = 0;
    this.ambientTimer = 1.6;
    this.resize();
    this.initStars();
    window.addEventListener('resize', () => this.resize());
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  initStars() {
    this.stars = [];
    for (let i = 0; i < 160; i++) {
      this.stars.push({
        x: Math.random(),
        y: Math.random(),
        r: 0.6 + Math.random() * 1.5,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  hitTestEnvelope() {
    return this.state === 'envelope';
  }

  openEnvelope() {
    this.state = 'revealed';
    this.triggerSalvo(5);
  }

  replayEnvelope() {
    this.state = 'envelope';
    this.pureSky = false;
    this.particles = [];
  }

  setPureSkyMode(enabled) {
    this.pureSky = Boolean(enabled);
  }

  launchFireworkAtScreen(clientX, clientY) {
    const pan = (clientX / Math.max(1, this.width)) * 2 - 1;
    const type = Math.floor(Math.random() * 4);
    const palette = FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];
    const count = type === 1 ? 72 : 56;
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.16;
      const speed = (1.4 + Math.random() * 2.8) * (type === 1 ? 0.9 : 1.15);
      const color = palette[Math.floor(Math.random() * palette.length)];
      this.particles.push({
        x: clientX,
        y: clientY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        life: 1.2 + Math.random() * 0.8,
        age: 0,
        color: `#${color.toString(16).padStart(6, '0')}`,
      });
    }
    this.callbacks.onBurst?.(type, pan);
  }

  triggerSalvo(count = 6) {
    for (let i = 0; i < count; i++) {
      window.setTimeout(() => {
        if (this.state !== 'revealed') return;
        const x = this.width * (0.18 + Math.random() * 0.64);
        const y = this.height * (0.14 + Math.random() * 0.34);
        this.launchFireworkAtScreen(x, y);
      }, i * 240);
    }
  }

  loop(now) {
    this.rafId = requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    const ctx = this.ctx;
    ctx.fillStyle = 'rgba(5, 9, 22, 0.24)';
    ctx.fillRect(0, 0, this.width, this.height);

    // 星空
    for (const s of this.stars) {
      const alpha = 0.35 + 0.45 * (0.5 + 0.5 * Math.sin(now * 0.0018 + s.phase));
      ctx.fillStyle = `rgba(255, 238, 200, ${alpha})`;
      ctx.beginPath();
      ctx.arc(s.x * this.width, s.y * this.height, s.r, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.state === 'revealed') {
      ctx.save();
      ctx.fillStyle = '#f5cb7a';
      ctx.font = `bold ${Math.min(110, this.width * 0.2)}px "Songti SC", serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('2027', this.width / 2, this.pureSky ? this.height * 0.44 : this.height * 0.26);
      ctx.restore();

      this.ambientTimer -= dt;
      if (this.ambientTimer <= 0) {
        this.ambientTimer = 2.6 + Math.random() * 1.4;
        this.launchFireworkAtScreen(
          this.width * (0.16 + Math.random() * 0.68),
          this.height * (0.12 + Math.random() * 0.34),
        );
      }
    } else {
      // 简约金色信封占位
      const ew = Math.min(260, this.width * 0.64);
      const eh = ew * 0.64;
      const ex = (this.width - ew) / 2;
      const ey = this.height * 0.42 - eh / 2;
      ctx.save();
      ctx.fillStyle = 'rgba(20, 32, 62, 0.88)';
      ctx.strokeStyle = 'rgba(245, 203, 122, 0.75)';
      ctx.lineWidth = 2;
      ctx.fillRect(ex, ey, ew, eh);
      ctx.strokeRect(ex, ey, ew, eh);
      ctx.beginPath();
      ctx.moveTo(ex, ey);
      ctx.lineTo(this.width / 2, ey + eh * 0.56);
      ctx.lineTo(ex + ew, ey);
      ctx.stroke();
      ctx.fillStyle = '#a8222a';
      ctx.beginPath();
      ctx.arc(this.width / 2, ey + eh * 0.52, 24, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffe7ae';
      ctx.font = 'bold 22px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('福', this.width / 2, ey + eh * 0.53);
      ctx.restore();
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt * 60;
      p.y += p.vy * dt * 60;
      p.vy += 0.045 * dt * 60;
      p.vx *= 0.985;
      const alpha = 1 - p.age / p.life;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

/**
 * Three.js 实时三维新年贺卡场景
 */
export class NewYearScene {
  constructor(canvas, fallbackCanvas, callbacks = {}) {
    this.canvas = canvas;
    this.fallbackCanvas = fallbackCanvas;
    this.callbacks = callbacks;
    this.isFallback = false;

    this.state = 'envelope'; // 'envelope' | 'opening' | 'revealed'
    this.pureSky = false;
    this.stateTime = 0;
    this.openProgress = 0;
    this.revealProgress = 0;
    this.ambientTimer = 1.6;
    this.salvoTimeouts = [];

    this.pointer = new THREE.Vector2();
    this.raycaster = new THREE.Raycaster();
    this.tmpColor = new THREE.Color();
    this.tmpVec = new THREE.Vector3();

    this.cameraBaseZ = 10.6;
    this.visibleHeight = 8.1;
    this.yearTargetY = 1.95;
    this.envelopeBaseY = 0.4;

    try {
      this.initThree();
    } catch {
      this.isFallback = true;
      this.canvas.hidden = true;
      this.fallbackCanvas.hidden = false;
      this.fallback = new FallbackFireworks2D(this.fallbackCanvas, callbacks);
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
    this.renderer.toneMappingExposure = 1.22;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x040712);

    this.camera = new THREE.PerspectiveCamera(
      42,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      140,
    );
    this.camera.position.set(0, 0, this.cameraBaseZ);

    // 程序化暖金/绯红棚拍环境贴图，让金属 2027 与磨砂玻璃信封呈现细腻流光
    this.buildEnvironmentMap();

    // 基础灯光（暖金主光 + 琥珀轮廓光，避免金属侧面泛紫蓝）
    this.ambientLight = new THREE.AmbientLight(0x4b3f36, 0.68);
    this.scene.add(this.ambientLight);

    this.keyLight = new THREE.DirectionalLight(0xffe7b8, 2.05);
    this.keyLight.position.set(4.5, 6.2, 8.5);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0xff9e4a, 1.05);
    this.rimLight.position.set(-6.0, -1.8, 4.8);
    this.scene.add(this.rimLight);

    this.movingSpecLight = new THREE.PointLight(0xffdca0, 8.2, 18, 1.6);
    this.movingSpecLight.position.set(0, 2.2, 4.6);
    this.scene.add(this.movingSpecLight);

    // 4 盏动态烟花点光源，照亮立体 2027 金属表面
    this.flashLights = [];
    for (let i = 0; i < 4; i++) {
      const light = new THREE.PointLight(0xffd27d, 0, 26, 1.35);
      light.position.set(0, 3, 2);
      this.scene.add(light);
      this.flashLights.push({ light, intensity: 0 });
    }
    this.flashCursor = 0;

    // 场景分层构建
    this.buildSkyDome();
    this.buildStarfield();
    this.buildStardust();
    this.buildEnvelope();
    this.buildYear2027();
    this.buildFireworkSystem();

    this.handleResize();
  }

  buildEnvironmentMap() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    pmrem.compileEquirectangularShader();

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x141016);

    const panels = [
      { pos: [0, 8, 6], rot: [Math.PI * 0.35, 0, 0], size: [18, 6], color: 0xffe6ad, intensity: 2.8 },
      { pos: [9, 2, 5], rot: [0, -Math.PI * 0.38, 0], size: [10, 10], color: 0xffc76e, intensity: 2.6 },
      { pos: [-9, -1, 4], rot: [0, Math.PI * 0.38, 0], size: [12, 8], color: 0xff8a3d, intensity: 1.9 },
      { pos: [0, -7, 4], rot: [-Math.PI * 0.4, 0, 0], size: [18, 7], color: 0xff9f50, intensity: 1.35 },
      { pos: [0, 3, -9], rot: [0, 0, 0], size: [20, 12], color: 0x2b1d14, intensity: 1.6 },
    ];

    panels.forEach((p) => {
      const mat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(p.color).multiplyScalar(p.intensity),
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(p.size[0], p.size[1]), mat);
      mesh.position.set(p.pos[0], p.pos[1], p.pos[2]);
      mesh.rotation.set(p.rot[0], p.rot[1], p.rot[2]);
      envScene.add(mesh);
    });

    this.envTarget = pmrem.fromScene(envScene, 0.035);
    this.scene.environment = this.envTarget.texture;
    pmrem.dispose();
  }

  buildSkyDome() {
    const geo = new THREE.SphereGeometry(68, 32, 24);
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        uTop: { value: new THREE.Color(0x030611) },
        uMid: { value: new THREE.Color(0x091229) },
        uHorizon: { value: new THREE.Color(0x1f1422) },
        uGlow: { value: new THREE.Color(0x3a201d) },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 uTop;
        uniform vec3 uMid;
        uniform vec3 uHorizon;
        uniform vec3 uGlow;
        varying vec3 vWorldDir;
        void main() {
          float h = clamp(vWorldDir.y * 0.5 + 0.5, 0.0, 1.0);
          vec3 col = mix(uHorizon, uMid, smoothstep(0.18, 0.56, h));
          col = mix(col, uTop, smoothstep(0.52, 0.96, h));
          float band = exp(-pow((vWorldDir.y + 0.22) * 3.6, 2.0));
          col += uGlow * band * 0.42;
          // 轻微银河斜带暖光
          float milky = exp(-pow((vWorldDir.y - vWorldDir.x * 0.42 - 0.14) * 3.8, 2.0));
          col += vec3(0.06, 0.08, 0.14) * milky * 0.55;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    this.skyDome = new THREE.Mesh(geo, mat);
    this.scene.add(this.skyDome);
  }

  buildStarfield() {
    const count = 2000;
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);

    const starPalette = [
      new THREE.Color(0xfff6e5),
      new THREE.Color(0xffe1a8),
      new THREE.Color(0xdce8ff),
      new THREE.Color(0xffcfa0),
    ];

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const inBand = Math.random() < 0.48;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(THREE.MathUtils.clamp(Math.random() * 2 - 1, -1, 1));
      const r = 24 + Math.random() * 34;

      let x = r * Math.sin(phi) * Math.cos(theta);
      let y = r * Math.cos(phi);
      let z = -Math.abs(r * Math.sin(phi) * Math.sin(theta)) - 6;

      if (inBand) {
        const u = (Math.random() - 0.5) * 56;
        const spread = (Math.random() + Math.random() - 1) * 8.5;
        x = u;
        y = u * 0.38 + spread + 1.5;
        z = -18 - Math.random() * 32;
      }

      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;

      const c = starPalette[Math.floor(Math.random() * starPalette.length)];
      const brightness = 0.65 + Math.random() * 0.5;
      colors[i3] = c.r * brightness;
      colors[i3 + 1] = c.g * brightness;
      colors[i3 + 2] = c.b * brightness;

      sizes[i] = inBand ? 1.2 + Math.random() * 2.8 : 1.0 + Math.random() * 3.4;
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
          float twinkle = 0.58 + 0.42 * sin(uTime * (1.2 + fract(aPhase * 3.17) * 1.8) + aPhase);
          vAlpha = twinkle;
          vColor = aColor;
          gl_PointSize = aSize * uPixelRatio * (28.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float glow = pow(1.0 - d * 2.0, 2.2);
          gl_FragColor = vec4(vColor, glow * vAlpha);
        }
      `,
    });

    this.starfield = new THREE.Points(geo, this.starMat);
    this.scene.add(this.starfield);
  }

  buildStardust() {
    const count = 170;
    const positions = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    this.dustMeta = [];

    for (let i = 0; i < count; i++) {
      const i3 = i * 3;
      const x = (Math.random() - 0.5) * 20;
      const y = (Math.random() - 0.5) * 12;
      const z = -6 + Math.random() * 10;
      positions[i3] = x;
      positions[i3 + 1] = y;
      positions[i3 + 2] = z;
      sizes[i] = 2.6 + Math.random() * 5.2;
      phases[i] = Math.random() * Math.PI * 2;
      this.dustMeta.push({
        baseX: x,
        speedY: 0.14 + Math.random() * 0.24,
        swayAmp: 0.22 + Math.random() * 0.38,
        phase: phases[i],
      });
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));

    this.dustMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: `
        attribute float aSize;
        attribute float aPhase;
        uniform float uTime;
        uniform float uPixelRatio;
        varying float vAlpha;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vAlpha = 0.24 + 0.3 * (0.5 + 0.5 * sin(uTime * 1.4 + aPhase));
          gl_PointSize = aSize * uPixelRatio * (18.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        void main() {
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float glow = pow(1.0 - d * 2.0, 2.4);
          gl_FragColor = vec4(1.0, 0.84, 0.52, glow * 0.45);
        }
      `,
    });

    this.stardust = new THREE.Points(geo, this.dustMat);
    this.scene.add(this.stardust);
  }

  buildEnvelope() {
    this.envelopeGroup = new THREE.Group();
    const W = 4.2;
    const H = 2.66;
    const hw = W / 2;
    const hh = H / 2;

    // 磨砂玻璃信封材质
    const glassBackMat = new THREE.MeshPhysicalMaterial({
      color: 0x162444,
      metalness: 0.16,
      roughness: 0.26,
      transmission: 0.22,
      thickness: 0.4,
      clearcoat: 1.0,
      clearcoatRoughness: 0.14,
      transparent: true,
      opacity: 0.88,
      emissive: 0x0b152c,
      emissiveIntensity: 0.45,
      side: THREE.DoubleSide,
    });

    const glassFrontMat = new THREE.MeshPhysicalMaterial({
      color: 0x1b2c52,
      metalness: 0.22,
      roughness: 0.22,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      transparent: true,
      opacity: 0.82,
      emissive: 0x101d3b,
      emissiveIntensity: 0.42,
      side: THREE.DoubleSide,
    });

    const goldTrimMat = new THREE.MeshStandardMaterial({
      color: 0xf7cf7c,
      metalness: 0.94,
      roughness: 0.18,
      emissive: 0x4b2f0b,
      emissiveIntensity: 0.35,
    });

    // 背板
    const backBody = new THREE.Mesh(new THREE.BoxGeometry(W, H, 0.08), glassBackMat);
    backBody.position.z = -0.14;
    this.envelopeGroup.add(backBody);

    // 内部金色贺卡页（拆封时缓缓升起）
    const innerTex = createInnerCardTexture();
    const innerMat = new THREE.MeshStandardMaterial({
      map: innerTex,
      roughness: 0.36,
      metalness: 0.22,
      emissive: 0x5c360c,
      emissiveIntensity: 0.32,
    });
    this.innerCard = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, H * 0.82, 0.045), innerMat);
    this.innerCard.position.set(0, -0.02, -0.02);
    this.envelopeGroup.add(this.innerCard);

    // 前置三片三角折页（左、右、底）
    const leftShape = new THREE.Shape();
    leftShape.moveTo(-hw, hh);
    leftShape.lineTo(0, -0.04);
    leftShape.lineTo(-hw, -hh);
    leftShape.closePath();
    const leftFlap = new THREE.Mesh(new THREE.ShapeGeometry(leftShape), glassFrontMat);
    leftFlap.position.z = 0.07;
    this.envelopeGroup.add(leftFlap);

    const rightShape = new THREE.Shape();
    rightShape.moveTo(hw, hh);
    rightShape.lineTo(0, -0.04);
    rightShape.lineTo(hw, -hh);
    rightShape.closePath();
    const rightFlap = new THREE.Mesh(new THREE.ShapeGeometry(rightShape), glassFrontMat);
    rightFlap.position.z = 0.075;
    this.envelopeGroup.add(rightFlap);

    const bottomShape = new THREE.Shape();
    bottomShape.moveTo(-hw, -hh);
    bottomShape.lineTo(0, 0.16);
    bottomShape.lineTo(hw, -hh);
    bottomShape.closePath();
    const bottomFlap = new THREE.Mesh(new THREE.ShapeGeometry(bottomShape), glassFrontMat);
    bottomFlap.position.z = 0.095;
    this.envelopeGroup.add(bottomFlap);

    // 香槟鎏金边框线条与折痕金线
    const addEdge = (a, b, radius = 0.026) => {
      const start = new THREE.Vector3(...a);
      const end = new THREE.Vector3(...b);
      const diff = new THREE.Vector3().subVectors(end, start);
      const len = diff.length();
      const cyl = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, len, 10), goldTrimMat);
      cyl.position.copy(start).addScaledVector(diff, 0.5);
      cyl.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), diff.normalize());
      return cyl;
    };

    // 四周外框金线
    this.envelopeGroup.add(addEdge([-hw, hh, 0.1], [hw, hh, 0.1], 0.028));
    this.envelopeGroup.add(addEdge([-hw, -hh, 0.1], [hw, -hh, 0.1], 0.028));
    this.envelopeGroup.add(addEdge([-hw, -hh, 0.1], [-hw, hh, 0.1], 0.028));
    this.envelopeGroup.add(addEdge([hw, -hh, 0.1], [hw, hh, 0.1], 0.028));

    // 底折页金线
    this.envelopeGroup.add(addEdge([-hw, -hh, 0.115], [0, 0.16, 0.115], 0.02));
    this.envelopeGroup.add(addEdge([hw, -hh, 0.115], [0, 0.16, 0.115], 0.02));

    // 上翻盖铰链枢轴（位于信封顶边）
    this.flapPivot = new THREE.Group();
    this.flapPivot.position.set(0, hh, 0.11);

    const topShape = new THREE.Shape();
    topShape.moveTo(-hw, 0);
    topShape.lineTo(hw, 0);
    topShape.lineTo(0, -1.62);
    topShape.closePath();

    const topFlapMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d2e54,
      metalness: 0.18,
      roughness: 0.34,
      clearcoat: 0.65,
      clearcoatRoughness: 0.28,
      transparent: true,
      opacity: 0.92,
      emissive: 0x121d38,
      emissiveIntensity: 0.42,
      side: THREE.DoubleSide,
    });
    const topFlap = new THREE.Mesh(new THREE.ShapeGeometry(topShape), topFlapMat);
    topFlap.position.z = 0.02;
    this.flapPivot.add(topFlap);

    // 翻盖双侧金边
    this.flapPivot.add(addEdge([-hw, 0, 0.032], [0, -1.62, 0.032], 0.022));
    this.flapPivot.add(addEdge([hw, 0, 0.032], [0, -1.62, 0.032], 0.022));

    // 3D 绯红烫金火漆印章「福」
    this.sealGroup = new THREE.Group();
    this.sealGroup.position.set(0, -1.5, 0.085);

    const sealTex = createWaxSealTexture();
    const sealSideMat = new THREE.MeshStandardMaterial({
      color: 0x8f1c23,
      metalness: 0.24,
      roughness: 0.42,
      emissive: 0x2a0508,
      emissiveIntensity: 0.3,
    });
    const sealFaceMat = new THREE.MeshStandardMaterial({
      map: sealTex,
      metalness: 0.32,
      roughness: 0.34,
      emissive: 0x3b0b0d,
      emissiveIntensity: 0.36,
    });

    const sealDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(0.42, 0.46, 0.11, 36),
      sealSideMat,
    );
    sealDisc.rotation.x = Math.PI / 2;
    this.sealGroup.add(sealDisc);

    // 正面独立圆片承载「福」字纹理，确保朝向永远端正不倒置
    const sealFrontFace = new THREE.Mesh(new THREE.CircleGeometry(0.415, 36), sealFaceMat);
    sealFrontFace.position.z = 0.058;
    this.sealGroup.add(sealFrontFace);

    const sealRim = new THREE.Mesh(new THREE.TorusGeometry(0.43, 0.036, 14, 48), goldTrimMat);
    sealRim.position.z = 0.04;
    this.sealGroup.add(sealRim);

    this.flapPivot.add(this.sealGroup);
    this.envelopeGroup.add(this.flapPivot);

    // 信封背后柔和香槟金背光晕
    const haloTex = createSoftGlowTexture(
      'rgba(255, 224, 152, 0.52)',
      'rgba(217, 130, 68, 0.22)',
      'rgba(182, 45, 51, 0.06)',
    );
    this.envelopeHalo = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: haloTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.envelopeHalo.scale.set(8.6, 6.2, 1);
    this.envelopeHalo.position.set(0, 0, -0.75);
    this.envelopeGroup.add(this.envelopeHalo);

    // 点击命中盒
    const hitGeo = new THREE.BoxGeometry(W + 0.4, H + 0.4, 0.6);
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });
    this.envelopeHitBox = new THREE.Mesh(hitGeo, hitMat);
    this.envelopeGroup.add(this.envelopeHitBox);

    this.envelopeGroup.position.set(0, this.envelopeBaseY, 0);
    this.scene.add(this.envelopeGroup);
  }

  buildYear2027() {
    this.yearGroup = new THREE.Group();
    this.yearGroup.visible = false;

    const font = new FontLoader().parse(helvetikerBold);
    const textGeo = new TextGeometry('2027', {
      font,
      size: 1.55,
      depth: 0.42,
      curveSegments: 18,
      bevelEnabled: true,
      bevelThickness: 0.075,
      bevelSize: 0.05,
      bevelSegments: 5,
    });

    textGeo.computeBoundingBox();
    const box = textGeo.boundingBox;
    const center = new THREE.Vector3();
    box.getCenter(center);
    textGeo.translate(-center.x, -center.y, -center.z);

    // 归一化宽度，适配桌面与手机竖屏
    const width = Math.max(0.01, box.max.x - box.min.x);
    const scaleNorm = 4.6 / width;
    textGeo.scale(scaleNorm, scaleNorm, scaleNorm);
    textGeo.computeVertexNormals();

    this.yearMaterial = new THREE.MeshPhysicalMaterial({
      color: 0xf7cf7c,
      metalness: 0.92,
      roughness: 0.17,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
      emissive: 0x52310b,
      emissiveIntensity: 0.42,
      envMapIntensity: 1.75,
    });

    this.yearMesh = new THREE.Mesh(textGeo, this.yearMaterial);
    this.yearGroup.add(this.yearMesh);

    // 柔和香槟背光辉光，让金属字体在深蓝夜空中更加立体通透
    const glowTex = createSoftGlowTexture(
      'rgba(255, 224, 148, 0.42)',
      'rgba(245, 162, 66, 0.16)',
      'rgba(200, 62, 58, 0.04)',
    );
    this.yearGlow = new THREE.Sprite(
      new THREE.SpriteMaterial({
        map: glowTex,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        opacity: 0.85,
      }),
    );
    this.yearGlow.scale.set(9.2, 4.4, 1);
    this.yearGlow.position.set(0, 0, -0.65);
    this.yearGroup.add(this.yearGlow);

    this.yearGroup.position.set(0, this.yearTargetY, -0.35);
    this.scene.add(this.yearGroup);
  }

  buildFireworkSystem() {
    this.fwPositions = new Float32Array(MAX_PARTICLES * 3);
    this.fwColors = new Float32Array(MAX_PARTICLES * 3);
    this.fwSizes = new Float32Array(MAX_PARTICLES);
    this.fwAlphas = new Float32Array(MAX_PARTICLES);

    this.particles = new Array(MAX_PARTICLES);
    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles[i] = {
        active: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        r: 1,
        g: 1,
        b: 1,
        size: 0,
        age: 0,
        life: 1,
        gravity: 2.2,
        drag: 0.985,
        flicker: false,
        isRocket: false,
        targetX: 0,
        targetY: 0,
        targetZ: 0,
        shellType: 0,
        palette: FIREWORK_PALETTES[0],
        trailTimer: 0,
        pan: 0,
      };
    }
    this.poolCursor = 0;

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.fwPositions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.fwColors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.fwSizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.fwAlphas, 1));

    this.fwMaterial = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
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
          gl_PointSize = aSize * uPixelRatio * (38.0 / max(1.0, -mv.z));
          gl_Position = projectionMatrix * mv;
        }
      `,
      fragmentShader: `
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.002) discard;
          float d = length(gl_PointCoord - vec2(0.5));
          if (d > 0.5) discard;
          float core = smoothstep(0.28, 0.0, d);
          float halo = pow(1.0 - d * 2.0, 2.25);
          vec3 col = mix(vColor, vec3(1.0, 0.97, 0.88), core * 0.65);
          gl_FragColor = vec4(col, halo * vAlpha);
        }
      `,
    });

    this.fwPoints = new THREE.Points(geo, this.fwMaterial);
    this.fwPoints.frustumCulled = false;
    this.scene.add(this.fwPoints);
  }

  allocParticle() {
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const idx = (this.poolCursor + i) % MAX_PARTICLES;
      if (!this.particles[idx].active) {
        this.poolCursor = (idx + 1) % MAX_PARTICLES;
        return this.particles[idx];
      }
    }
    const idx = this.poolCursor;
    this.poolCursor = (this.poolCursor + 1) % MAX_PARTICLES;
    return this.particles[idx];
  }

  spawnFlashLight(x, y, z, colorHex, power = 48) {
    const slot = this.flashLights[this.flashCursor];
    this.flashCursor = (this.flashCursor + 1) % this.flashLights.length;
    slot.light.position.set(x, y, z + 1.8);
    slot.light.color.setHex(colorHex);
    slot.intensity = power;
    slot.light.intensity = power;
  }

  launchFireworkAtWorld(targetX, targetY, targetZ, options = {}) {
    const pan = THREE.MathUtils.clamp(targetX / 6.5, -0.85, 0.85);
    const shellType =
      typeof options.type === 'number' ? options.type : Math.floor(Math.random() * 4);
    const palette =
      options.palette || FIREWORK_PALETTES[Math.floor(Math.random() * FIREWORK_PALETTES.length)];

    if (options.instant) {
      this.explodeFirework(targetX, targetY, targetZ, shellType, palette, pan);
      return;
    }

    const p = this.allocParticle();
    const startX = targetX * 0.62 + (Math.random() - 0.5) * 2.2;
    const startY = -this.visibleHeight * 0.56 - 0.6;
    const startZ = targetZ + (Math.random() - 0.5) * 1.2;
    const flightTime = 0.42 + Math.random() * 0.18;
    const g = 5.2;

    p.active = true;
    p.isRocket = true;
    p.x = startX;
    p.y = startY;
    p.z = startZ;
    p.vx = (targetX - startX) / flightTime;
    p.vy = (targetY - startY + 0.5 * g * flightTime * flightTime) / flightTime;
    p.vz = (targetZ - startZ) / flightTime;
    p.r = 1.0;
    p.g = 0.88;
    p.b = 0.58;
    p.size = 5.4;
    p.age = 0;
    p.life = flightTime;
    p.gravity = g;
    p.drag = 1.0;
    p.flicker = false;
    p.shellType = shellType;
    p.palette = palette;
    p.targetX = targetX;
    p.targetY = targetY;
    p.targetZ = targetZ;
    p.trailTimer = 0;
    p.pan = pan;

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
    const targetZ = -2.2 + (Math.random() - 0.5) * 2.4;
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -targetZ);
    const hit = new THREE.Vector3();
    this.raycaster.ray.intersectPlane(plane, hit);

    if (hit) {
      const clampedX = THREE.MathUtils.clamp(hit.x, -8.5, 8.5);
      const clampedY = THREE.MathUtils.clamp(hit.y, -this.visibleHeight * 0.25, this.visibleHeight * 0.48);
      this.launchFireworkAtWorld(clampedX, clampedY, targetZ, { instant });
    }
  }

  launchRandomFirework() {
    const spreadX = Math.min(6.4, this.visibleHeight * this.camera.aspect * 0.36);
    const x = (Math.random() - 0.5) * 2 * spreadX;
    const minY = this.pureSky ? -this.visibleHeight * 0.14 : this.visibleHeight * 0.08;
    const maxY = this.visibleHeight * 0.42;
    const y = THREE.MathUtils.lerp(minY, maxY, Math.random());
    const z = -2.8 + (Math.random() - 0.5) * 2.6;
    this.launchFireworkAtWorld(x, y, z);
  }

  explodeFirework(cx, cy, cz, type, palette, pan = 0) {
    this.callbacks.onBurst?.(type, pan);
    this.spawnFlashLight(cx, cy, cz, palette[0], type === 1 ? 56 : 44);

    // 中心瞬闪亮点
    const core = this.allocParticle();
    core.active = true;
    core.isRocket = false;
    core.x = cx;
    core.y = cy;
    core.z = cz;
    core.vx = 0;
    core.vy = 0;
    core.vz = 0;
    core.r = 1.0;
    core.g = 0.96;
    core.b = 0.85;
    core.size = 18;
    core.age = 0;
    core.life = 0.26;
    core.gravity = 0;
    core.drag = 1;
    core.flicker = false;

    if (type === 0) {
      // 菊花球型礼花：均匀 3D 球面 + 闪烁尾尖
      const count = 165;
      const goldenAngle = Math.PI * (3 - Math.sqrt(5));
      for (let i = 0; i < count; i++) {
        const y = 1 - (i / (count - 1)) * 2;
        const rad = Math.sqrt(Math.max(0, 1 - y * y));
        const theta = goldenAngle * i + (Math.random() - 0.5) * 0.15;
        const speed = (3.4 + Math.random() * 1.45) * (0.9 + Math.random() * 0.22);
        const colHex = palette[i % 3 === 0 ? 1 : 0];
        this.spawnSpark(
          cx,
          cy,
          cz,
          Math.cos(theta) * rad * speed,
          y * speed,
          Math.sin(theta) * rad * speed,
          colHex,
          4.1 + Math.random() * 1.6,
          1.35 + Math.random() * 0.65,
          2.05,
          0.968,
          true,
        );
      }
    } else if (type === 1) {
      // 垂柳金丝：长尾重坠香槟金瀑
      const count = 190;
      for (let i = 0; i < count; i++) {
        const u = Math.random();
        const v = Math.random();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const speed = 2.6 + Math.random() * 2.2;
        const colHex = i % 4 === 0 ? 0xfff0c2 : palette[0];
        this.spawnSpark(
          cx,
          cy,
          cz,
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.cos(phi) * speed * 0.85 + 0.65,
          Math.sin(phi) * Math.sin(theta) * speed,
          colHex,
          3.8 + Math.random() * 1.8,
          2.1 + Math.random() * 0.85,
          2.75,
          0.955,
          true,
        );
      }
    } else if (type === 2) {
      // 双重星环：倾斜 3D 鎏金星环 + 绯红内核
      const tiltX = (Math.random() - 0.5) * 0.7;
      const tiltZ = (Math.random() - 0.5) * 0.65;
      const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(tiltX, 0, tiltZ));
      const ringCount = 96;
      for (let i = 0; i < ringCount; i++) {
        const angle = (i / ringCount) * Math.PI * 2;
        this.tmpVec.set(Math.cos(angle) * 4.3, Math.sin(angle) * 4.3, 0).applyQuaternion(q);
        this.spawnSpark(
          cx,
          cy,
          cz,
          this.tmpVec.x,
          this.tmpVec.y,
          this.tmpVec.z,
          palette[0],
          4.4,
          1.4 + Math.random() * 0.35,
          1.6,
          0.968,
          true,
        );
      }
      const coreCount = 72;
      for (let i = 0; i < coreCount; i++) {
        const u = Math.random();
        const v = Math.random();
        const theta = u * Math.PI * 2;
        const phi = Math.acos(2 * v - 1);
        const speed = 1.65 + Math.random() * 1.15;
        this.spawnSpark(
          cx,
          cy,
          cz,
          Math.sin(phi) * Math.cos(theta) * speed,
          Math.cos(phi) * speed,
          Math.sin(phi) * Math.sin(theta) * speed,
          palette[2],
          3.9,
          1.15 + Math.random() * 0.35,
          1.8,
          0.965,
          false,
        );
      }
    } else {
      // 牡丹叠彩：双层绯红玫瑰与暖金花心
      const layers = [
        { count: 105, speed: 3.85, color: palette[0], size: 4.5, life: 1.55 },
        { count: 78, speed: 2.35, color: palette[2], size: 3.9, life: 1.25 },
      ];
      layers.forEach((layer) => {
        for (let i = 0; i < layer.count; i++) {
          const u = Math.random();
          const v = Math.random();
          const theta = u * Math.PI * 2;
          const phi = Math.acos(2 * v - 1);
          const sp = layer.speed * (0.76 + Math.random() * 0.42);
          this.spawnSpark(
            cx,
            cy,
            cz,
            Math.sin(phi) * Math.cos(theta) * sp,
            Math.cos(phi) * sp,
            Math.sin(phi) * Math.sin(theta) * sp,
            layer.color,
            layer.size,
            layer.life + (Math.random() - 0.5) * 0.35,
            2.15,
            0.964,
            true,
          );
        }
      });
    }
  }

  spawnSpark(x, y, z, vx, vy, vz, colorHex, size, life, gravity, drag, flicker) {
    const p = this.allocParticle();
    this.tmpColor.setHex(colorHex);
    p.active = true;
    p.isRocket = false;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = vx;
    p.vy = vy;
    p.vz = vz;
    p.r = this.tmpColor.r;
    p.g = this.tmpColor.g;
    p.b = this.tmpColor.b;
    p.size = size;
    p.age = 0;
    p.life = life;
    p.gravity = gravity;
    p.drag = drag;
    p.flicker = flicker;
    p.trailTimer = 0;
  }

  clearSalvoTimeouts() {
    this.salvoTimeouts.forEach((id) => window.clearTimeout(id));
    this.salvoTimeouts = [];
  }

  triggerSalvo(count = 6) {
    if (this.isFallback) {
      this.fallback.triggerSalvo(count);
      return;
    }

    const spreadX = Math.min(6.2, this.visibleHeight * this.camera.aspect * 0.38);
    for (let i = 0; i < count; i++) {
      const id = window.setTimeout(() => {
        if (this.state === 'envelope') return;
        const frac = count > 1 ? i / (count - 1) : 0.5;
        const x = (frac - 0.5) * 2 * spreadX * 0.9 + (Math.random() - 0.5) * 1.1;
        const minY = this.pureSky ? 0.0 : this.visibleHeight * 0.1;
        const maxY = this.visibleHeight * 0.42;
        const y = THREE.MathUtils.lerp(minY, maxY, Math.random());
        const z = -2.6 + (Math.random() - 0.5) * 2.2;
        this.launchFireworkAtWorld(x, y, z, {
          type: i % 4,
          palette: FIREWORK_PALETTES[i % FIREWORK_PALETTES.length],
        });
      }, i * 210);
      this.salvoTimeouts.push(id);
    }
  }

  hitTestEnvelope(clientX, clientY) {
    if (this.isFallback) return this.fallback.hitTestEnvelope(clientX, clientY);
    if (this.state !== 'envelope' || !this.envelopeHitBox) return false;

    const rect = this.canvas.getBoundingClientRect();
    this.pointer.x = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    this.pointer.y = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObject(this.envelopeHitBox, false);
    return hits.length > 0;
  }

  openEnvelope() {
    if (this.isFallback) {
      this.fallback.openEnvelope();
      return;
    }
    if (this.state !== 'envelope') return;

    this.state = 'opening';
    this.stateTime = 0;
    this.openProgress = 0;
    this.revealProgress = 0;
    this.clearSalvoTimeouts();

    // 拆封瞬间绽放首波庆典烟花（含即时礼花，确保开屏即见璀璨绽放）
    const id0 = window.setTimeout(() => {
      if (this.state === 'envelope') return;
      const spread = Math.min(4.6, this.visibleHeight * this.camera.aspect * 0.34);
      this.launchFireworkAtWorld(-spread * 0.72, this.yearTargetY + 0.1, -2.6, {
        type: 0,
        palette: FIREWORK_PALETTES[1],
        instant: true,
      });
      this.launchFireworkAtWorld(spread * 0.72, this.yearTargetY + 0.35, -2.4, {
        type: 2,
        palette: FIREWORK_PALETTES[0],
        instant: true,
      });
    }, 420);
    const id1 = window.setTimeout(() => this.triggerSalvo(5), 560);
    const id2 = window.setTimeout(() => {
      this.state = 'revealed';
      this.ambientTimer = 2.4;
      this.callbacks.onRevealed?.();
    }, 920);
    this.salvoTimeouts.push(id0, id1, id2);
  }

  replayEnvelope() {
    if (this.isFallback) {
      this.fallback.replayEnvelope();
      return;
    }
    this.clearSalvoTimeouts();
    this.state = 'envelope';
    this.pureSky = false;
    this.stateTime = 0;
    this.openProgress = 0;
    this.revealProgress = 0;

    this.envelopeGroup.visible = true;
    this.envelopeGroup.scale.setScalar(1);
    this.envelopeGroup.position.set(0, this.envelopeBaseY, 0);
    this.envelopeGroup.rotation.set(0, 0, 0);
    this.flapPivot.rotation.x = 0;
    this.innerCard.position.set(0, -0.02, -0.02);
    this.envelopeHalo.material.opacity = 1;

    this.yearGroup.visible = false;
    this.yearGroup.scale.setScalar(0.72);
    this.yearGroup.position.set(0, this.yearTargetY, -0.35);
  }

  setPureSkyMode(enabled) {
    this.pureSky = Boolean(enabled);
    if (this.isFallback) {
      this.fallback.setPureSkyMode(enabled);
    }
  }

  handleResize() {
    if (this.isFallback) return;
    const width = window.innerWidth;
    const height = Math.max(1, window.innerHeight);
    const aspect = width / height;

    this.camera.aspect = aspect;
    const halfFovTan = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    // 确保窄屏手机（如 390×844）能完整容纳 3D 信封与立体 2027，且留出舒适边距
    this.cameraBaseZ = THREE.MathUtils.clamp(
      Math.max(10.5, 5.8 / (halfFovTan * 2 * aspect)),
      10.5,
      19.2,
    );
    this.visibleHeight = 2 * this.cameraBaseZ * halfFovTan;

    // 补偿 camera.lookAt(0, 0.45, 0) 的偏移，确保桌面与移动端 3D "2027" 均与下方祝福卡保留充足夜空呼吸感
    this.yearTargetY =
      aspect < 0.72
        ? 0.45 + this.visibleHeight * 0.195
        : 0.45 + this.visibleHeight * 0.28;
    this.yearBaseScale = aspect < 0.72 ? 1.0 : 0.92;
    this.envelopeBaseY = aspect < 0.72 ? this.visibleHeight * 0.055 : 0.42;

    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.camera.updateProjectionMatrix();

    const pr = Math.min(window.devicePixelRatio || 1, 2);
    if (this.starMat) this.starMat.uniforms.uPixelRatio.value = pr;
    if (this.dustMat) this.dustMat.uniforms.uPixelRatio.value = pr;
    if (this.fwMaterial) this.fwMaterial.uniforms.uPixelRatio.value = pr;
  }

  updateParticles(dt) {
    const posArr = this.fwPositions;
    const colArr = this.fwColors;
    const sizeArr = this.fwSizes;
    const alphaArr = this.fwAlphas;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) {
        alphaArr[i] = 0;
        sizeArr[i] = 0;
        continue;
      }

      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        if (p.isRocket) {
          this.explodeFirework(p.targetX, p.targetY, p.targetZ, p.shellType, p.palette, p.pan);
        }
        alphaArr[i] = 0;
        sizeArr[i] = 0;
        continue;
      }

      const damping = Math.pow(p.drag, dt * 60);
      p.vx *= damping;
      p.vy = p.vy * damping - p.gravity * dt;
      p.vz *= damping;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      const t = p.age / p.life;

      // 升空火箭或长尾垂柳火花产生细腻尾迹
      if (p.isRocket) {
        p.trailTimer += dt;
        if (p.trailTimer >= 0.016) {
          p.trailTimer = 0;
          this.spawnSpark(
            p.x + (Math.random() - 0.5) * 0.06,
            p.y + (Math.random() - 0.5) * 0.06,
            p.z,
            (Math.random() - 0.5) * 0.35,
            -0.6 - Math.random() * 0.4,
            (Math.random() - 0.5) * 0.25,
            0xffd97d,
            2.6,
            0.26,
            0.8,
            0.94,
            false,
          );
        }
      } else if (p.flicker && t < 0.72 && Math.random() < dt * 4.5) {
        const tr = this.allocParticle();
        tr.active = true;
        tr.isRocket = false;
        tr.x = p.x;
        tr.y = p.y;
        tr.z = p.z;
        tr.vx = p.vx * 0.08;
        tr.vy = p.vy * 0.08;
        tr.vz = p.vz * 0.08;
        tr.r = p.r;
        tr.g = p.g;
        tr.b = p.b;
        tr.size = p.size * 0.48;
        tr.age = 0;
        tr.life = 0.22;
        tr.gravity = 0.45;
        tr.drag = 0.92;
        tr.flicker = false;
      }

      const i3 = i * 3;
      posArr[i3] = p.x;
      posArr[i3 + 1] = p.y;
      posArr[i3 + 2] = p.z;

      colArr[i3] = p.r;
      colArr[i3 + 1] = p.g;
      colArr[i3 + 2] = p.b;

      let alpha = p.isRocket ? 1.0 : Math.pow(1 - t, 1.38);
      if (p.flicker && t > 0.42) {
        alpha *= 0.6 + 0.4 * Math.sin(p.age * 36 + i);
      }
      alphaArr[i] = Math.max(0, alpha);
      sizeArr[i] = p.isRocket ? p.size : p.size * (1 - t * 0.35);
    }

    const geo = this.fwPoints.geometry;
    geo.attributes.position.needsUpdate = true;
    geo.attributes.aColor.needsUpdate = true;
    geo.attributes.aSize.needsUpdate = true;
    geo.attributes.aAlpha.needsUpdate = true;
  }

  animate(now) {
    this.rafId = requestAnimationFrame((t) => this.animate(t));
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;
    this.stateTime += dt;

    // 星空与金尘动画
    this.starMat.uniforms.uTime.value = this.elapsed;
    this.dustMat.uniforms.uTime.value = this.elapsed;
    const dustPos = this.stardust.geometry.attributes.position.array;
    for (let i = 0; i < this.dustMeta.length; i++) {
      const m = this.dustMeta[i];
      const i3 = i * 3;
      dustPos[i3] = m.baseX + Math.sin(this.elapsed * 0.45 + m.phase) * m.swayAmp;
      dustPos[i3 + 1] += m.speedY * dt;
      if (dustPos[i3 + 1] > 6.5) dustPos[i3 + 1] = -6.5;
    }
    this.stardust.geometry.attributes.position.needsUpdate = true;

    // 镜头优雅自动漂移（无拖拽旋转，把滑动留给放烟花）
    const driftAmpX = this.state === 'envelope' ? 0.42 : 0.72;
    const driftAmpY = this.state === 'envelope' ? 0.16 : 0.24;
    const camX = Math.sin(this.elapsed * 0.28) * driftAmpX;
    const camY = Math.cos(this.elapsed * 0.21) * driftAmpY;
    this.camera.position.x = THREE.MathUtils.lerp(this.camera.position.x, camX, dt * 2.5);
    this.camera.position.y = THREE.MathUtils.lerp(this.camera.position.y, camY, dt * 2.5);
    this.camera.position.z = THREE.MathUtils.lerp(this.camera.position.z, this.cameraBaseZ, dt * 3.0);
    this.camera.lookAt(0, this.state === 'envelope' ? this.envelopeBaseY * 0.4 : 0.45, 0);

    // 流动高光灯，给金属 2027 与玻璃信封带来细腻反光
    this.movingSpecLight.position.x = Math.sin(this.elapsed * 0.75) * 4.6;
    this.movingSpecLight.position.y = 2.0 + Math.cos(this.elapsed * 0.55) * 1.4;

    // 烟花闪光灯衰减
    for (const slot of this.flashLights) {
      if (slot.intensity > 0.1) {
        slot.intensity *= Math.pow(0.08, dt);
        slot.light.intensity = slot.intensity;
      } else {
        slot.intensity = 0;
        slot.light.intensity = 0;
      }
    }

    // 状态动画
    if (this.state === 'envelope') {
      this.envelopeGroup.position.y = this.envelopeBaseY + Math.sin(this.elapsed * 1.45) * 0.12;
      this.envelopeGroup.rotation.y = Math.sin(this.elapsed * 0.65) * 0.16;
      this.envelopeGroup.rotation.x = Math.cos(this.elapsed * 0.52) * 0.045 - 0.06;
    } else if (this.state === 'opening') {
      this.openProgress = Math.min(1, this.openProgress + dt * 1.18);
      const easeOut = 1 - Math.pow(1 - this.openProgress, 3);
      // 翻盖向上打开
      this.flapPivot.rotation.x = -Math.min(1, easeOut * 1.35) * Math.PI * 0.88;
      // 内部金页抽出上浮
      const lift = Math.max(0, (this.openProgress - 0.18) / 0.82);
      this.innerCard.position.y = -0.02 + lift * 1.95;
      this.innerCard.position.z = -0.02 + lift * 0.3;
      // 信封柔和后退并淡隐缩放
      if (this.openProgress > 0.42) {
        const fade = (this.openProgress - 0.42) / 0.58;
        this.envelopeGroup.scale.setScalar(Math.max(0.01, 1 - fade * 0.92));
        this.envelopeGroup.position.y = this.envelopeBaseY + fade * 1.25;
        this.envelopeHalo.material.opacity = Math.max(0, 1 - fade);
      }
      // 同步显现立体 2027
      if (this.openProgress > 0.36) {
        this.yearGroup.visible = true;
        this.revealProgress = Math.min(1, (this.openProgress - 0.36) / 0.64);
        const ye = 1 - Math.pow(1 - this.revealProgress, 3);
        const baseScale = this.yearBaseScale || 1.0;
        this.yearGroup.scale.setScalar(baseScale * (0.56 + ye * 0.44));
        this.yearGroup.position.y = this.yearTargetY - (1 - ye) * 0.9;
      }
    } else if (this.state === 'revealed') {
      this.envelopeGroup.visible = false;
      this.yearGroup.visible = true;
      const baseScale = this.yearBaseScale || 1.0;
      const targetY = this.pureSky ? 0.45 + this.visibleHeight * 0.04 : this.yearTargetY;
      this.yearGroup.position.y = THREE.MathUtils.lerp(this.yearGroup.position.y, targetY, dt * 3.6);
      this.yearGroup.position.x = THREE.MathUtils.lerp(this.yearGroup.position.x, 0, dt * 3.0);
      const targetScale = this.pureSky ? baseScale * 1.12 : baseScale;
      const currentScale = this.yearGroup.scale.x;
      this.yearGroup.scale.setScalar(THREE.MathUtils.lerp(currentScale, targetScale, dt * 3.2));
      this.yearGroup.rotation.y = Math.sin(this.elapsed * 0.62) * 0.14;
      this.yearGroup.rotation.x = Math.cos(this.elapsed * 0.46) * 0.04;

      // 柔和的自动背景烟花，让夜空始终喜庆鲜活
      this.ambientTimer -= dt;
      if (this.ambientTimer <= 0) {
        this.ambientTimer = 2.6 + Math.random() * 1.4;
        this.launchRandomFirework();
      }
    }

    this.updateParticles(dt);
    this.renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.clearSalvoTimeouts();
    if (this.rafId) cancelAnimationFrame(this.rafId);
    if (this.boundResize) window.removeEventListener('resize', this.boundResize);
    if (this.envTarget) this.envTarget.dispose();
    if (this.renderer) this.renderer.dispose();
  }
}
