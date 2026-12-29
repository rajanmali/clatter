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
      const g = 0.5 + 0.5 * Math.sin(TAU * (3 * u + 0.18 * Math.sin(TAU * v) + 0.06 * Math.sin(TAU * (2 * v + 0.3))));
      const fine = 0.5 + 0.5 * Math.sin(TAU * (8 * u + 0.12 * Math.sin(TAU * v + 1)));
      const t = 0.58 * g + 0.3 * fine + 0.12 * Math.random();
      const i = (y * n + x) * 4;
      // low contrast: at small tile sizes the grain must not fight the picture
      img.data[i] = 158 + 70 * t;
      img.data[i + 1] = 104 + 50 * t;
      img.data[i + 2] = 58 + 34 * t;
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

/**
 * cols x rows is the square grid; `cells` lists the grid cells that hold a tile (the circle).
 * Defaults to every cell.
 */
// One renderer for the life of the page. Rebuilding the scene (on resize) must not make a second
// renderer on the same canvas: it shares the WebGL context, and its cached state drifts out of step
// with the first one's.
let sharedRenderer = null;
function getRenderer(canvas) {
  if (!sharedRenderer) {
    sharedRenderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
    sharedRenderer.toneMapping = THREE.ACESFilmicToneMapping;
    sharedRenderer.toneMappingExposure = 1.0;
  }
  sharedRenderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  return sharedRenderer;
}

export function createScene(canvas, cols, rows, materialName = "wood", cells = null) {
  const renderer = getRenderer(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0a08);

  // the circle (diameter = the smaller grid side, in tiles) is fitted to the smaller screen side with a margin
  const aspect = window.innerWidth / window.innerHeight;
  const diameter = Math.min(cols, rows) * TILE;
  const viewH = diameter / 0.94 / Math.min(1, aspect); // visible world height
  const camera = new THREE.PerspectiveCamera(FOV, aspect, 0.1, 500);
  const camZ = viewH / 2 / Math.tan((FOV / 2) * (Math.PI / 180));
  camera.position.set(0, 0, camZ);

  const lightZ = cols * 0.9;
  const light = new THREE.PointLight(0xfff0dc, 2.2, 0, 0);
  light.position.set(0, 0, lightZ);
  scene.add(light);
  scene.add(new THREE.HemisphereLight(0xffe9d0, 0x2a1b10, 0.26));

  const glow = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
  );
  glow.scale.setScalar(cols * 0.09);
  scene.add(glow);

  // Tiles: thin slabs with a gap, one instanced mesh.
  if (!cells) cells = Int32Array.from({ length: cols * rows }, (_, i) => i);
  const n = cells.length;
  // one bevel segment is enough at this size, and keeps ten thousand tiles cheap
  const geo = new RoundedBoxGeometry(TILE * 0.965, TILE * 0.965, TILE * 0.4, 1, TILE * 0.16);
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
    bezelMat.color.copy(bezelColor.set(m.bezel));
    for (let i = 0; i < n; i++) {
      shade(m, seeds[3 * i], seeds[3 * i + 1], seeds[3 * i + 2], hsl);
      color.setHSL(hsl.h, hsl.s, hsl.l);
      mesh.setColorAt(i, color);
    }
    mesh.instanceColor.needsUpdate = true;
  }
  // a rounded rim around the circle: frames it and hides the stair-stepped edge of the tiles
  const rimR = diameter / 2 + 0.2;
  const bezelMat = new THREE.MeshStandardMaterial({ envMap, color: 0x2b1a0e, roughness: 0.55, metalness: 0.3, envMapIntensity: 0.4 });
  const bezel = new THREE.Mesh(new THREE.TorusGeometry(rimR, 0.85, 20, 220), bezelMat);
  bezel.position.z = 0.1;
  scene.add(bezel);
  const bezelColor = new THREE.Color();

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
    halfW: (viewH * aspect) / 2,
    halfH: viewH / 2,
    radius: diameter / 2,
    lightZ,
    resize,
    setMaterial,
    /** `pos` is interleaved (x, y) tilt in radians per tile. */
    render(pos, lightX, lightY) {
      light.position.set(lightX, lightY, lightZ);
      glow.position.set(lightX, lightY, 2);
      for (let k = 0; k < n; k++) {
        const i = cells[k];
        const c = i % cols;
        const r = (i / cols) | 0;
        // normal leans along +x when rotating about +y; along +y when rotating about -x
        e.set(-pos[2 * i + 1], pos[2 * i], 0);
        q.setFromEuler(e);
        p.set(x0 + c * TILE, y0 - r * TILE, 0);
        m.compose(p, q, s);
        mesh.setMatrixAt(k, m);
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
      bezel.geometry.dispose();
      bezelMat.dispose();
      // the renderer is shared and lives on
    },
  };
}
