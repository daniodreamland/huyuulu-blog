/* 胡语录 · 小星系
   Three.js r160 + OrbitControls，全部资源都在本站内，没有任何远程依赖。
   太阳是「胡语录」，四颗行星是 文字 / 照片 / 专辑 / 声音；
   行星周围的卫星数量就是对应板块里真实存在的条目数。点行星（或左下角目录）打开面板。 */

import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const docEl = document.documentElement;
const canvas = document.getElementById('cosmos-canvas');
const container = canvas ? canvas.closest('.cosmos') : null;

if (canvas && container) {
  init();
}

function enableFallback() {
  docEl.classList.add('cosmos-fallback-on');
  docEl.classList.remove('is-ready');
}

function init() {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance',
    });
  } catch (error) {
    console.warn('胡语录：WebGL 不可用，已换成静态星空。', error);
    enableFallback();
    return;
  }

  try {
    startGalaxy(renderer);
  } catch (error) {
    console.warn('胡语录：小星系搭建失败，已换成静态星空。', error);
    enableFallback();
    try {
      renderer.setAnimationLoop(null);
      renderer.dispose();
    } catch (_) { /* ignore */ }
  }
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function random() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function startGalaxy(renderer) {
  const reduceQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
  let motion = reduceQuery.matches ? 0 : 1;
  let rafActive = true;
  let inView = true;

  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 220);

  const PLANET_DEFS = [
    { kind: 'article', color: 0xffb45e, radius: 0.48, orbit: 2.7, speed: 0.105, spin: 0.32, phase: 0.65, tilt: 0.62, seed: 11 },
    { kind: 'photo', color: 0x7fdcc4, radius: 0.54, orbit: 3.6, speed: 0.072, spin: 0.24, phase: 3.8, tilt: -0.5, seed: 23 },
    { kind: 'album', color: 0xff8e7c, radius: 0.68, orbit: 4.6, speed: 0.052, spin: 0.2, phase: 2.25, tilt: 0.42, seed: 37, ring: true },
    { kind: 'media', color: 0xa59aff, radius: 0.44, orbit: 5.6, speed: 0.037, spin: 0.3, phase: 4.9, tilt: -0.34, seed: 51 },
  ];
  const SUN_RADIUS = 1.32;

  /* ---------------------------- 灯光 ---------------------------- */

  scene.add(new THREE.AmbientLight(0x6e7fb3, 0.72));
  const sunLight = new THREE.PointLight(0xffb46a, 170, 70, 2);
  scene.add(sunLight);
  const fillLight = new THREE.DirectionalLight(0x8da7ff, 0.55);
  fillLight.position.set(-9, 7, 11);
  scene.add(fillLight);

  /* ---------------------------- 远处星空 ---------------------------- */

  const starRandom = mulberry32(20261220);

  function makePoints(count, radiusMin, radiusMax, size, opacity, flatten = 0) {
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const palette = [
      new THREE.Color(0xffffff),
      new THREE.Color(0xbfd4ff),
      new THREE.Color(0xffe4bd),
      new THREE.Color(0xcdbfff),
    ];
    const tilt = new THREE.Quaternion().setFromEuler(new THREE.Euler(1.02, 0.45, 0.2));
    for (let i = 0; i < count; i += 1) {
      const theta = starRandom() * Math.PI * 2;
      const u = starRandom() * 2 - 1;
      const phi = Math.acos(u);
      const r = radiusMin + starRandom() * (radiusMax - radiusMin);
      let x = Math.sin(phi) * Math.cos(theta) * r;
      let y = Math.cos(phi) * r;
      let z = Math.sin(phi) * Math.sin(theta) * r;
      if (flatten) {
        y *= flatten;
        const v = new THREE.Vector3(x, y, z).applyQuaternion(tilt);
        x = v.x; y = v.y - 9; z = v.z;
      }
      positions[i * 3] = x;
      positions[i * 3 + 1] = y;
      positions[i * 3 + 2] = z;
      const c = palette[Math.floor(starRandom() * palette.length)];
      const dim = 0.55 + starRandom() * 0.45;
      colors[i * 3] = c.r * dim;
      colors[i * 3 + 1] = c.g * dim;
      colors[i * 3 + 2] = c.b * dim;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const material = new THREE.PointsMaterial({
      size,
      sizeAttenuation: true,
      vertexColors: true,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    return new THREE.Points(geometry, material);
  }

  const stars = makePoints(1900, 22, 68, 0.19, 0.95);
  scene.add(stars);
  const milkyWay = makePoints(1600, 20, 60, 0.12, 0.55, 0.1);
  scene.add(milkyWay);

  const dustGeo = new THREE.BufferGeometry();
  const dustPositions = [];
  const dustColors = [];
  const dustRandom = mulberry32(99123);
  const dustPalette = [new THREE.Color(0xffb45e), new THREE.Color(0x7fdcc4), new THREE.Color(0xff8e7c), new THREE.Color(0xa59aff)];
  for (let i = 0; i < 300; i += 1) {
    const angle = dustRandom() * Math.PI * 2;
    const r = 1.7 + dustRandom() * 5.4;
    dustPositions.push(Math.cos(angle) * r, (dustRandom() - 0.5) * 0.7, Math.sin(angle) * r);
    const c = dustPalette[Math.floor(dustRandom() * dustPalette.length)];
    dustColors.push(c.r, c.g, c.b);
  }
  dustGeo.setAttribute('position', new THREE.Float32BufferAttribute(dustPositions, 3));
  dustGeo.setAttribute('color', new THREE.Float32BufferAttribute(dustColors, 3));
  scene.add(new THREE.Points(dustGeo, new THREE.PointsMaterial({
    size: 0.055,
    sizeAttenuation: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  })));

  /* ---------------------------- 太阳 ---------------------------- */

  const sunGeometry = new THREE.SphereGeometry(SUN_RADIUS, 64, 48);
  const sunMaterial = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 } },
    vertexShader: [
      'varying vec3 vPos;',
      'varying vec3 vNormal;',
      'varying vec3 vView;',
      'void main() {',
      '  vec4 mv = modelViewMatrix * vec4(position, 1.0);',
      '  vPos = position;',
      '  vNormal = normalMatrix * normal;',
      '  vView = -mv.xyz;',
      '  gl_Position = projectionMatrix * mv;',
      '}',
    ].join('\n'),
    fragmentShader: [
      'uniform float uTime;',
      'varying vec3 vPos;',
      'varying vec3 vNormal;',
      'varying vec3 vView;',
      'float hash(vec3 p) {',
      '  p = fract(p * 0.3183099 + vec3(0.1, 0.2, 0.3));',
      '  p *= 17.0;',
      '  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));',
      '}',
      'float noise(vec3 x) {',
      '  vec3 i = floor(x);',
      '  vec3 f = fract(x);',
      '  f = f * f * (3.0 - 2.0 * f);',
      '  return mix(',
      '    mix(mix(hash(i + vec3(0.0, 0.0, 0.0)), hash(i + vec3(1.0, 0.0, 0.0)), f.x),',
      '        mix(hash(i + vec3(0.0, 1.0, 0.0)), hash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),',
      '    mix(mix(hash(i + vec3(0.0, 0.0, 1.0)), hash(i + vec3(1.0, 0.0, 1.0)), f.x),',
      '        mix(hash(i + vec3(0.0, 1.0, 1.0)), hash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);',
      '}',
      'float fbm(vec3 p) {',
      '  float v = 0.0;',
      '  float a = 0.55;',
      '  for (int i = 0; i < 4; i++) {',
      '    v += a * noise(p);',
      '    p *= 2.03;',
      '    a *= 0.5;',
      '  }',
      '  return v;',
      '}',
      'void main() {',
      '  vec3 p = normalize(vPos);',
      '  float t = uTime;',
      '  float n = fbm(p * 3.6 + vec3(0.0, t * 0.045, t * 0.025));',
      '  float n2 = fbm(p * 8.5 + vec3(t * 0.03, 0.0, -t * 0.02));',
      '  vec3 col = mix(vec3(0.74, 0.2, 0.055), vec3(1.0, 0.55, 0.19), smoothstep(0.32, 0.72, n));',
      '  col = mix(col, vec3(1.0, 0.86, 0.55), smoothstep(0.55, 0.88, n2 + n * 0.2));',
      '  col += vec3(1.0, 0.52, 0.2) * fbm(p * 22.0) * 0.16;',
      '  float rim = pow(1.0 - max(dot(normalize(vNormal), normalize(vView)), 0.0), 2.3);',
      '  col += vec3(1.0, 0.42, 0.15) * rim * 0.9;',
      '  gl_FragColor = vec4(col, 1.0);',
      '}',
    ].join('\n'),
  });
  const sunMesh = new THREE.Mesh(sunGeometry, sunMaterial);
  scene.add(sunMesh);

  function makeGlowTexture() {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d');
    const g = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.18, 'rgba(255,255,255,0.72)');
    g.addColorStop(0.42, 'rgba(255,255,255,0.24)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.06)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  const glowTexture = makeGlowTexture();

  function addGlow(parent, color, scale, opacity) {
    const material = new THREE.SpriteMaterial({
      map: glowTexture,
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(scale, scale, 1);
    parent.add(sprite);
    return sprite;
  }

  addGlow(scene, 0xff9d4b, 8.8, 0.72).position.set(0, 0, 0);
  addGlow(scene, 0xffe0a6, 4.3, 0.7).position.set(0, 0, 0);

  /* ---------------------------- 行星贴图（程序生成，无外部图片） ---------------------------- */

  function blobPath(ctx, points) {
    ctx.beginPath();
    points.forEach(([x, y], index) => {
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }

  function drawWrappedBlob(ctx, w, cx, cy, rx, ry, rot, seed, color, alpha) {
    const rnd = mulberry32(seed);
    const pts = [];
    const n = 16;
    for (let i = 0; i < n; i += 1) {
      const a = (i / n) * Math.PI * 2;
      const k = 0.72 + rnd() * 0.48;
      pts.push([Math.cos(a) * rx * k, Math.sin(a) * ry * k]);
    }
    for (const ox of [-w, 0, w]) {
      const px = cx + ox;
      if (px + rx * 1.3 < 0 || px - rx * 1.3 > w) continue;
      ctx.save();
      ctx.translate(px, cy);
      ctx.rotate(rot);
      blobPath(ctx, pts);
      ctx.fillStyle = color;
      ctx.globalAlpha = alpha;
      ctx.fill();
      ctx.restore();
    }
    ctx.globalAlpha = 1;
  }

  function wavyBands(ctx, w, h, rnd, colors, count, top, bottom) {
    for (let i = 0; i < count; i += 1) {
      const y = top + rnd() * (bottom - top);
      const thick = 4 + rnd() * 13;
      const amp = 2 + rnd() * 4;
      const k = 1 + Math.floor(rnd() * 4);
      const phase = rnd() * Math.PI * 2;
      const freq = (Math.PI * 2 * k) / w;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 6) {
        const yy = y + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.1 + phase) * amp * 0.35;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      for (let x = w; x >= 0; x -= 6) {
        const yy = y + thick + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.1 + phase) * amp * 0.35;
        ctx.lineTo(x, yy);
      }
      ctx.closePath();
      ctx.fillStyle = colors[Math.floor(rnd() * colors.length)];
      ctx.globalAlpha = 0.16 + rnd() * 0.25;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function addGrain(ctx, w, h, rnd, count) {
    for (let i = 0; i < count; i += 1) {
      ctx.globalAlpha = 0.03 + rnd() * 0.07;
      ctx.fillStyle = rnd() > 0.5 ? '#ffffff' : '#000000';
      const s = 0.6 + rnd() * 1.8;
      ctx.fillRect(rnd() * w, rnd() * h, s, s * (0.5 + rnd()));
    }
    ctx.globalAlpha = 1;
  }

  function drawOval(ctx, cx, cy, rx, ry, inner, outer, rot = 0) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.scale(1, ry / rx);
    const g = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
    g.addColorStop(0, inner);
    g.addColorStop(0.62, inner);
    g.addColorStop(1, outer);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, rx, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function makePlanetCanvas(kind) {
    const w = 512;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    const rnd = mulberry32(7700 + kind.length * 131 + kind.charCodeAt(0) * 13);

    if (kind === 'article') {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#ffd58f');
      g.addColorStop(0.28, '#f4b467');
      g.addColorStop(0.55, '#e0954c');
      g.addColorStop(0.78, '#c2763d');
      g.addColorStop(1, '#9a5330');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      wavyBands(ctx, w, h, rnd, ['#ffe1a5', '#8f4622', '#f7c27a', '#b56435', '#ffe9c0'], 22, 8, h - 8);
      drawOval(ctx, 348, 160, 62, 33, '#d36f3e', 'rgba(211,111,62,0)', -0.1);
      drawOval(ctx, 348, 160, 43, 21, '#f0a977', 'rgba(240,169,119,0)', -0.1);
      drawOval(ctx, 116, 78, 26, 12, '#ffdca6', 'rgba(255,220,166,0)', 0.2);
      addGrain(ctx, w, h, rnd, 1100);
    } else if (kind === 'photo') {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#9be8d5');
      g.addColorStop(0.25, '#55c3ad');
      g.addColorStop(0.62, '#389b96');
      g.addColorStop(1, '#286d7e');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      const landColors = ['#2b8780', '#3a9c8c', '#8ddcc2', '#bfe9cf'];
      for (let i = 0; i < 15; i += 1) {
        drawWrappedBlob(ctx, w, 20 + rnd() * (w - 40), 30 + rnd() * (h - 60),
          22 + rnd() * 58, 14 + rnd() * 38, (rnd() - 0.5) * 0.9, 100 + i * 7,
          landColors[Math.floor(rnd() * landColors.length)], 0.55 + rnd() * 0.3);
      }
      for (let i = 0; i < 20; i += 1) {
        drawWrappedBlob(ctx, w, 20 + rnd() * (w - 40), 18 + rnd() * (h - 36),
          20 + rnd() * 50, 4 + rnd() * 10, (rnd() - 0.5) * 0.3, 500 + i * 11,
          '#ffffff', 0.1 + rnd() * 0.2);
      }
      const pole = ctx.createLinearGradient(0, 0, 0, 34);
      pole.addColorStop(0, 'rgba(255,255,255,0.55)');
      pole.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = pole;
      ctx.fillRect(0, 0, w, 34);
      const south = ctx.createLinearGradient(0, h - 36, 0, h);
      south.addColorStop(0, 'rgba(255,255,255,0)');
      south.addColorStop(1, 'rgba(255,255,255,0.42)');
      ctx.fillStyle = south;
      ctx.fillRect(0, h - 36, w, 36);
      addGrain(ctx, w, h, rnd, 900);
    } else if (kind === 'album') {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#ffc0a8');
      g.addColorStop(0.3, '#ff9a83');
      g.addColorStop(0.62, '#e56f63');
      g.addColorStop(1, '#9e3e46');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      wavyBands(ctx, w, h, rnd, ['#ffd5c1', '#ad4250', '#ffb3a0', '#8d2f3d'], 14, 10, h - 10);
      ctx.save();
      for (let r = 20; r < 280; r += 6) {
        ctx.beginPath();
        ctx.arc(w / 2, h / 2, r, 0, Math.PI * 2);
        ctx.strokeStyle = r % 12 === 0 ? 'rgba(255,235,220,0.2)' : 'rgba(60,10,26,0.16)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
      ctx.restore();
      drawOval(ctx, w / 2, h / 2, 34, 34, '#ffd8bd', 'rgba(255,216,189,0)', 0);
      drawOval(ctx, 150, 70, 70, 26, 'rgba(255,244,226,0.34)', 'rgba(255,244,226,0)', 0.3);
      addGrain(ctx, w, h, rnd, 800);
    } else {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#c4b7ff');
      g.addColorStop(0.28, '#9184e8');
      g.addColorStop(0.6, '#5c4ebd');
      g.addColorStop(1, '#2a2364');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      wavyBands(ctx, w, h, rnd, ['#e1d9ff', '#3d328d', '#a99dff', '#6fdde7'], 16, 10, h - 10);
      ctx.save();
      ctx.lineCap = 'round';
      ctx.shadowColor = '#a8f2ff';
      ctx.shadowBlur = 8;
      for (let i = 0; i < 8; i += 1) {
        let x = 40 + rnd() * (w - 120);
        let y = 30 + rnd() * (h - 70);
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let s = 0; s < 8; s += 1) {
          x += 8 + rnd() * 20;
          y += (rnd() - 0.5) * 22;
          ctx.lineTo(x, y);
        }
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(190,255,250,0.75)' : 'rgba(220,200,255,0.6)';
        ctx.lineWidth = 0.8 + rnd() * 1.2;
        ctx.stroke();
      }
      ctx.restore();
      drawOval(ctx, 360, 92, 58, 22, 'rgba(229,220,255,0.35)', 'rgba(229,220,255,0)', -0.2);
      addGrain(ctx, w, h, rnd, 900);
    }

    // 细微的明暗，让球体看起来更立体
    const shadow = ctx.createLinearGradient(0, 0, w, 0);
    shadow.addColorStop(0, 'rgba(0,0,0,0.2)');
    shadow.addColorStop(0.16, 'rgba(0,0,0,0)');
    shadow.addColorStop(0.82, 'rgba(0,0,0,0)');
    shadow.addColorStop(1, 'rgba(0,0,0,0.26)');
    ctx.fillStyle = shadow;
    ctx.fillRect(0, 0, w, h);

    return c;
  }

  /* ---------------------------- 行星、卫星、轨道 ---------------------------- */

  const planetGroups = [];
  const planetMeshes = [];
  const countByKind = { article: 0, photo: 0, album: 0, media: 0 };

  for (const kind of Object.keys(countByKind)) {
    const view = document.querySelector(`[data-panel-view="${kind}"]`);
    if (view) {
      countByKind[kind] = view.querySelectorAll('.panel-post, .panel-photo, .panel-album, .panel-media-item').length;
    }
  }

  const moonGeometry = new THREE.SphereGeometry(1, 10, 8);
  const ringMaterialColor = new THREE.Color(0xffc7b4);

  for (const def of PLANET_DEFS) {
    const plane = new THREE.Group();
    plane.rotation.x = def.tilt;
    scene.add(plane);

    // 轨道（细线椭圆）
    const orbitPoints = [];
    const orbitSegments = 160;
    for (let i = 0; i < orbitSegments; i += 1) {
      const a = (i / orbitSegments) * Math.PI * 2;
      orbitPoints.push(new THREE.Vector3(Math.cos(a) * def.orbit, 0, Math.sin(a) * def.orbit));
    }
    const orbitGeo = new THREE.BufferGeometry().setFromPoints(orbitPoints);
    const orbitMat = new THREE.LineBasicMaterial({
      color: def.color,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    plane.add(new THREE.LineLoop(orbitGeo, orbitMat));

    const carrier = new THREE.Group();
    plane.add(carrier);

    const system = new THREE.Group();
    system.position.x = def.orbit;
    carrier.add(system);

    // 行星本体
    const texture = new THREE.CanvasTexture(makePlanetCanvas(def.kind));
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.wrapS = THREE.RepeatWrapping;
    texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const planetMaterial = new THREE.MeshStandardMaterial({
      map: texture,
      roughness: 0.78,
      metalness: 0.04,
      emissive: new THREE.Color(0xffffff),
      emissiveMap: texture,
      emissiveIntensity: 0.14,
    });
    const planetMesh = new THREE.Mesh(new THREE.SphereGeometry(def.radius, 48, 32), planetMaterial);
    planetMesh.rotation.z = def.tilt * 0.9;
    planetMesh.userData.kind = def.kind;
    system.add(planetMesh);
    planetMeshes.push(planetMesh);

    // 行星周围的柔光
    const glow = addGlow(system, def.color, def.radius * 5.2, 0.26);

    // 专辑行星：一圈土星环
    const rings = [];
    if (def.ring) {
      const ringSpecs = [
        { inner: def.radius * 1.5, outer: def.radius * 2.08, opacity: 0.3 },
        { inner: def.radius * 2.24, outer: def.radius * 2.34, opacity: 0.5 },
      ];
      for (const spec of ringSpecs) {
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(spec.inner, spec.outer, 96, 1),
          new THREE.MeshBasicMaterial({
            color: ringMaterialColor,
            transparent: true,
            opacity: spec.opacity,
            side: THREE.DoubleSide,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
          })
        );
        ring.rotation.x = Math.PI / 2 - 0.32;
        ring.rotation.z = 0.12;
        system.add(ring);
        rings.push(ring);
      }
    }

    // 卫星：每一条内容 = 一颗真实的小卫星
    const moonCount = Math.min(countByKind[def.kind] || 0, 40);
    const moons = [];
    const moonOrbitGroup = new THREE.Group();
    moonOrbitGroup.rotation.x = def.kind === 'album' ? 0.32 : def.tilt * 0.62;
    system.add(moonOrbitGroup);
    const moonMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(def.color).lerp(new THREE.Color(0xffffff), 0.45),
    });
    const moonRnd = mulberry32(def.seed * 97 + 5);
    for (let i = 0; i < moonCount; i += 1) {
      const ringIndex = Math.floor(i / 8);
      const slot = i % 8;
      const base = def.ring ? def.radius * 2.62 : def.radius * 1.68;
      const distance = base + 0.2 + ringIndex * 0.15 + (moonRnd() - 0.5) * 0.05;
      const moon = new THREE.Mesh(moonGeometry, moonMat);
      const size = 0.032 + moonRnd() * 0.036;
      moon.scale.setScalar(size);
      const angle = (slot / 8) * Math.PI * 2 + ringIndex * 0.55 + moonRnd() * 0.25;
      moon.userData = {
        distance,
        angle,
        speed: (0.7 + moonRnd() * 0.9) * (ringIndex % 2 === 0 ? 1 : -1),
        y: (moonRnd() - 0.5) * 0.06,
      };
      moonOrbitGroup.add(moon);
      moons.push(moon);
    }

    let label = document.querySelector(`[data-planet-label="${def.kind}"]`);
    const labelSize = { w: 86, h: 24 };
    if (label) labelSize.w = label.offsetWidth || 86;

    planetGroups.push({
      def,
      plane,
      carrier,
      system,
      planetMesh,
      glow,
      rings,
      moons,
      label,
      labelSize,
      hoverScale: 1,
      targetScale: 1,
      worldPos: new THREE.Vector3(),
    });
  }

  /* ---------------------------- 相机与控制 ---------------------------- */

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.enablePan = false;
  controls.rotateSpeed = 0.55;
  controls.zoomSpeed = 0.65;
  controls.minDistance = 9.5;
  controls.maxDistance = 24;
  controls.minPolarAngle = 0.55;
  controls.maxPolarAngle = 1.95;
  controls.autoRotate = motion === 1;
  controls.autoRotateSpeed = 0.26;
  controls.target.set(-2.4, 0, 0);

  let isMobile = false;
  let currentWidth = 1;
  let currentHeight = 1;

  function applyView(forceReset) {
    const mobile = window.matchMedia('(max-width: 860px)').matches;
    if (forceReset || mobile !== isMobile) {
      isMobile = mobile;
      if (mobile) {
        controls.target.set(0, 0, 0);
        camera.position.set(0, 3.6, 18.9);
        controls.minDistance = 12;
        controls.maxDistance = 27;
      } else {
        controls.target.set(-2.4, 0, 0);
        camera.position.set(-2.4, 4.3, 16.7);
        controls.minDistance = 9.5;
        controls.maxDistance = 24;
      }
      controls.update();
    }
  }

  function resize() {
    const w = Math.max(1, container.clientWidth);
    const h = Math.max(1, container.clientHeight);
    currentWidth = w;
    currentHeight = h;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    applyView(false);
    for (const group of planetGroups) {
      if (group.label) group.labelSize.w = group.label.offsetWidth || 86;
    }
  }

  resize();
  applyView(true);

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(resize);
    ro.observe(container);
  }
  window.addEventListener('resize', resize);

  /* ---------------------------- 标签跟随与遮挡 ---------------------------- */

  const heroCopy = document.querySelector('.hero-copy');
  const heroRectCanvas = { x1: 0, y1: 0, x2: 0, y2: 0, active: false };

  function measureHero() {
    if (!heroCopy) {
      heroRectCanvas.active = false;
      return;
    }
    const a = heroCopy.getBoundingClientRect();
    const b = container.getBoundingClientRect();
    if (a.width === 0 || a.height === 0 || a.bottom <= b.top || a.top >= b.bottom) {
      heroRectCanvas.active = false;
      return;
    }
    heroRectCanvas.active = true;
    heroRectCanvas.x1 = a.left - b.left - 14;
    heroRectCanvas.y1 = a.top - b.top - 10;
    heroRectCanvas.x2 = a.right - b.left + 14;
    heroRectCanvas.y2 = a.bottom - b.top + 10;
  }

  const projected = new THREE.Vector3();

  function updateLabels() {
    measureHero();
    const w = currentWidth;
    const h = currentHeight;
    for (const group of planetGroups) {
      const { label, labelSize } = group;
      if (!label) continue;
      group.planetMesh.getWorldPosition(group.worldPos);
      projected.copy(group.worldPos).project(camera);
      let visible = projected.z > -1 && projected.z < 1;
      const x = (projected.x * 0.5 + 0.5) * w;
      const y = (-projected.y * 0.5 + 0.5) * h;
      if (x < -30 || x > w + 30 || y < 8 || y > h + 30) visible = false;
      if (heroRectCanvas.active && x > heroRectCanvas.x1 && x < heroRectCanvas.x2 && y > heroRectCanvas.y1 && y < heroRectCanvas.y2) {
        visible = false;
      }
      if (visible) {
        const lw = labelSize.w || 86;
        const lh = labelSize.h || 24;
        let lx = x + 14;
        let ly = y - lh / 2;
        if (lx + lw > w - 8) lx = x - lw - 14;
        if (lx < 8) lx = 8;
        ly = Math.max(8, Math.min(h - lh - 8, ly));
        label.style.transform = `translate3d(${lx.toFixed(1)}px, ${ly.toFixed(1)}px, 0)`;
      }
      label.style.opacity = visible ? '1' : '0';
      label.style.visibility = visible ? 'visible' : 'hidden';
    }
  }

  /* ---------------------------- 鼠标 / 触屏交互 ---------------------------- */

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let hoverKind = null;
  let hoverFromLabel = null;
  let activeKind = null;
  let downInfo = null;
  let dragging = false;

  function normalizePointer(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
  }

  function pickPlanet(clientX, clientY) {
    normalizePointer(clientX, clientY);
    raycaster.setFromCamera(pointerNdc, camera);
    const hits = raycaster.intersectObjects(planetMeshes, false);
    return hits.length ? hits[0].object.userData.kind : null;
  }

  function openPlanet(kind) {
    const button = document.querySelector(`.orbit-btn[data-planet-open="${kind}"]`);
    if (button) button.click();
  }

  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    downInfo = { x: event.clientX, y: event.clientY, t: performance.now(), id: event.pointerId };
  });

  canvas.addEventListener('pointermove', (event) => {
    if (dragging || event.buttons !== 0) {
      hoverKind = null;
      return;
    }
    hoverKind = pickPlanet(event.clientX, event.clientY);
  });

  canvas.addEventListener('pointerup', (event) => {
    if (!downInfo || downInfo.id !== event.pointerId) return;
    const dist = Math.hypot(event.clientX - downInfo.x, event.clientY - downInfo.y);
    const elapsed = performance.now() - downInfo.t;
    downInfo = null;
    if (dist < 7 && elapsed < 650) {
      const kind = pickPlanet(event.clientX, event.clientY);
      if (kind) openPlanet(kind);
    }
  });

  canvas.addEventListener('pointercancel', () => { downInfo = null; });
  canvas.addEventListener('pointerleave', () => {
    if (!dragging) hoverKind = null;
  });

  controls.addEventListener('start', () => {
    dragging = true;
    hoverKind = null;
    document.body.classList.add('is-dragging');
  });
  controls.addEventListener('end', () => {
    dragging = false;
    document.body.classList.remove('is-dragging');
  });

  for (const group of planetGroups) {
    if (!group.label) continue;
    group.label.addEventListener('mouseenter', () => { hoverFromLabel = group.def.kind; });
    group.label.addEventListener('mouseleave', () => { if (hoverFromLabel === group.def.kind) hoverFromLabel = null; });
    group.label.addEventListener('focus', () => { hoverFromLabel = group.def.kind; });
    group.label.addEventListener('blur', () => { if (hoverFromLabel === group.def.kind) hoverFromLabel = null; });
  }

  window.addEventListener('hu-planet', (event) => {
    activeKind = event.detail && event.detail.kind ? event.detail.kind : null;
  });

  function updateHoverState() {
    const body = document.body;
    body.classList.toggle('is-hovering-planet', Boolean(hoverKind || hoverFromLabel));
  }

  /* ---------------------------- 渲染循环 ---------------------------- */

  const clock = new THREE.Clock();
  let elapsed = 0;

  function frame() {
    if (!rafActive) return;
    if (!inView) {
      clock.getDelta();
      return;
    }
    const delta = Math.min(clock.getDelta(), 0.05);
    elapsed += delta * motion;

    sunMaterial.uniforms.uTime.value = motion ? elapsed : 0.0;
    sunMesh.rotation.y = elapsed * 0.03;

    for (const group of planetGroups) {
      const { def, carrier, planetMesh, moons } = group;
      carrier.rotation.y = def.phase + elapsed * def.speed;
      planetMesh.rotation.y = elapsed * def.spin;

      for (const moon of moons) {
        const d = moon.userData;
        const a = d.angle + elapsed * d.speed;
        moon.position.set(Math.cos(a) * d.distance, d.y, Math.sin(a) * d.distance);
      }

      const lit = hoverKind === def.kind || hoverFromLabel === def.kind || activeKind === def.kind;
      group.targetScale = lit ? 1.075 : 1;
      group.hoverScale += (group.targetScale - group.hoverScale) * Math.min(1, delta * 9);
      planetMesh.scale.setScalar(group.hoverScale);
    }

    updateHoverState();

    controls.autoRotate = motion === 1 && !dragging;
    controls.update();

    scene.updateMatrixWorld();
    camera.updateMatrixWorld();
    updateLabels();
    renderer.render(scene, camera);
  }

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver((entries) => {
      inView = entries.some((entry) => entry.isIntersecting);
    }, { threshold: 0.01 });
    io.observe(container);
  }

  const onReduceChange = (event) => {
    motion = event.matches ? 0 : 1;
    controls.autoRotate = motion === 1;
  };
  if (reduceQuery.addEventListener) reduceQuery.addEventListener('change', onReduceChange);
  else if (reduceQuery.addListener) reduceQuery.addListener(onReduceChange);

  canvas.addEventListener('webglcontextlost', (event) => {
    event.preventDefault();
    rafActive = false;
    renderer.setAnimationLoop(null);
    enableFallback();
  });

  // 首次一帧完成后再显示：避免把未贴好贴图的球体露出来
  renderer.setAnimationLoop(frame);
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      docEl.classList.add('is-ready');
    });
  });
}
