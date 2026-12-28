// Three.js scene: a grid of wooden tiles lit by one movable light.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { MATERIALS, shade } from "./materials.js";

const TILE = 1; // world units between tile centres
const FOV = 35;

function woodTexture() {
  // Tileable (all frequencies are whole numbers) so a per-tile UV offset has no seam.
  const n = 128;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(n, n);
  const TAU = Math.PI * 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n;
      const v = y / n;
      // long, nearly straight grain lines with a gentle wave
      const g = 0.5 + 0.5 * Math.sin(TAU * (5 * u + 0.18 * Math.sin(TAU * v) + 0.06 * Math.sin(TAU * (2 * v + 0.3))));
      const fine = 0.5 + 0.5 * Math.sin(TAU * (16 * u + 0.12 * Math.sin(TAU * v + 1)));
      const t = 0.58 * g + 0.3 * fine + 0.12 * Math.random();
      const i = (y * n + x) * 4;
      img.data[i] = 120 + 110 * t;
      img.data[i + 1] = 78 + 82 * t;
      img.data[i + 2] = 40 + 52 * t;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function brushedTexture() {
  // Fine horizontal streaks. Depends only on the row (plus a faint wobble along x),
  // so it tiles, and a per-tile UV offset gives each tile its own streak pattern.
  const n = 128;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(n, n);
  const rows = Array.from({ length: n }, () => Math.random());
  for (let y = 0; y < n; y++) {
    const streak = 0.55 * rows[y] + 0.25 * rows[(y + 1) % n] + 0.2 * rows[(y + n - 1) % n];
    for (let x = 0; x < n; x++) {
      const wobble = 0.5 + 0.5 * Math.sin((Math.PI * 2 * 3 * x) / n + rows[y] * 6);
      const v = 0.62 + 0.3 * streak + 0.08 * wobble;
      const i = (y * n + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.min(255, v * 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function glowTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, "rgba(255,244,214,1)");
  g.addColorStop(0.25, "rgba(255,226,170,0.55)");
  g.addColorStop(1, "rgba(255,210,140,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export function createScene(canvas, cols, rows, materialName = "wood") {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0a08);

  const viewH = cols / (window.innerWidth / window.innerHeight); // visible world height
  const camera = new THREE.PerspectiveCamera(FOV, window.innerWidth / window.innerHeight, 0.1, 500);
  const camZ = viewH / 2 / Math.tan((FOV / 2) * (Math.PI / 180));
  camera.position.set(0, 0, camZ);

  const lightZ = cols * 0.9;
  const light = new THREE.PointLight(0xfff0dc, 2.2, 0, 0);
  light.position.set(0, 0, lightZ);
  scene.add(light);
  scene.add(new THREE.HemisphereLight(0xffe9d0, 0x2a1b10, 0.45));

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
  );
  glow.scale.setScalar(cols * 0.09);
  scene.add(glow);

  // Tiles: thin slabs with a gap, one instanced mesh.
  const n = cols * rows;
  const geo = new RoundedBoxGeometry(TILE * 0.93, TILE * 0.93, TILE * 0.4, 3, TILE * 0.16);
  const offsets = new Float32Array(n * 2);
  for (let i = 0; i < n * 2; i++) offsets[i] = Math.random();
  geo.setAttribute("aUvOffset", new THREE.InstancedBufferAttribute(offsets, 2));
  const textures = { wood: woodTexture(), brushed: brushedTexture() };
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture; // gives metal something to reflect
  pmrem.dispose();
  const mat = new THREE.MeshStandardMaterial({ map: textures.wood, envMap });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = "attribute vec2 aUvOffset;\n" + shader.vertexShader.replace(
      "#include <uv_vertex>",
      "#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv += aUvOffset;\n#endif",
    );
  };
  const mesh = new THREE.InstancedMesh(geo, mat, n);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  // each tile keeps three fixed random numbers, which set its own shade in any material
  const seeds = new Float32Array(n * 3).map(() => Math.random());
  const hsl = { h: 0, s: 0, l: 0 };
  const color = new THREE.Color();
  function setMaterial(name) {
    const m = MATERIALS[name] ?? MATERIALS.wood;
    mat.map = textures[m.texture];
    mat.metalness = m.metalness;
    mat.roughness = m.roughness;
    mat.envMapIntensity = m.env;
    mat.needsUpdate = true;
    for (let i = 0; i < n; i++) {
      shade(m, seeds[3 * i], seeds[3 * i + 1], seeds[3 * i + 2], hsl);
      color.setHSL(hsl.h, hsl.s, hsl.l);
      mesh.setColorAt(i, color);
    }
    mesh.instanceColor.needsUpdate = true;
  }
  setMaterial(materialName);
  scene.add(mesh);

  const x0 = -((cols - 1) / 2) * TILE;
  const y0 = ((rows - 1) / 2) * TILE;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3(1, 1, 1);

  function resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  resize();

  return {
    tile: TILE,
    halfW: (cols * TILE) / 2,
    halfH: viewH / 2,
    lightZ,
    resize,
    setMaterial,
    /** `pos` is interleaved (x, y) tilt in radians per tile. */
    render(pos, lightX, lightY) {
      light.position.set(lightX, lightY, lightZ);
      glow.position.set(lightX, lightY, 2);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = r * cols + c;
          // normal leans along +x when rotating about +y; along +y when rotating about -x
          e.set(-pos[2 * i + 1], pos[2 * i], 0);
          q.setFromEuler(e);
          p.set(x0 + c * TILE, y0 - r * TILE, 0);
          m.compose(p, q, s);
          mesh.setMatrixAt(i, m);
        }
      }
      mesh.instanceMatrix.needsUpdate = true;
      renderer.render(scene, camera);
    },
    dispose() {
      geo.dispose();
      textures.wood.dispose();
      textures.brushed.dispose();
      envMap.dispose();
      mat.dispose();
      mesh.dispose();
      renderer.dispose();
    },
  };
}
