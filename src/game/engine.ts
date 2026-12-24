import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { audio } from './audio';
import { buildStructure } from './buildings';
import { MISSIONS, WEAPON_MAP, computeWeaponStats } from './catalog';
import {
  calculateBlockDamage,
  checkBonusCondition,
  computeDestructionPercent,
  findUnsupportedBlockIds,
} from './physics';
import {
  createBlockAlbedoTexture,
  createBlockBumpTexture,
  createContactShadowTexture,
  createGroundTexture,
  createHazardPadTexture,
} from './textures';
import type {
  BlockBlueprint,
  CameraMode,
  GameMode,
  HudSnapshot,
  MaterialKind,
  MissionDef,
  WeaponId,
  WeaponUpgrades,
} from './types';

// Pre-allocated scratch math helpers (zero GC inside animation loop)
const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _euler = new THREE.Euler();
const _mat4 = new THREE.Matrix4();
const _color = new THREE.Color();
const _rayOrigin = new THREE.Vector3();
const _rayDir = new THREE.Vector3();
const _groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);

interface SimBlock extends BlockBlueprint {
  batch: MaterialKind;
  slot: number;
  vx: number;
  vy: number;
  vz: number;
  rx: number;
  ry: number;
  rz: number;
  avx: number;
  avy: number;
  avz: number;
  dynamic: boolean;
  settled: boolean;
  flashTimer: number;
  burnTimer: number;
  life: number;
  fadeOut: boolean;
  hitCount: number;
}

interface PlacedCharge {
  id: number;
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  damage: number;
  blastRadius: number;
  impulse: number;
  fuse: number; // -1 for remote TNT
  maxFuse: number;
  mesh: THREE.Group;
  blinkTimer: number;
  beepedCount: number;
}

interface ActiveProjectile {
  weaponId: WeaponId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  damage: number;
  blastRadius: number;
  impulse: number;
  life: number;
  maxLife: number;
  bounces: number;
  gravityFactor: number;
  penetrate: boolean;
  hitIds: Set<number>;
  trailTimer: number;
  mesh: THREE.Object3D;
}

interface ParticleSlot {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  scale: number;
  grow: number;
  age: number;
  life: number;
  rot: number;
  vrot: number;
  gravity: number;
  color: number;
}

interface RingEffect {
  active: boolean;
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  age: number;
  life: number;
  maxRadius: number;
  mesh: THREE.Mesh;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMissionComplete: (data: {
    victory: boolean;
    destructionPct: number;
    elapsedSec: number;
    spent: number;
    shotsFired: number;
    barrelsTriggered: number;
    destroyedBlocks: number;
    maxCombo: number;
    failReason?: string;
  }) => void;
}

export interface StartSessionParams {
  mission: MissionDef;
  mode: GameMode;
  weaponUpgrades: Record<WeaponId, WeaponUpgrades>;
  activeWeapon: WeaponId;
  autoSlowMo: boolean;
  gravityScale: number;
  wave?: number;
}

const MATERIAL_ORDER: MaterialKind[] = [
  'concrete',
  'pillar',
  'brick',
  'wood',
  'glass',
  'steel',
  'roof',
  'barrel',
];

const SKY_PRESETS: Record<
  MissionDef['skyPreset'],
  { sky: number; fog: number; sunColor: number; sunInt: number; hemiSky: number; hemiGround: number }
> = {
  day: {
    sky: 0x9ec0dc,
    fog: 0xcfd6dc,
    sunColor: 0xfff0d4,
    sunInt: 2.35,
    hemiSky: 0x9dc2e6,
    hemiGround: 0x6b6052,
  },
  golden: {
    sky: 0xd9a87a,
    fog: 0xd6b898,
    sunColor: 0xffd092,
    sunInt: 2.55,
    hemiSky: 0x8fb0d8,
    hemiGround: 0x664e3d,
  },
  overcast: {
    sky: 0xaab4be,
    fog: 0xb7bec5,
    sunColor: 0xf4f0e8,
    sunInt: 1.85,
    hemiSky: 0xc4ced6,
    hemiGround: 0x5c5b58,
  },
  dusk: {
    sky: 0x3b4860,
    fog: 0x595e72,
    sunColor: 0xff9b63,
    sunInt: 2.1,
    hemiSky: 0x55719c,
    hemiGround: 0x3a322d,
  },
};

export function detectSoftwareGl(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class DemolitionEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private isSoftwareGl: boolean;

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private flashLight: THREE.PointLight;
  private fog: THREE.FogExp2;

  private blockMeshes = new Map<MaterialKind, THREE.InstancedMesh>();
  private blockCapacity: Record<MaterialKind, number> = {
    concrete: 500,
    pillar: 260,
    brick: 420,
    wood: 180,
    glass: 450,
    steel: 340,
    roof: 300,
    barrel: 80,
  };
  private blocks: SimBlock[] = [];
  private blockById = new Map<number, SimBlock>();
  private totalBlocks = 0;
  private destroyedBlocks = 0;

  private charges: PlacedCharge[] = [];
  private nextChargeId = 1;
  private projectiles: ActiveProjectile[] = [];
  private dynamicGroup = new THREE.Group();

  // Particle pools
  private firePool: ParticleSlot[] = [];
  private fireMesh!: THREE.InstancedMesh;
  private smokePool: ParticleSlot[] = [];
  private smokeMesh!: THREE.InstancedMesh;
  private debrisPool: ParticleSlot[] = [];
  private debrisMesh!: THREE.InstancedMesh;
  private fireCursor = 0;
  private smokeCursor = 0;
  private debrisCursor = 0;
  private rings: RingEffect[] = [];

  // Target reticle on building surface
  private reticleGroup = new THREE.Group();
  private reticleRing!: THREE.Mesh;
  private hasHoverHit = false;
  private hoverPoint = new THREE.Vector3(0, 4, 0);
  private hoverNormal = new THREE.Vector3(0, 0, 1);
  private hoverLabel = '';
  private lastRaycastMs = 0;
  private contactShadow!: THREE.Mesh;

  // Game state
  private isTitleTour = true;
  private isPlaying = false;
  private isPaused = false;
  private missionEnded = false;
  private pendingEndTimer = 0;
  private mission: MissionDef = MISSIONS[0];
  private mode: GameMode = 'campaign';
  private weaponUpgrades: Record<WeaponId, WeaponUpgrades> = {} as Record<WeaponId, WeaponUpgrades>;
  private activeWeapon: WeaponId = 'sticky_bomb';
  private autoSlowMo = true;
  private gravityScale = 1.0;
  private wave = 1;

  private spent = 0;
  private budgetTotal = 2400;
  private elapsedSec = 0;
  private timeRemaining: number | null = null;
  private shotsFired = 0;
  private barrelsTriggered = 0;
  private cooldownTimer = 0;
  private activeCooldownMax = 0.45;
  private comboCount = 0;
  private maxCombo = 0;
  private comboTimer = 0;

  private manualSlowMo = false;
  private autoSlowMoTimer = 0;
  private slowMoEnergy = 1.0;
  private hitstopTimer = 0;
  private trauma = 0;
  private flashTimer = 0;
  private titleAngle = 0.55;

  // Camera state
  private cameraMode: CameraMode = 'orbit';
  private orbitYaw = 0.55;
  private orbitPitch = 0.36;
  private orbitDist = 30;
  private targetOrbitYaw = 0.55;
  private targetOrbitPitch = 0.36;
  private targetOrbitDist = 30;
  private orbitCenter = new THREE.Vector3(0, 6.5, 0);
  private fpsPos = new THREE.Vector3(0, 2.4, 24);
  private fpsYaw = 0;
  private fpsPitch = 0.14;
  private camPosCurrent = new THREE.Vector3(16, 14, 26);
  private camLookCurrent = new THREE.Vector3(0, 6, 0);
  private sensitivity = 1.0;

  // Input state
  private pointerDown = false;
  private pointerMoved = false;
  private pointerButton = 0;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private lastPointerX = 0;
  private lastPointerY = 0;
  private keys = new Set<string>();
  private resizeObserver: ResizeObserver;

  // Loop
  private frameId = 0;
  private lastTime = 0;
  private lastHudPush = 0;
  private disposed = false;

  // Shared geometries/materials for projectiles & props
  private projSphereGeo = new THREE.SphereGeometry(0.6, 14, 10);
  private projCylGeo = new THREE.CylinderGeometry(0.22, 0.28, 1.3, 10);
  private barrelGeo = new THREE.CylinderGeometry(0.55, 0.55, 1.44, 14);
  private chargeMatRed = new THREE.MeshStandardMaterial({
    color: 0xdc2626,
    roughness: 0.45,
    metalness: 0.2,
    emissive: 0x000000,
  });
  private chargeMatYellow = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.35,
    metalness: 0.4,
    emissive: 0x000000,
  });
  private ironMat = new THREE.MeshStandardMaterial({
    color: 0x262a30,
    roughness: 0.3,
    metalness: 0.88,
  });
  private activeWreckingRope: THREE.Line | null = null;
  private craneHookGroup = new THREE.Group();

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareGl();

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(SKY_PRESETS.day.sky);
    this.fog = new THREE.FogExp2(SKY_PRESETS.day.fog, 0.0085);
    this.scene.fog = this.fog;

    const width = Math.max(320, container.clientWidth || window.innerWidth);
    const height = Math.max(240, container.clientHeight || window.innerHeight);

    this.camera = new THREE.PerspectiveCamera(48, width / height, 0.4, 380);
    this.camera.position.copy(this.camPosCurrent);

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: false,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height, false);
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.style.display = 'block';
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    // Zero-dependency studio PBR environment reflection on all devices
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    // Warm/cool 3-point outdoor rig
    this.hemiLight = new THREE.HemisphereLight(
      SKY_PRESETS.day.hemiSky,
      SKY_PRESETS.day.hemiGround,
      0.85
    );
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight(SKY_PRESETS.day.sunColor, SKY_PRESETS.day.sunInt);
    this.sunLight.position.set(36, 52, 28);
    if (!this.isSoftwareGl) {
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
      this.sunLight.shadow.camera.near = 10;
      this.sunLight.shadow.camera.far = 140;
      const d = 34;
      this.sunLight.shadow.camera.left = -d;
      this.sunLight.shadow.camera.right = d;
      this.sunLight.shadow.camera.top = d;
      this.sunLight.shadow.camera.bottom = -d;
      this.sunLight.shadow.bias = -0.0006;
      this.sunLight.shadow.normalBias = 0.03;
    }
    this.scene.add(this.sunLight);

    const rimLight = new THREE.DirectionalLight(0x9ec5ea, 0.55);
    rimLight.position.set(-34, 24, -30);
    this.scene.add(rimLight);

    this.flashLight = new THREE.PointLight(0xff8a2b, 0, 42, 1.4);
    this.scene.add(this.flashLight);

    this.scene.add(this.dynamicGroup);

    this.buildEnvironment();
    this.initBlockMeshes();
    this.initParticlePools();
    this.initReticle();
    this.loadBuilding('house');

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    this.bindEvents();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(this.container);

    // Render one immediate initial frame so fresh navigations never show a blank canvas
    this.camera.position.set(32, 22, 46);
    this.camera.lookAt(-4, 12, 0);
    this.renderer.render(this.scene, this.camera);

    this.lastTime = performance.now();
    this.scheduleNextFrame();
  }

  private buildEnvironment(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const groundTex = createGroundTexture(maxAniso);
    const groundMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: groundTex.map,
      bumpMap: groundTex.bumpMap,
      bumpScale: 0.14,
      roughness: 0.92,
      metalness: 0.04,
    });
    const ground = new THREE.Mesh(new THREE.CircleGeometry(190, 48), groundMat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    this.scene.add(ground);

    // Demolition hazard concrete pad raised slightly to prevent z-fighting
    const padTex = createHazardPadTexture(maxAniso);
    const padMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: padTex,
      roughness: 0.85,
      metalness: 0.06,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    const pad = new THREE.Mesh(new THREE.BoxGeometry(36, 0.08, 28), padMat);
    pad.position.y = -0.02;
    pad.receiveShadow = true;
    this.scene.add(pad);

    // Soft contact shadow directly under building footprint
    const csTex = createContactShadowTexture();
    const csMat = new THREE.MeshBasicMaterial({
      map: csTex,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    this.contactShadow = new THREE.Mesh(new THREE.PlaneGeometry(24, 20), csMat);
    this.contactShadow.rotation.x = -Math.PI / 2;
    this.contactShadow.position.y = 0.04;
    this.scene.add(this.contactShadow);

    // Perimeter concrete jersey barriers
    const barrierMat = new THREE.MeshStandardMaterial({
      color: 0x9b9992,
      roughness: 0.88,
      metalness: 0.05,
    });
    const barrierGeo = new THREE.BoxGeometry(3.8, 1.0, 0.72);
    const barrierOffsets: Array<[number, number, number]> = [
      [-14, 15.5, 0],
      [-9, 15.5, 0],
      [9, 15.5, 0],
      [14, 15.5, 0],
      [-14, -15.5, 0],
      [-9, -15.5, 0],
      [9, -15.5, 0],
      [14, -15.5, 0],
      [-19.5, -6, Math.PI / 2],
      [-19.5, 6, Math.PI / 2],
      [19.5, -6, Math.PI / 2],
      [19.5, 6, Math.PI / 2],
    ];
    for (const [bx, bz, rot] of barrierOffsets) {
      const m = new THREE.Mesh(barrierGeo, barrierMat);
      m.position.set(bx, 0.5, bz);
      m.rotation.y = rot;
      m.castShadow = !this.isSoftwareGl;
      m.receiveShadow = true;
      this.scene.add(m);
    }

    // Safety cones (composite base + orange cone + white collar)
    const coneMat = new THREE.MeshStandardMaterial({ color: 0xe85d04, roughness: 0.45 });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.35 });
    const conePositions: Array<[number, number]> = [
      [-6.2, 15.2],
      [6.2, 15.2],
      [-17.2, 13.5],
      [17.2, 13.5],
      [17.2, -13.5],
    ];
    for (const [cx, cz] of conePositions) {
      const cg = new THREE.Group();
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.1, 0.68), this.ironMat);
      base.position.y = 0.05;
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.85, 10), coneMat);
      cone.position.y = 0.52;
      const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.18, 0.14, 10), collarMat);
      collar.position.y = 0.62;
      cg.add(base, cone, collar);
      cg.position.set(cx, 0, cz);
      this.scene.add(cg);
    }

    // Heroic tower crane silhouette (composite 8-part model)
    this.buildTowerCrane(-26, -16);

    // Distant skyline silhouettes with lit window grids fading into horizon fog
    const skyTex = createBlockAlbedoTexture('skyline', maxAniso);
    const skylineMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: skyTex,
      roughness: 0.85,
      metalness: 0.12,
    });
    const skylineGeo = new THREE.BoxGeometry(1, 1, 1);
    const city = new THREE.InstancedMesh(skylineGeo, skylineMat, 36);
    for (let i = 0; i < 36; i++) {
      const ang = (i / 36) * Math.PI * 2 + 0.1;
      const dist = 78 + (i % 5) * 14;
      const w = 7 + (i % 4) * 3.5;
      const d = 7 + ((i + 2) % 3) * 3.5;
      const h = 14 + Math.abs(Math.sin(i * 1.9)) * 42;
      _vecA.set(Math.cos(ang) * dist, h * 0.5, Math.sin(ang) * dist);
      _quat.identity();
      _vecB.set(w, h, d);
      _mat4.compose(_vecA, _quat, _vecB);
      city.setMatrixAt(i, _mat4);
      _color.setHex(i % 3 === 0 ? 0x6f7882 : i % 3 === 1 ? 0x7c848c : 0x666f78);
      city.setColorAt(i, _color);
    }
    city.instanceMatrix.needsUpdate = true;
    if (city.instanceColor) city.instanceColor.needsUpdate = true;
    city.computeBoundingSphere();
    this.scene.add(city);

    // Stylized perimeter trees (grounded composite trunk + foliage crown)
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4330, roughness: 0.95 });
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4b6b46, roughness: 0.85 });
    const treeCoords: Array<[number, number, number]> = [
      [-28, 12, 1.1],
      [-32, 3, 0.9],
      [-22, 24, 1.2],
      [27, 14, 1.05],
      [30, -4, 1.15],
      [24, -22, 0.95],
      [-10, -28, 1.1],
      [10, -26, 1.0],
    ];
    for (const [tx, tz, sc] of treeCoords) {
      const tg = new THREE.Group();
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.42, 3.2, 8), trunkMat);
      trunk.position.y = 1.6;
      const crown1 = new THREE.Mesh(new THREE.DodecahedronGeometry(2.2, 0), leafMat);
      crown1.position.y = 4.2;
      const crown2 = new THREE.Mesh(new THREE.DodecahedronGeometry(1.5, 0), leafMat);
      crown2.position.set(0.9, 5.2, 0.5);
      tg.add(trunk, crown1, crown2);
      tg.scale.setScalar(sc);
      tg.position.set(tx, 0, tz);
      this.scene.add(tg);
    }

    // Floodlight poles around yard corners
    const poleMat = new THREE.MeshStandardMaterial({
      color: 0x3b4149,
      roughness: 0.4,
      metalness: 0.8,
    });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff3d6,
      emissive: 0xffd28a,
      emissiveIntensity: 0.9,
      roughness: 0.2,
    });
    for (const [px, pz] of [
      [-18, 16],
      [18, 16],
    ]) {
      const pg = new THREE.Group();
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.22, 11, 8), poleMat);
      pole.position.y = 5.5;
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.45, 0.6), poleMat);
      head.position.set(0, 11.1, 0.2);
      head.rotation.x = 0.45;
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.24, 0.1), bulbMat);
      lamp.position.set(0, 11.05, 0.52);
      lamp.rotation.x = 0.45;
      pg.add(pole, head, lamp);
      pg.position.set(px, 0, pz);
      pg.lookAt(0, 0, 0);
      this.scene.add(pg);
    }
  }

  private buildTowerCrane(x: number, z: number): void {
    const g = new THREE.Group();
    const craneMat = new THREE.MeshStandardMaterial({
      color: 0xe09619,
      roughness: 0.42,
      metalness: 0.55,
    });
    const darkMat = new THREE.MeshStandardMaterial({
      color: 0x2a2f36,
      roughness: 0.4,
      metalness: 0.72,
    });
    const cabGlass = new THREE.MeshStandardMaterial({
      color: 0x89bad2,
      roughness: 0.12,
      metalness: 0.4,
    });

    // Concrete ballast pad
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(4.4, 1.2, 4.4), darkMat);
    plinth.position.y = 0.6;
    g.add(plinth);

    // Lattice mast built from 4 vertical rails + crossbars
    const mastH = 34;
    for (const dx of [-0.75, 0.75]) {
      for (const dz of [-0.75, 0.75]) {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(0.28, mastH, 0.28), craneMat);
        rail.position.set(dx, mastH * 0.5 + 1.2, dz);
        g.add(rail);
      }
    }
    for (let y = 4; y <= mastH; y += 3.6) {
      const rung = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.2, 1.7), craneMat);
      rung.position.set(0, y, 0);
      g.add(rung);
    }

    // Operator cab
    const cab = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.3, 2.2), craneMat);
    cab.position.set(1.2, mastH + 1.2, 0.8);
    const win = new THREE.Mesh(new THREE.BoxGeometry(1.6, 1.1, 2.3), cabGlass);
    win.position.set(1.2, mastH + 1.4, 0.8);
    g.add(cab, win);

    // Horizontal jib boom
    const jib = new THREE.Mesh(new THREE.BoxGeometry(30, 1.1, 1.2), craneMat);
    jib.position.set(8, mastH + 3.0, 0);
    g.add(jib);

    // Counterweight
    const weight = new THREE.Mesh(new THREE.BoxGeometry(3.8, 2.2, 2.2), darkMat);
    weight.position.set(-7, mastH + 2.4, 0);
    g.add(weight);

    // Top apex peak
    const apex = new THREE.Mesh(new THREE.ConeGeometry(1.2, 5.2, 4), craneMat);
    apex.position.set(0, mastH + 6.0, 0);
    apex.rotation.y = Math.PI / 4;
    g.add(apex);

    // Swaying hook cable
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 12, 6), darkMat);
    cable.position.y = -6;
    const hook = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.9, 0.8), darkMat);
    hook.position.y = -12;
    this.craneHookGroup.add(cable, hook);
    this.craneHookGroup.position.set(17, mastH + 2.5, 0);
    g.add(this.craneHookGroup);

    g.position.set(x, 0, z);
    g.rotation.y = -0.35;
    this.scene.add(g);
  }

  private initBlockMeshes(): void {
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    const concreteBump = createBlockBumpTexture('concrete');
    const brickBump = createBlockBumpTexture('brick');
    const woodBump = createBlockBumpTexture('wood');
    const steelBump = createBlockBumpTexture('steel');

    const concreteMap = createBlockAlbedoTexture('concrete', maxAniso);
    const brickMap = createBlockAlbedoTexture('brick', maxAniso);
    const woodMap = createBlockAlbedoTexture('wood', maxAniso);
    const steelMap = createBlockAlbedoTexture('steel', maxAniso);
    const glassMap = createBlockAlbedoTexture('glass', maxAniso);
    const barrelMap = createBlockAlbedoTexture('barrel', maxAniso);

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);

    const mats: Record<MaterialKind, THREE.Material> = {
      concrete: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: concreteMap,
        bumpMap: concreteBump,
        bumpScale: 0.06,
        roughness: 0.84,
        metalness: 0.05,
      }),
      pillar: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: concreteMap,
        bumpMap: concreteBump,
        bumpScale: 0.09,
        roughness: 0.78,
        metalness: 0.12,
      }),
      brick: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: brickMap,
        bumpMap: brickBump,
        bumpScale: 0.14,
        roughness: 0.88,
        metalness: 0.02,
      }),
      wood: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: woodMap,
        bumpMap: woodBump,
        bumpScale: 0.09,
        roughness: 0.76,
        metalness: 0.02,
      }),
      glass: new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: glassMap,
        roughness: 0.1,
        metalness: 0.18,
        transparent: true,
        opacity: 0.76,
        clearcoat: 1.0,
      }),
      steel: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: steelMap,
        bumpMap: steelBump,
        bumpScale: 0.08,
        roughness: 0.34,
        metalness: 0.78,
      }),
      roof: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: concreteMap,
        bumpMap: steelBump,
        bumpScale: 0.08,
        roughness: 0.62,
        metalness: 0.32,
      }),
      barrel: new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: barrelMap,
        roughness: 0.36,
        metalness: 0.48,
        emissive: 0x3b0b08,
        emissiveIntensity: 0.25,
      }),
    };

    for (const kind of MATERIAL_ORDER) {
      const geo = kind === 'barrel' ? this.barrelGeo : boxGeo;
      const mesh = new THREE.InstancedMesh(geo, mats[kind], this.blockCapacity[kind]);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = !this.isSoftwareGl && kind !== 'glass';
      mesh.receiveShadow = kind !== 'glass';
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.blockMeshes.set(kind, mesh);
      this.scene.add(mesh);
    }
  }

  private initParticlePools(): void {
    const fireMax = 180;
    const smokeMax = 240;
    const debrisMax = 260;

    const fireGeo = new THREE.IcosahedronGeometry(0.65, 1);
    const fireMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
    });
    this.fireMesh = new THREE.InstancedMesh(fireGeo, fireMat, fireMax);
    this.fireMesh.frustumCulled = false;
    this.fireMesh.count = fireMax;
    this.scene.add(this.fireMesh);

    const smokeGeo = new THREE.DodecahedronGeometry(0.85, 0);
    const smokeMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1.0,
      metalness: 0.0,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    this.smokeMesh = new THREE.InstancedMesh(smokeGeo, smokeMat, smokeMax);
    this.smokeMesh.frustumCulled = false;
    this.smokeMesh.count = smokeMax;
    this.scene.add(this.smokeMesh);

    const debrisGeo = new THREE.BoxGeometry(0.45, 0.35, 0.52);
    const debrisMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.85,
      metalness: 0.1,
    });
    this.debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, debrisMax);
    this.debrisMesh.frustumCulled = false;
    this.debrisMesh.count = debrisMax;
    this.scene.add(this.debrisMesh);

    _mat4.makeScale(0, 0, 0);
    for (let i = 0; i < fireMax; i++) {
      this.firePool.push(this.emptyParticle());
      this.fireMesh.setMatrixAt(i, _mat4);
      this.fireMesh.setColorAt(i, _color.setHex(0xff9933));
    }
    for (let i = 0; i < smokeMax; i++) {
      this.smokePool.push(this.emptyParticle());
      this.smokeMesh.setMatrixAt(i, _mat4);
      this.smokeMesh.setColorAt(i, _color.setHex(0x88847e));
    }
    for (let i = 0; i < debrisMax; i++) {
      this.debrisPool.push(this.emptyParticle());
      this.debrisMesh.setMatrixAt(i, _mat4);
      this.debrisMesh.setColorAt(i, _color.setHex(0x8a8780));
    }

    // Shockwave ring pool
    const ringGeo = new THREE.RingGeometry(0.75, 1.0, 28);
    for (let i = 0; i < 8; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0xffd280,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const m = new THREE.Mesh(ringGeo, mat);
      m.visible = false;
      this.scene.add(m);
      this.rings.push({
        active: false,
        x: 0,
        y: 0,
        z: 0,
        nx: 0,
        ny: 1,
        nz: 0,
        age: 0,
        life: 0.5,
        maxRadius: 8,
        mesh: m,
      });
    }
  }

  private emptyParticle(): ParticleSlot {
    return {
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      scale: 0,
      grow: 0,
      age: 0,
      life: 1,
      rot: 0,
      vrot: 0,
      gravity: 0,
      color: 0xffffff,
    };
  }

  private initReticle(): void {
    const ringGeo = new THREE.RingGeometry(0.88, 1.02, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.reticleRing = new THREE.Mesh(ringGeo, ringMat);
    const dot = new THREE.Mesh(
      new THREE.CircleGeometry(0.14, 14),
      new THREE.MeshBasicMaterial({
        color: 0xf4f1ea,
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    this.reticleGroup.add(this.reticleRing, dot);
    this.reticleGroup.visible = false;
    this.scene.add(this.reticleGroup);
  }

  private applySkyPreset(preset: MissionDef['skyPreset']): void {
    const cfg = SKY_PRESETS[preset];
    this.scene.background = new THREE.Color(cfg.sky);
    this.fog.color.setHex(cfg.fog);
    this.sunLight.color.setHex(cfg.sunColor);
    this.sunLight.intensity = cfg.sunInt;
    this.hemiLight.color.setHex(cfg.hemiSky);
    this.hemiLight.groundColor.setHex(cfg.hemiGround);
  }

  public loadBuilding(buildingId: MissionDef['buildingId']): void {
    this.clearDynamicActors();
    const blueprints = buildStructure(buildingId);

    this.blocks = [];
    this.blockById.clear();
    const counters: Record<MaterialKind, number> = {
      concrete: 0,
      pillar: 0,
      brick: 0,
      wood: 0,
      glass: 0,
      steel: 0,
      roof: 0,
      barrel: 0,
    };

    for (const bp of blueprints) {
      const cap = this.blockCapacity[bp.material];
      if (counters[bp.material] >= cap) continue;
      const slot = counters[bp.material]++;
      const blk: SimBlock = {
        ...bp,
        batch: bp.material,
        slot,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        avx: 0,
        avy: 0,
        avz: 0,
        dynamic: false,
        settled: false,
        flashTimer: 0,
        burnTimer: 0,
        life: 16,
        fadeOut: false,
        hitCount: 0,
      };
      this.blocks.push(blk);
      this.blockById.set(blk.id, blk);
    }

    for (const kind of MATERIAL_ORDER) {
      const mesh = this.blockMeshes.get(kind)!;
      mesh.count = counters[kind];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }

    // Center camera around structure height
    let maxY = 8;
    let maxX = 6;
    for (const b of this.blocks) {
      if (b.y + b.sy * 0.5 > maxY) maxY = b.y + b.sy * 0.5;
      if (Math.abs(b.x) > maxX) maxX = Math.abs(b.x);
    }
    this.orbitCenter.set(0, Math.max(4.5, maxY * 0.42), 0);
    this.contactShadow.scale.set(Math.max(1, maxX / 8), Math.max(1, maxX / 10), 1);

    this.totalBlocks = this.blocks.filter((b) => b.material !== 'barrel').length;
    this.destroyedBlocks = 0;
    this.syncAllBlockInstances();
  }

  private clearDynamicActors(): void {
    for (const c of this.charges) {
      this.dynamicGroup.remove(c.mesh);
    }
    this.charges = [];
    for (const p of this.projectiles) {
      this.dynamicGroup.remove(p.mesh);
    }
    this.projectiles = [];
    if (this.activeWreckingRope) {
      this.dynamicGroup.remove(this.activeWreckingRope);
      this.activeWreckingRope.geometry.dispose();
      this.activeWreckingRope = null;
    }
    for (const r of this.rings) {
      r.active = false;
      r.mesh.visible = false;
    }
    for (const p of this.firePool) p.active = false;
    for (const p of this.smokePool) p.active = false;
    for (const p of this.debrisPool) p.active = false;
  }

  public setTitleMode(active: boolean): void {
    this.isTitleTour = active;
    if (active) {
      this.isPlaying = false;
      this.isPaused = false;
      this.missionEnded = false;
      this.reticleGroup.visible = false;
      this.applySkyPreset('golden');
      this.loadBuilding('skyscraper');
    }
  }

  public startSession(params: StartSessionParams): void {
    this.mission = params.mission;
    this.mode = params.mode;
    this.weaponUpgrades = params.weaponUpgrades;
    this.activeWeapon = params.activeWeapon;
    this.autoSlowMo = params.autoSlowMo;
    this.gravityScale = params.gravityScale;
    this.wave = params.wave ?? 1;

    this.isTitleTour = false;
    this.isPlaying = true;
    this.isPaused = false;
    this.missionEnded = false;
    this.pendingEndTimer = 0;
    this.spent = 0;
    this.budgetTotal =
      params.mode === 'free' || params.mode === 'sandbox' ? 999999 : params.mission.budget;
    this.elapsedSec = 0;
    this.timeRemaining =
      params.mode === 'free' || params.mode === 'sandbox'
        ? null
        : params.mode === 'time'
          ? Math.max(45, Math.round((params.mission.timeLimit ?? 110) * 0.62))
          : params.mode === 'survival'
            ? 85
            : params.mission.timeLimit;
    this.shotsFired = 0;
    this.barrelsTriggered = 0;
    this.cooldownTimer = 0;
    this.comboCount = 0;
    this.maxCombo = 0;
    this.comboTimer = 0;
    this.manualSlowMo = false;
    this.autoSlowMoTimer = 0;
    this.slowMoEnergy = 1.0;
    this.trauma = 0;
    this.hitstopTimer = 0;
    this.keys.clear();
    this.pointerDown = false;

    this.applySkyPreset(params.mission.skyPreset);
    this.loadBuilding(params.mission.buildingId);

    this.cameraMode = 'orbit';
    this.targetOrbitYaw = 0.56;
    this.targetOrbitPitch = 0.34;
    this.targetOrbitDist = params.mission.cameraDistance;
    this.orbitYaw = this.targetOrbitYaw;
    this.orbitPitch = this.targetOrbitPitch;
    this.orbitDist = this.targetOrbitDist;
    this.fpsPos.set(0, 2.5, Math.max(18, params.mission.cameraDistance * 0.72));
    this.fpsYaw = 0;
    this.fpsPitch = 0.22;

    this.pushHud(true);
  }

  public setPaused(paused: boolean): void {
    this.isPaused = paused;
    if (paused) {
      this.keys.clear();
      this.pointerDown = false;
    }
  }

  public setActiveWeapon(weaponId: WeaponId): void {
    this.activeWeapon = weaponId;
    this.pushHud(true);
  }

  public setCameraMode(mode: CameraMode): void {
    this.cameraMode = mode;
    this.pushHud(true);
  }

  public cycleCameraMode(): CameraMode {
    const order: CameraMode[] = ['orbit', 'fps', 'hero'];
    const idx = (order.indexOf(this.cameraMode) + 1) % order.length;
    this.cameraMode = order[idx];
    this.pushHud(true);
    return this.cameraMode;
  }

  public setManualSlowMo(enabled: boolean): void {
    this.manualSlowMo = enabled;
    this.pushHud(true);
  }

  public setGravityScale(scale: number): void {
    this.gravityScale = Math.max(0.25, Math.min(2.0, scale));
    this.pushHud(true);
  }

  public setSensitivity(sens: number): void {
    this.sensitivity = sens;
  }

  public setAutoSlowMo(enabled: boolean): void {
    this.autoSlowMo = enabled;
  }

  public detonateAllRemoteCharges(): number {
    const remote = this.charges.filter((c) => c.fuse < 0);
    if (remote.length === 0) return 0;
    this.charges = this.charges.filter((c) => c.fuse >= 0);
    remote.forEach((c, idx) => {
      this.dynamicGroup.remove(c.mesh);
      // Slight staggered pop feel
      if (idx === 0) {
        this.triggerExplosion(c.x, c.y, c.z, c.weaponId, c.damage, c.blastRadius, c.impulse);
      } else {
        window.setTimeout(() => {
          if (!this.disposed && this.isPlaying) {
            this.triggerExplosion(c.x, c.y, c.z, c.weaponId, c.damage, c.blastRadius, c.impulse);
          }
        }, idx * 75);
      }
    });
    this.pushHud(true);
    return remote.length;
  }

  public spawnSandboxBarrels(): void {
    if (this.blocks.length === 0) return;
    const barrelMesh = this.blockMeshes.get('barrel')!;
    let added = 0;
    for (let i = 0; i < 4; i++) {
      if (barrelMesh.count >= this.blockCapacity.barrel) break;
      const angle = Math.random() * Math.PI * 2;
      const r = 3 + Math.random() * 6;
      const x = Math.cos(angle) * r;
      const z = Math.sin(angle) * r;
      this.addLiveBarrel(x, 0.72, z);
      added++;
    }
    if (added > 0) {
      audio.playClick();
      this.syncAllBlockInstances();
    }
  }

  public finishMissionNow(): void {
    if (!this.isPlaying || this.missionEnded) return;
    const pct = computeDestructionPercent(this.totalBlocks, this.destroyedBlocks);
    this.concludeMission(pct >= this.mission.targetPercent, pct >= this.mission.targetPercent ? undefined : 'Ended early before target');
  }

  private addLiveBarrel(x: number, y: number, z: number): void {
    const barrelMesh = this.blockMeshes.get('barrel')!;
    if (barrelMesh.count >= this.blockCapacity.barrel) return;
    const slot = barrelMesh.count;
    barrelMesh.count = slot + 1;
    const id = 10000 + Math.floor(Math.random() * 900000);
    const blk: SimBlock = {
      id,
      gx: Math.round(x / 2),
      gy: Math.max(0, Math.floor(y / 2)),
      gz: Math.round(z / 2),
      x,
      y,
      z,
      sx: 1.1,
      sy: 1.44,
      sz: 1.1,
      material: 'barrel',
      maxHp: 35,
      hp: 35,
      mass: 0.9,
      color: 0xd83428,
      isGround: y < 1.2,
      isStructural: false,
      intact: true,
      collapsed: false,
      batch: 'barrel',
      slot,
      vx: 0,
      vy: 0,
      vz: 0,
      rx: 0,
      ry: 0,
      rz: 0,
      avx: 0,
      avy: 0,
      avz: 0,
      dynamic: false,
      settled: false,
      flashTimer: 0,
      burnTimer: 0,
      life: 30,
      fadeOut: false,
      hitCount: 0,
    };
    this.blocks.push(blk);
    this.blockById.set(id, blk);
  }

  private syncAllBlockInstances(): void {
    const meshesUpdated = new Set<MaterialKind>();
    for (const b of this.blocks) {
      this.writeBlockInstance(b);
      meshesUpdated.add(b.batch);
    }
    for (const kind of meshesUpdated) {
      const mesh = this.blockMeshes.get(kind)!;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private writeBlockInstance(b: SimBlock): void {
    const mesh = this.blockMeshes.get(b.batch)!;
    if (b.slot >= this.blockCapacity[b.batch]) return;
    if (!b.intact && !b.dynamic) {
      _mat4.makeScale(0, 0, 0);
      mesh.setMatrixAt(b.slot, _mat4);
      return;
    }
    const fadeScale = b.fadeOut ? Math.max(0, Math.min(1, b.life / 1.5)) : 1;
    _vecA.set(b.x, b.y, b.z);
    _euler.set(b.rx, b.ry, b.rz);
    _quat.setFromEuler(_euler);
    if (b.material === 'barrel') {
      _vecB.set(fadeScale, fadeScale, fadeScale);
    } else {
      _vecB.set(b.sx * fadeScale, b.sy * fadeScale, b.sz * fadeScale);
    }
    _mat4.compose(_vecA, _quat, _vecB);
    mesh.setMatrixAt(b.slot, _mat4);

    // Progressive damage darkening / scorch + hit flash
    const dmgRatio = 1 - Math.max(0, b.hp) / Math.max(1, b.maxHp);
    _color.setHex(b.color);
    if (dmgRatio > 0.15) {
      _color.lerp(_color.clone().setHex(0x2d2926), Math.min(0.65, dmgRatio * 0.72));
    }
    if (b.flashTimer > 0) {
      _color.lerp(_color.clone().setHex(0xfff1cc), Math.min(1, b.flashTimer * 18));
    }
    mesh.setColorAt(b.slot, _color);
  }

  private raycastTarget(clientX: number, clientY: number): {
    hit: boolean;
    point: THREE.Vector3;
    normal: THREE.Vector3;
    block: SimBlock | null;
  } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const nx = ((clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    const ny = -((clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;

    _vecA.set(nx, ny, 0.5).unproject(this.camera);
    _rayOrigin.copy(this.camera.position);
    _rayDir.copy(_vecA).sub(_rayOrigin).normalize();

    let bestT = Infinity;
    let bestBlock: SimBlock | null = null;
    const bestNormal = new THREE.Vector3(0, 1, 0);

    // Slab intersection against intact AABB blocks (super fast & accurate)
    for (const b of this.blocks) {
      if (!b.intact) continue;
      const hx = b.sx * 0.52;
      const hy = b.sy * 0.52;
      const hz = b.sz * 0.52;
      const minX = b.x - hx;
      const maxX = b.x + hx;
      const minY = b.y - hy;
      const maxY = b.y + hy;
      const minZ = b.z - hz;
      const maxZ = b.z + hz;

      let tmin = -Infinity;
      let tmax = Infinity;
      let hitAxis = 0;
      let hitSign = 1;

      if (Math.abs(_rayDir.x) > 1e-6) {
        const tx1 = (minX - _rayOrigin.x) / _rayDir.x;
        const tx2 = (maxX - _rayOrigin.x) / _rayDir.x;
        const tn = Math.min(tx1, tx2);
        const tf = Math.max(tx1, tx2);
        if (tn > tmin) {
          tmin = tn;
          hitAxis = 0;
          hitSign = _rayDir.x > 0 ? -1 : 1;
        }
        tmax = Math.min(tmax, tf);
      } else if (_rayOrigin.x < minX || _rayOrigin.x > maxX) {
        continue;
      }

      if (Math.abs(_rayDir.y) > 1e-6) {
        const ty1 = (minY - _rayOrigin.y) / _rayDir.y;
        const ty2 = (maxY - _rayOrigin.y) / _rayDir.y;
        const tn = Math.min(ty1, ty2);
        const tf = Math.max(ty1, ty2);
        if (tn > tmin) {
          tmin = tn;
          hitAxis = 1;
          hitSign = _rayDir.y > 0 ? -1 : 1;
        }
        tmax = Math.min(tmax, tf);
      } else if (_rayOrigin.y < minY || _rayOrigin.y > maxY) {
        continue;
      }

      if (Math.abs(_rayDir.z) > 1e-6) {
        const tz1 = (minZ - _rayOrigin.z) / _rayDir.z;
        const tz2 = (maxZ - _rayOrigin.z) / _rayDir.z;
        const tn = Math.min(tz1, tz2);
        const tf = Math.max(tz1, tz2);
        if (tn > tmin) {
          tmin = tn;
          hitAxis = 2;
          hitSign = _rayDir.z > 0 ? -1 : 1;
        }
        tmax = Math.min(tmax, tf);
      } else if (_rayOrigin.z < minZ || _rayOrigin.z > maxZ) {
        continue;
      }

      if (tmax >= tmin && tmin > 0.2 && tmin < bestT) {
        bestT = tmin;
        bestBlock = b;
        bestNormal.set(
          hitAxis === 0 ? hitSign : 0,
          hitAxis === 1 ? hitSign : 0,
          hitAxis === 2 ? hitSign : 0
        );
      }
    }

    if (bestBlock) {
      const point = _rayOrigin.clone().addScaledVector(_rayDir, bestT);
      return { hit: true, point, normal: bestNormal, block: bestBlock };
    }

    // Fallback to ground plane hit
    const ray = new THREE.Ray(_rayOrigin, _rayDir);
    const groundHit = new THREE.Vector3();
    if (ray.intersectPlane(_groundPlane, groundHit) && groundHit.length() < 42) {
      return {
        hit: true,
        point: groundHit,
        normal: new THREE.Vector3(0, 1, 0),
        block: null,
      };
    }

    return {
      hit: false,
      point: new THREE.Vector3(),
      normal: new THREE.Vector3(0, 1, 0),
      block: null,
    };
  }

  private fireAtScreenPoint(clientX: number, clientY: number): void {
    if (!this.isPlaying || this.isPaused || this.missionEnded) return;
    if (this.cooldownTimer > 0) return;

    const def = WEAPON_MAP[this.activeWeapon];
    const stats = computeWeaponStats(this.activeWeapon, this.weaponUpgrades[this.activeWeapon]);

    const cost = this.mode === 'free' || this.mode === 'sandbox' ? 0 : stats.shotCost;
    if (this.mode !== 'free' && this.mode !== 'sandbox' && this.spent + cost > this.budgetTotal) {
      audio.playBeep(260);
      return;
    }

    const res = this.raycastTarget(clientX, clientY);
    if (!res.hit) return;

    // Slight inaccuracy spread scaled by upgrade level
    const spread = (1 - stats.accuracy) * 2.2;
    const tx = res.point.x + (Math.random() - 0.5) * spread;
    const ty = Math.max(0.2, res.point.y + (Math.random() - 0.5) * spread);
    const tz = res.point.z + (Math.random() - 0.5) * spread;

    this.spent += cost;
    this.shotsFired += 1;
    this.cooldownTimer = stats.cooldown;
    this.activeCooldownMax = stats.cooldown;

    audio.unlock();
    audio.playLaunch(this.activeWeapon);

    switch (def.delivery) {
      case 'attach':
      case 'shaped':
      case 'remote_block': {
        this.placeCharge(
          this.activeWeapon,
          tx + res.normal.x * 0.28,
          ty + res.normal.y * 0.28,
          tz + res.normal.z * 0.28,
          res.normal.x,
          res.normal.y,
          res.normal.z,
          stats.damage,
          stats.blastRadius,
          stats.impulse,
          def.delivery === 'remote_block' ? -1 : def.fuseSeconds ?? 1.6
        );
        break;
      }

      case 'barrel': {
        this.addLiveBarrel(tx, Math.max(0.75, ty + 0.6), tz);
        this.syncAllBlockInstances();
        break;
      }

      case 'instant_ram': {
        // Seismic ram immediately pulverizes target spot with shockwave
        this.spawnRing(tx, ty, tz, res.normal.x, res.normal.y, res.normal.z, stats.blastRadius * 1.45, 0xf59e0b);
        this.triggerExplosion(tx, ty, tz, this.activeWeapon, stats.damage, stats.blastRadius, stats.impulse);
        break;
      }

      case 'ballistic':
      case 'rocket':
      case 'grenade':
      case 'wrecking_ball': {
        this.spawnProjectile(
          this.activeWeapon,
          tx,
          ty,
          tz,
          stats.damage,
          stats.blastRadius,
          stats.impulse
        );
        break;
      }

      case 'missile_salvo': {
        for (let i = 0; i < 3; i++) {
          const ox = tx + (Math.random() - 0.5) * 5.2;
          const oz = tz + (Math.random() - 0.5) * 5.2;
          this.spawnOverheadMissile(
            ox,
            Math.max(1, ty),
            oz,
            i * 0.16,
            stats.damage,
            stats.blastRadius,
            stats.impulse
          );
        }
        break;
      }
    }

    this.pushHud(true);
  }

  private placeCharge(
    weaponId: WeaponId,
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    damage: number,
    blastRadius: number,
    impulse: number,
    fuse: number
  ): void {
    const g = new THREE.Group();
    if (weaponId === 'tnt') {
      for (let i = -1; i <= 1; i++) {
        const stick = new THREE.Mesh(
          new THREE.CylinderGeometry(0.14, 0.14, 0.78, 8),
          this.chargeMatRed
        );
        stick.position.x = i * 0.28;
        stick.rotation.z = Math.PI / 2;
        g.add(stick);
      }
    } else if (weaponId === 'demo_charge') {
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.36, 0.55), this.chargeMatYellow);
      g.add(box);
    } else {
      const puck = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.26, 12), this.ironMat);
      puck.rotation.x = Math.PI / 2;
      g.add(puck);
    }

    const led = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 8, 8),
      new THREE.MeshBasicMaterial({ color: 0xff2b2b })
    );
    led.position.set(0, 0.24, 0.22);
    led.name = 'led';
    g.add(led);

    g.position.set(x, y, z);
    _vecA.set(x + nx, y + ny, z + nz);
    g.lookAt(_vecA);
    this.dynamicGroup.add(g);

    this.charges.push({
      id: this.nextChargeId++,
      weaponId,
      x,
      y,
      z,
      nx,
      ny,
      nz,
      damage,
      blastRadius,
      impulse,
      fuse,
      maxFuse: Math.max(0.5, fuse),
      mesh: g,
      blinkTimer: 0,
      beepedCount: 0,
    });
  }

  private spawnProjectile(
    weaponId: WeaponId,
    tx: number,
    ty: number,
    tz: number,
    damage: number,
    blastRadius: number,
    impulse: number
  ): void {
    const origin = this.camera.position.clone();
    origin.y -= 0.7;
    const dir = _vecA.set(tx - origin.x, ty - origin.y, tz - origin.z);
    const dist = Math.max(2, dir.length());
    dir.normalize();

    let speed = 52;
    let gravityFactor = 0.25;
    let mesh: THREE.Object3D;
    let penetrate = false;

    if (weaponId === 'rocket') {
      speed = 64;
      gravityFactor = 0;
      const g = new THREE.Group();
      const body = new THREE.Mesh(this.projCylGeo, this.chargeMatRed);
      body.rotation.x = Math.PI / 2;
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.55, 8), this.ironMat);
      tip.rotation.x = Math.PI / 2;
      tip.position.z = 0.9;
      g.add(body, tip);
      mesh = g;
    } else if (weaponId === 'grenade') {
      speed = Math.min(34, 15 + dist * 0.45);
      gravityFactor = 1.05;
      mesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x4d7c0f, roughness: 0.55, metalness: 0.35 })
      );
    } else if (weaponId === 'wrecking_ball') {
      speed = 42;
      gravityFactor = 0.14;
      penetrate = true;
      mesh = new THREE.Mesh(new THREE.SphereGeometry(1.65, 16, 12), this.ironMat);
      // Add steel chain line from above building
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 32, 0),
        origin.clone(),
      ]);
      const line = new THREE.Line(
        lineGeo,
        new THREE.LineBasicMaterial({ color: 0x1e2228 })
      );
      if (this.activeWreckingRope) {
        this.dynamicGroup.remove(this.activeWreckingRope);
        this.activeWreckingRope.geometry.dispose();
      }
      this.activeWreckingRope = line;
      this.dynamicGroup.add(line);
    } else {
      // Heavy siege cannon
      speed = 50;
      gravityFactor = 0.32;
      mesh = new THREE.Mesh(this.projSphereGeo, this.ironMat);
    }

    // Arc lift compensation
    const flightTime = dist / speed;
    const gravity = 20 * gravityFactor * this.gravityScale;
    const vy = (ty - origin.y) / flightTime + 0.5 * gravity * flightTime;
    const vx = (tx - origin.x) / flightTime;
    const vz = (tz - origin.z) / flightTime;

    mesh.position.copy(origin);
    mesh.lookAt(tx, ty, tz);
    this.dynamicGroup.add(mesh);

    this.projectiles.push({
      weaponId,
      x: origin.x,
      y: origin.y,
      z: origin.z,
      vx,
      vy,
      vz,
      damage,
      blastRadius,
      impulse,
      life: 0,
      maxLife: weaponId === 'grenade' ? 1.5 : 4.2,
      bounces: 0,
      gravityFactor,
      penetrate,
      hitIds: new Set<number>(),
      trailTimer: 0,
      mesh,
    });
  }

  private spawnOverheadMissile(
    tx: number,
    ty: number,
    tz: number,
    delay: number,
    damage: number,
    blastRadius: number,
    impulse: number
  ): void {
    const startY = 48 + delay * 65;
    const startX = tx + (Math.random() - 0.5) * 14;
    const startZ = tz + 10;
    const g = new THREE.Group();
    const body = new THREE.Mesh(this.projCylGeo, this.chargeMatYellow);
    body.scale.set(1.3, 1.8, 1.3);
    body.rotation.x = Math.PI / 2;
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.75, 8), this.chargeMatRed);
    nose.rotation.x = Math.PI / 2;
    nose.position.z = 1.45;
    g.add(body, nose);
    g.position.set(startX, startY, startZ);
    g.lookAt(tx, ty, tz);
    this.dynamicGroup.add(g);

    const dx = tx - startX;
    const dy = ty - startY;
    const dz = tz - startZ;
    const dist = Math.hypot(dx, dy, dz);
    const speed = 56;
    this.projectiles.push({
      weaponId: 'missile_system',
      x: startX,
      y: startY,
      z: startZ,
      vx: (dx / dist) * speed,
      vy: (dy / dist) * speed,
      vz: (dz / dist) * speed,
      damage,
      blastRadius,
      impulse,
      life: 0,
      maxLife: 4.5,
      bounces: 0,
      gravityFactor: 0,
      penetrate: false,
      hitIds: new Set<number>(),
      trailTimer: 0,
      mesh: g,
    });
  }

  private triggerExplosion(
    x: number,
    y: number,
    z: number,
    weaponId: WeaponId,
    baseDamage: number,
    blastRadius: number,
    impulse: number
  ): void {
    const powerScale = Math.max(0.65, Math.min(1.6, blastRadius / 4.8));
    audio.playExplosion(powerScale);

    // Hitstop + camera trauma + fiery light flash
    this.trauma = Math.min(1.0, this.trauma + 0.48 * powerScale);
    this.hitstopTimer = Math.max(this.hitstopTimer, 0.036 * powerScale);
    this.flashLight.position.set(x, y + 1.2, z);
    this.flashLight.intensity = 18 * powerScale;
    this.flashTimer = 0.24;

    // VFX bursts
    this.spawnRing(x, Math.max(0.18, y), z, 0, 1, 0, blastRadius * 1.9, 0xffd180);
    this.spawnExplosionParticles(x, y, z, powerScale);

    let glassBroken = false;
    let newlyDestroyed = 0;
    let structuralHit = false;
    const chainBarrels: SimBlock[] = [];

    for (const b of this.blocks) {
      if (!b.intact && !b.dynamic) continue;
      const dx = b.x - x;
      const dy = b.y - y;
      const dz = b.z - z;
      const dist = Math.hypot(dx, dy, dz);

      if (b.intact && dist <= blastRadius) {
        const res = calculateBlockDamage(b, weaponId, baseDamage, blastRadius, dist);
        if (res.damage > 0) {
          b.hp -= res.damage;
          b.flashTimer = 0.08;
          b.hitCount++;

          if (b.hp <= 0) {
            b.intact = false;
            if (b.material === 'barrel') {
              b.dynamic = false;
              chainBarrels.push(b);
            } else {
              this.destroyedBlocks++;
              newlyDestroyed++;
              if (b.material === 'glass') glassBroken = true;
              if (b.isStructural || b.isGround) structuralHit = true;

              // Turn destroyed block into flying physics rubble!
              const invD = dist > 0.1 ? 1 / dist : 1;
              const push = impulse * res.falloff * (1.2 / Math.max(0.8, b.mass));
              b.dynamic = true;
              b.settled = false;
              b.life = 11 + Math.random() * 6;
              b.fadeOut = false;
              b.vx = dx * invD * push + (Math.random() - 0.5) * 6;
              b.vy = Math.max(4, dy * invD * push + 4 + Math.random() * 7);
              b.vz = dz * invD * push + (Math.random() - 0.5) * 6;
              b.avx = (Math.random() - 0.5) * 9;
              b.avy = (Math.random() - 0.5) * 9;
              b.avz = (Math.random() - 0.5) * 9;
            }
          }
        }
      } else if (b.dynamic && dist <= blastRadius * 1.4) {
        const invD = dist > 0.1 ? 1 / dist : 1;
        const push = (1 - dist / (blastRadius * 1.4)) * impulse * 0.7;
        b.settled = false;
        b.vx += dx * invD * push;
        b.vy += Math.abs(dy * invD) * push + 3.5;
        b.vz += dz * invD * push;
      }
    }

    if (glassBroken) audio.playGlassShatter();

    // Structural connectivity collapse check!
    let collapsedCount = 0;
    if (newlyDestroyed > 0 || structuralHit) {
      const detachedIds = findUnsupportedBlockIds(this.blocks);
      if (detachedIds.length > 0) {
        collapsedCount = detachedIds.length;
        for (const id of detachedIds) {
          const blk = this.blockById.get(id);
          if (!blk || !blk.intact) continue;
          blk.intact = false;
          blk.collapsed = true;
          blk.dynamic = true;
          blk.settled = false;
          blk.life = 13 + Math.random() * 7;
          if (blk.material === 'barrel') {
            chainBarrels.push(blk);
          } else {
            this.destroyedBlocks++;
          }
          // Subtle outward topple away from blast center
          const ox = blk.x - x;
          const oz = blk.z - z;
          const od = Math.max(0.5, Math.hypot(ox, oz));
          blk.vx = (ox / od) * (2.5 + Math.random() * 3.5);
          blk.vy = 1.2 + Math.random() * 2.5;
          blk.vz = (oz / od) * (2.5 + Math.random() * 3.5);
          blk.avx = (Math.random() - 0.5) * 4.5;
          blk.avy = (Math.random() - 0.5) * 4.5;
          blk.avz = (Math.random() - 0.5) * 4.5;
        }
        audio.playCollapseRumble(Math.min(2, detachedIds.length / 8));

        // Auto cinematic slow-motion on major building collapse
        if (this.autoSlowMo && detachedIds.length >= 14) {
          this.autoSlowMoTimer = 1.6;
        }
      }
    }

    // Update combo streak
    const totalHit = newlyDestroyed + collapsedCount;
    if (totalHit > 0) {
      this.comboCount += totalHit;
      this.maxCombo = Math.max(this.maxCombo, this.comboCount);
      this.comboTimer = 2.6;
    }

    // Trigger chain-reaction barrels
    if (chainBarrels.length > 0) {
      this.barrelsTriggered += chainBarrels.length;
      chainBarrels.forEach((br, idx) => {
        br.dynamic = false;
        window.setTimeout(() => {
          if (!this.disposed && this.isPlaying) {
            this.triggerExplosion(br.x, br.y, br.z, 'explosive_barrel', 220, 6.4, 34);
          }
        }, 90 + idx * 95);
      });
    }

    this.syncAllBlockInstances();
    this.checkWinLoss();
    this.pushHud(true);
  }

  private spawnExplosionParticles(x: number, y: number, z: number, powerScale: number): void {
    const fireCount = Math.round(16 * powerScale);
    for (let i = 0; i < fireCount; i++) {
      const p = this.firePool[this.fireCursor++ % this.firePool.length];
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 1.6;
      p.y = y + (Math.random() - 0.5) * 1.4;
      p.z = z + (Math.random() - 0.5) * 1.6;
      p.vx = (Math.random() - 0.5) * 12 * powerScale;
      p.vy = (2 + Math.random() * 11) * powerScale;
      p.vz = (Math.random() - 0.5) * 12 * powerScale;
      p.scale = 0.8 + Math.random() * 1.4 * powerScale;
      p.grow = 2.4;
      p.age = 0;
      p.life = 0.32 + Math.random() * 0.34;
      p.rot = Math.random() * Math.PI * 2;
      p.vrot = (Math.random() - 0.5) * 6;
      p.gravity = -3;
      p.color = i % 3 === 0 ? 0xfff3b0 : i % 3 === 1 ? 0xff9b28 : 0xe8481d;
    }

    const smokeCount = Math.round(20 * powerScale);
    for (let i = 0; i < smokeCount; i++) {
      const p = this.smokePool[this.smokeCursor++ % this.smokePool.length];
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 2.5;
      p.y = y + (Math.random() - 0.5) * 1.8;
      p.z = z + (Math.random() - 0.5) * 2.5;
      p.vx = (Math.random() - 0.5) * 8 * powerScale;
      p.vy = 2.2 + Math.random() * 5.8;
      p.vz = (Math.random() - 0.5) * 8 * powerScale;
      p.scale = 1.1 + Math.random() * 1.8 * powerScale;
      p.grow = 1.85;
      p.age = 0;
      p.life = 1.4 + Math.random() * 1.5;
      p.rot = Math.random() * Math.PI * 2;
      p.vrot = (Math.random() - 0.5) * 1.8;
      p.gravity = -0.8;
      p.color = i % 3 === 0 ? 0x4b4743 : i % 3 === 1 ? 0x77716a : 0xa39a8e;
    }

    const debrisCount = Math.round(24 * powerScale);
    for (let i = 0; i < debrisCount; i++) {
      const p = this.debrisPool[this.debrisCursor++ % this.debrisPool.length];
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 1.2;
      p.y = y + (Math.random() - 0.5) * 1.2;
      p.z = z + (Math.random() - 0.5) * 1.2;
      p.vx = (Math.random() - 0.5) * 24 * powerScale;
      p.vy = (6 + Math.random() * 16) * powerScale;
      p.vz = (Math.random() - 0.5) * 24 * powerScale;
      p.scale = 0.45 + Math.random() * 0.9;
      p.grow = 0;
      p.age = 0;
      p.life = 1.8 + Math.random() * 1.4;
      p.rot = Math.random() * Math.PI * 2;
      p.vrot = (Math.random() - 0.5) * 16;
      p.gravity = 22;
      p.color = i % 4 === 0 ? 0x9c553b : i % 4 === 1 ? 0x75787d : i % 4 === 2 ? 0xb5aea2 : 0x52565c;
    }
  }

  private spawnSmokeTrail(x: number, y: number, z: number, color = 0xcac3b8): void {
    const p = this.smokePool[this.smokeCursor++ % this.smokePool.length];
    p.active = true;
    p.x = x;
    p.y = y;
    p.z = z;
    p.vx = (Math.random() - 0.5) * 1.1;
    p.vy = 0.9 + Math.random() * 0.9;
    p.vz = (Math.random() - 0.5) * 1.1;
    p.scale = 0.5;
    p.grow = 1.4;
    p.age = 0;
    p.life = 0.55 + Math.random() * 0.35;
    p.rot = Math.random() * Math.PI;
    p.vrot = 1.0;
    p.gravity = -0.3;
    p.color = color;
  }

  private spawnRing(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    maxRadius: number,
    colorHex: number
  ): void {
    const ring = this.rings.find((r) => !r.active) ?? this.rings[0];
    ring.active = true;
    ring.x = x;
    ring.y = y;
    ring.z = z;
    ring.nx = nx;
    ring.ny = ny;
    ring.nz = nz;
    ring.age = 0;
    ring.life = 0.45;
    ring.maxRadius = maxRadius;
    ring.mesh.position.set(x, y, z);
    _vecA.set(x + nx, y + ny, z + nz);
    ring.mesh.lookAt(_vecA);
    (ring.mesh.material as THREE.MeshBasicMaterial).color.setHex(colorHex);
    (ring.mesh.material as THREE.MeshBasicMaterial).opacity = 0.9;
    ring.mesh.scale.setScalar(0.5);
    ring.mesh.visible = true;
  }

  private checkWinLoss(): void {
    if (!this.isPlaying || this.missionEnded || this.mode === 'sandbox') return;
    const pct = computeDestructionPercent(this.totalBlocks, this.destroyedBlocks);

    if (this.mode === 'free') {
      if (pct >= 100) {
        this.pendingEndTimer = 1.2;
      }
      return;
    }

    if (pct >= this.mission.targetPercent) {
      if (this.pendingEndTimer <= 0) {
        this.pendingEndTimer = 1.5; // let collapse spectacle finish
      }
      return;
    }

    // Out of time
    if (this.timeRemaining !== null && this.timeRemaining <= 0) {
      this.concludeMission(false, 'Time expired before target reached');
      return;
    }

    // Check if out of budget and nothing left pending
    const minCost = 90;
    const hasPending =
      this.charges.length > 0 ||
      this.projectiles.length > 0 ||
      this.blocks.some((b) => b.dynamic && !b.settled);
    if (this.budgetTotal - this.spent < minCost && !hasPending && this.pendingEndTimer <= 0) {
      this.concludeMission(false, 'Budget exhausted before reaching target');
    }
  }

  private concludeMission(victory: boolean, failReason?: string): void {
    if (this.missionEnded) return;
    this.missionEnded = true;
    this.isPlaying = false;
    const pct = computeDestructionPercent(this.totalBlocks, this.destroyedBlocks);
    this.callbacks.onMissionComplete({
      victory,
      destructionPct: pct,
      elapsedSec: this.elapsedSec,
      spent: this.spent,
      shotsFired: this.shotsFired,
      barrelsTriggered: this.barrelsTriggered,
      destroyedBlocks: this.destroyedBlocks,
      maxCombo: this.maxCombo,
      failReason,
    });
  }

  private scheduleNextFrame(): void {
    if (this.disposed) return;
    if (this.isSoftwareGl) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
      gl.flush();
      const poll = () => {
        if (this.disposed) return;
        const state = sync && gl.getSyncParameter ? gl.getSyncParameter(sync, gl.SYNC_STATUS) : gl.SIGNALED;
        if (sync && state === gl.UNSIGNALED) {
          this.frameId = window.setTimeout(poll, 8);
        } else {
          if (sync && gl.deleteSync) gl.deleteSync(sync);
          this.frameId = window.setTimeout(() => this.tick(), 65);
        }
      };
      this.frameId = window.setTimeout(poll, 8);
    } else {
      this.frameId = requestAnimationFrame(() => this.tick());
    }
  }

  private tick(): void {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = Math.max(0.001, (now - this.lastTime) / 1000);
    this.lastTime = now;
    const dt = Math.min(rawDt, 0.05);

    // Subtle tower crane hook sway on every screen
    this.craneHookGroup.rotation.z = Math.sin(now * 0.00085) * 0.07;

    if (this.isTitleTour) {
      this.titleAngle += dt * 0.12;
      const dist = 56;
      this.camPosCurrent.set(
        Math.sin(this.titleAngle) * dist,
        22 + Math.sin(this.titleAngle * 0.7) * 2.5,
        Math.cos(this.titleAngle) * dist
      );
      this.camLookCurrent.set(-7, 13.5, 0);
      this.camera.position.copy(this.camPosCurrent);
      this.camera.lookAt(this.camLookCurrent);
    } else if (!this.isPaused) {
      this.stepSimulation(dt);
      this.updateCamera(dt);
    }

    // Update fiery flash light & shake
    if (this.flashTimer > 0) {
      this.flashTimer = Math.max(0, this.flashTimer - dt);
      this.flashLight.intensity *= Math.exp(-12 * dt);
    } else {
      this.flashLight.intensity = 0;
    }

    if (this.trauma > 0) {
      this.trauma = Math.max(0, this.trauma - dt * 1.9);
      const shake = this.trauma * this.trauma * 0.85;
      this.camera.position.x += (Math.random() - 0.5) * shake;
      this.camera.position.y += (Math.random() - 0.5) * shake;
      this.camera.rotation.z += (Math.random() - 0.5) * shake * 0.025;
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isPlaying && now - this.lastHudPush > 110) {
      this.pushHud(false);
      this.lastHudPush = now;
    }

    this.scheduleNextFrame();
  }

  private stepSimulation(dt: number): void {
    // Hitstop pauses physics while keeping particles/camera alive
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return;
    }

    // Slow-motion energy management
    let timeScale = 1.0;
    if (this.manualSlowMo && this.slowMoEnergy > 0.02) {
      timeScale = 0.28;
      this.slowMoEnergy = Math.max(0, this.slowMoEnergy - dt * 0.24);
      if (this.slowMoEnergy <= 0.02) this.manualSlowMo = false;
    } else if (this.autoSlowMoTimer > 0) {
      this.autoSlowMoTimer = Math.max(0, this.autoSlowMoTimer - dt);
      timeScale = 0.34;
    } else {
      this.slowMoEnergy = Math.min(1, this.slowMoEnergy + dt * 0.14);
    }

    const simDt = dt * timeScale;

    if (this.isPlaying) {
      this.elapsedSec += dt;
      if (this.timeRemaining !== null) {
        this.timeRemaining = Math.max(0, this.timeRemaining - dt);
      }
      if (this.cooldownTimer > 0) {
        this.cooldownTimer = Math.max(0, this.cooldownTimer - dt);
      }
      if (this.comboTimer > 0) {
        this.comboTimer = Math.max(0, this.comboTimer - dt);
        if (this.comboTimer === 0) this.comboCount = 0;
      }
      if (this.pendingEndTimer > 0) {
        this.pendingEndTimer -= dt;
        if (this.pendingEndTimer <= 0) {
          this.concludeMission(true);
        }
      }
    }

    // 1. Update placed timed charges
    for (let i = this.charges.length - 1; i >= 0; i--) {
      const c = this.charges[i];
      c.blinkTimer += dt;
      const led = c.mesh.getObjectByName('led') as THREE.Mesh | undefined;
      if (c.fuse >= 0) {
        c.fuse -= simDt;
        const rate = c.fuse < 0.6 ? 0.08 : 0.26;
        if (led) {
          const on = Math.floor(c.blinkTimer / rate) % 2 === 0;
          (led.material as THREE.MeshBasicMaterial).color.setHex(on ? 0xffe066 : 0x5c1111);
        }
        const expectedBeep = Math.floor((c.maxFuse - c.fuse) / 0.45);
        if (expectedBeep > c.beepedCount && c.fuse > 0) {
          c.beepedCount = expectedBeep;
          audio.playBeep(c.fuse < 0.6 ? 1280 : 880);
        }
        if (c.fuse <= 0) {
          this.dynamicGroup.remove(c.mesh);
          this.charges.splice(i, 1);
          this.triggerExplosion(c.x, c.y, c.z, c.weaponId, c.damage, c.blastRadius, c.impulse);
        }
      } else if (led) {
        const on = Math.floor(c.blinkTimer / 0.35) % 2 === 0;
        (led.material as THREE.MeshBasicMaterial).color.setHex(on ? 0xf59e0b : 0x4b1818);
      }
    }

    // 2. Update projectiles
    const gravity = 20 * this.gravityScale;
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life += simDt;
      p.vy -= gravity * p.gravityFactor * simDt;
      p.x += p.vx * simDt;
      p.y += p.vy * simDt;
      p.z += p.vz * simDt;
      p.mesh.position.set(p.x, p.y, p.z);
      if (p.weaponId === 'grenade') {
        p.mesh.rotation.x += simDt * 8;
        p.mesh.rotation.y += simDt * 6;
      } else if (p.weaponId === 'wrecking_ball' && this.activeWreckingRope) {
        const attr = this.activeWreckingRope.geometry.getAttribute('position') as THREE.BufferAttribute;
        attr.setXYZ(0, 0, 36, 0);
        attr.setXYZ(1, p.x, p.y, p.z);
        attr.needsUpdate = true;
      } else {
        _vecA.set(p.x + p.vx, p.y + p.vy, p.z + p.vz);
        p.mesh.lookAt(_vecA);
      }

      p.trailTimer += simDt;
      if ((p.weaponId === 'rocket' || p.weaponId === 'missile_system') && p.trailTimer > 0.03) {
        p.trailTimer = 0;
        this.spawnSmokeTrail(p.x, p.y, p.z, p.weaponId === 'missile_system' ? 0xe6d4be : 0xc0b9b0);
      }

      // Ground bounce/impact
      let detonate = false;
      if (p.y <= 0.45) {
        p.y = 0.45;
        if (p.weaponId === 'grenade' && p.bounces < 2) {
          p.vy = Math.abs(p.vy) * 0.42;
          p.vx *= 0.62;
          p.vz *= 0.62;
          p.bounces++;
        } else {
          detonate = true;
        }
      }

      // Block collision
      const hitRadius = p.weaponId === 'wrecking_ball' ? 2.1 : 1.05;
      for (const b of this.blocks) {
        if (!b.intact) continue;
        if (p.penetrate && p.hitIds.has(b.id)) continue;
        const dx = Math.abs(p.x - b.x);
        const dy = Math.abs(p.y - b.y);
        const dz = Math.abs(p.z - b.z);
        if (dx < b.sx * 0.5 + hitRadius && dy < b.sy * 0.5 + hitRadius && dz < b.sz * 0.5 + hitRadius) {
          if (p.penetrate) {
            p.hitIds.add(b.id);
            this.triggerExplosion(p.x, p.y, p.z, p.weaponId, p.damage * 0.72, p.blastRadius * 0.7, p.impulse * 0.8);
            p.vx *= 0.92;
            p.vz *= 0.92;
          } else if (p.weaponId === 'grenade') {
            p.vx *= -0.35;
            p.vz *= -0.35;
          } else {
            detonate = true;
            break;
          }
        }
      }

      if (detonate || p.life >= p.maxLife) {
        this.dynamicGroup.remove(p.mesh);
        if (p.weaponId === 'wrecking_ball' && this.activeWreckingRope) {
          this.dynamicGroup.remove(this.activeWreckingRope);
          this.activeWreckingRope.geometry.dispose();
          this.activeWreckingRope = null;
        }
        this.projectiles.splice(i, 1);
        this.triggerExplosion(p.x, p.y, p.z, p.weaponId, p.damage, p.blastRadius, p.impulse);
      }
    }

    // 3. Step falling dynamic blocks
    const dirtyKinds = new Set<MaterialKind>();
    for (const b of this.blocks) {
      if (b.flashTimer > 0) {
        b.flashTimer = Math.max(0, b.flashTimer - dt);
        dirtyKinds.add(b.batch);
      }
      if (!b.dynamic) continue;

      dirtyKinds.add(b.batch);
      if (!b.settled) {
        b.vy -= gravity * simDt;
        b.x += b.vx * simDt;
        b.y += b.vy * simDt;
        b.z += b.vz * simDt;
        b.rx += b.avx * simDt;
        b.ry += b.avy * simDt;
        b.rz += b.avz * simDt;

        const floorY = b.sy * 0.42;
        if (b.y <= floorY) {
          b.y = floorY;
          if (Math.abs(b.vy) > 5.5) {
            this.spawnSmokeTrail(b.x, 0.4, b.z, 0x9c9487);
          }
          b.vy = -b.vy * 0.24;
          b.vx *= 0.68;
          b.vz *= 0.68;
          b.avx *= 0.62;
          b.avy *= 0.62;
          b.avz *= 0.62;
          if (Math.abs(b.vy) < 0.7 && Math.hypot(b.vx, b.vz) < 0.5) {
            b.settled = true;
            b.vy = 0;
            b.vx = 0;
            b.vz = 0;
          }
        }
      }

      b.life -= simDt;
      if (b.life < 1.6) {
        b.fadeOut = true;
      }
      if (b.life <= 0) {
        b.dynamic = false;
      }
      this.writeBlockInstance(b);
    }

    for (const kind of dirtyKinds) {
      const m = this.blockMeshes.get(kind)!;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }

    // 4. Update particle pools
    this.updateParticlePool(this.firePool, this.fireMesh, simDt);
    this.updateParticlePool(this.smokePool, this.smokeMesh, simDt);
    this.updateParticlePool(this.debrisPool, this.debrisMesh, simDt);

    // 5. Shockwave rings
    for (const r of this.rings) {
      if (!r.active) continue;
      r.age += simDt;
      const t = r.age / r.life;
      if (t >= 1) {
        r.active = false;
        r.mesh.visible = false;
      } else {
        const s = 0.5 + r.maxRadius * (1 - Math.pow(1 - t, 3));
        r.mesh.scale.setScalar(s);
        (r.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.72;
      }
    }

    this.checkWinLoss();
  }

  private updateParticlePool(
    pool: ParticleSlot[],
    mesh: THREE.InstancedMesh,
    dt: number
  ): void {
    let anyActive = false;
    for (let i = 0; i < pool.length; i++) {
      const p = pool[i];
      if (!p.active) continue;
      anyActive = true;
      p.age += dt;
      if (p.age >= p.life) {
        p.active = false;
        _mat4.makeScale(0, 0, 0);
        mesh.setMatrixAt(i, _mat4);
        continue;
      }
      const t = p.age / p.life;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.15 && p.gravity > 0) {
        p.y = 0.15;
        p.vy *= -0.35;
        p.vx *= 0.7;
        p.vz *= 0.7;
      }
      p.rot += p.vrot * dt;
      const sc = (p.scale + p.grow * p.age) * (p.gravity > 10 ? 1 - t * 0.45 : Math.sin((1 - t) * Math.PI * 0.5));
      _vecA.set(p.x, p.y, p.z);
      _euler.set(p.rot, p.rot * 0.7, 0);
      _quat.setFromEuler(_euler);
      _vecB.set(sc, sc, sc);
      _mat4.compose(_vecA, _quat, _vecB);
      mesh.setMatrixAt(i, _mat4);
      mesh.setColorAt(i, _color.setHex(p.color));
    }
    if (anyActive) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    }
  }

  private updateCamera(dt: number): void {
    const damp = 1 - Math.exp(-9 * dt);

    if (this.cameraMode === 'fps') {
      const moveSpeed = 14 * dt;
      const sin = Math.sin(this.fpsYaw);
      const cos = Math.cos(this.fpsYaw);
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
        this.fpsPos.x -= sin * moveSpeed;
        this.fpsPos.z -= cos * moveSpeed;
      }
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
        this.fpsPos.x += sin * moveSpeed;
        this.fpsPos.z += cos * moveSpeed;
      }
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) {
        this.fpsPos.x -= cos * moveSpeed;
        this.fpsPos.z += sin * moveSpeed;
      }
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) {
        this.fpsPos.x += cos * moveSpeed;
        this.fpsPos.z -= sin * moveSpeed;
      }
      const dist = Math.hypot(this.fpsPos.x, this.fpsPos.z);
      if (dist > 62) {
        this.fpsPos.x = (this.fpsPos.x / dist) * 62;
        this.fpsPos.z = (this.fpsPos.z / dist) * 62;
      }
      this.fpsPos.y = 2.4;
      _vecB.copy(this.fpsPos);
      _vecC.set(
        this.fpsPos.x - sin * Math.cos(this.fpsPitch) * 14,
        this.fpsPos.y + Math.sin(this.fpsPitch) * 14,
        this.fpsPos.z - cos * Math.cos(this.fpsPitch) * 14
      );
    } else if (this.cameraMode === 'hero') {
      this.orbitYaw += dt * 0.08;
      this.targetOrbitYaw = this.orbitYaw;
      const r = this.mission.cameraDistance * 0.85;
      _vecB.set(
        Math.sin(this.orbitYaw) * r,
        4.2,
        Math.cos(this.orbitYaw) * r
      );
      _vecC.set(0, this.orbitCenter.y + 3.2, 0);
    } else {
      // Orbit tactical camera with keyboard assist
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) this.targetOrbitYaw -= dt * 1.45;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) this.targetOrbitYaw += dt * 1.45;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) {
        this.targetOrbitPitch = Math.min(1.25, this.targetOrbitPitch + dt * 0.9);
      }
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) {
        this.targetOrbitPitch = Math.max(0.1, this.targetOrbitPitch - dt * 0.9);
      }
      this.orbitYaw += (this.targetOrbitYaw - this.orbitYaw) * damp;
      this.orbitPitch += (this.targetOrbitPitch - this.orbitPitch) * damp;
      this.orbitDist += (this.targetOrbitDist - this.orbitDist) * damp;
      const cp = Math.cos(this.orbitPitch);
      _vecB.set(
        this.orbitCenter.x + Math.sin(this.orbitYaw) * cp * this.orbitDist,
        Math.max(1.8, this.orbitCenter.y + Math.sin(this.orbitPitch) * this.orbitDist),
        this.orbitCenter.z + Math.cos(this.orbitYaw) * cp * this.orbitDist
      );
      _vecC.copy(this.orbitCenter);
    }

    this.camPosCurrent.lerp(_vecB, damp);
    this.camLookCurrent.lerp(_vecC, damp);
    this.camera.position.copy(this.camPosCurrent);
    this.camera.lookAt(this.camLookCurrent);

    // Update hover reticle scale to preview active blast radius
    if (this.isPlaying && this.hasHoverHit) {
      const stats = computeWeaponStats(this.activeWeapon, this.weaponUpgrades[this.activeWeapon]);
      this.reticleGroup.visible = true;
      this.reticleGroup.position.set(
        this.hoverPoint.x + this.hoverNormal.x * 0.14,
        this.hoverPoint.y + this.hoverNormal.y * 0.14,
        this.hoverPoint.z + this.hoverNormal.z * 0.14
      );
      _vecA.set(
        this.reticleGroup.position.x + this.hoverNormal.x,
        this.reticleGroup.position.y + this.hoverNormal.y,
        this.reticleGroup.position.z + this.hoverNormal.z
      );
      this.reticleGroup.lookAt(_vecA);
      const rScale = Math.max(1.0, stats.blastRadius * 0.42);
      this.reticleRing.scale.setScalar(rScale);
      (this.reticleRing.material as THREE.MeshBasicMaterial).color.set(
        WEAPON_MAP[this.activeWeapon].accent
      );
    } else {
      this.reticleGroup.visible = false;
    }
  }

  private pushHud(force: boolean): void {
    if (!force && this.disposed) return;
    const pct = computeDestructionPercent(this.totalBlocks, this.destroyedBlocks);
    const bonusMet = checkBonusCondition(this.mission, {
      spent: this.spent,
      elapsedSec: this.elapsedSec,
      destructionPct: pct,
      barrelsTriggered: this.barrelsTriggered,
      shotsFired: this.shotsFired,
    });
    this.callbacks.onHudUpdate({
      destructionPct: pct,
      targetPct: this.mission.targetPercent,
      remainingBlocks: Math.max(0, this.totalBlocks - this.destroyedBlocks),
      totalBlocks: this.totalBlocks,
      budgetRemaining: Math.max(0, this.budgetTotal - this.spent),
      budgetTotal: this.budgetTotal,
      spent: this.spent,
      elapsedSec: this.elapsedSec,
      timeRemaining: this.timeRemaining,
      shotsFired: this.shotsFired,
      barrelsTriggered: this.barrelsTriggered,
      activeCharges: this.charges.filter((c) => c.fuse < 0).length,
      activeWeapon: this.activeWeapon,
      cooldownRatio:
        this.activeCooldownMax > 0 ? Math.min(1, this.cooldownTimer / this.activeCooldownMax) : 0,
      slowMo: this.manualSlowMo || this.autoSlowMoTimer > 0,
      slowMoEnergy: this.slowMoEnergy,
      cameraMode: this.cameraMode,
      comboCount: this.comboCount,
      wave: this.wave,
      mode: this.mode,
      missionId: this.mission.id,
      missionTitle: this.mission.title,
      gravityScale: this.gravityScale,
      targetHitLabel: this.hoverLabel,
      objectiveMet: pct >= this.mission.targetPercent,
      bonusMet,
    });
  }

  private handleResize(): void {
    if (this.disposed) return;
    const w = Math.max(320, this.container.clientWidth || window.innerWidth);
    const h = Math.max(240, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  private onPointerDown = (e: PointerEvent): void => {
    audio.unlock();
    this.pointerDown = true;
    this.pointerMoved = false;
    this.pointerButton = e.button;
    this.pointerStartX = e.clientX;
    this.pointerStartY = e.clientY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;
  };

  private onPointerMove = (e: PointerEvent): void => {
    const dx = e.clientX - this.lastPointerX;
    const dy = e.clientY - this.lastPointerY;
    this.lastPointerX = e.clientX;
    this.lastPointerY = e.clientY;

    if (this.pointerDown && this.isPlaying && !this.isPaused) {
      if (Math.hypot(e.clientX - this.pointerStartX, e.clientY - this.pointerStartY) > 7) {
        this.pointerMoved = true;
      }
      if (this.pointerMoved) {
        const s = 0.0055 * this.sensitivity;
        if (this.cameraMode === 'fps') {
          this.fpsYaw -= dx * s;
          this.fpsPitch = Math.max(-0.55, Math.min(0.95, this.fpsPitch - dy * s));
        } else {
          this.targetOrbitYaw -= dx * s;
          this.targetOrbitPitch = Math.max(0.08, Math.min(1.28, this.targetOrbitPitch + dy * s));
        }
      }
    }

    // Throttled hover raycast for crisp target reticle
    const now = performance.now();
    if (this.isPlaying && !this.isPaused && now - this.lastRaycastMs > 45) {
      this.lastRaycastMs = now;
      const res = this.raycastTarget(e.clientX, e.clientY);
      this.hasHoverHit = res.hit;
      if (res.hit) {
        this.hoverPoint.copy(res.point);
        this.hoverNormal.copy(res.normal);
        this.hoverLabel = res.block ? res.block.material : 'ground';
      } else {
        this.hoverLabel = '';
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.pointerDown) return;
    this.pointerDown = false;
    if (!this.pointerMoved && this.pointerButton === 0 && this.isPlaying && !this.isPaused) {
      this.fireAtScreenPoint(e.clientX, e.clientY);
    }
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.isPlaying || this.isPaused) return;
    e.preventDefault();
    this.targetOrbitDist = Math.max(12, Math.min(82, this.targetOrbitDist + e.deltaY * 0.026));
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
      e.preventDefault();
    }
    this.keys.add(e.code);
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.pointerDown = false;
  };

  private onContextLost = (e: Event): void => {
    e.preventDefault();
  };

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('wheel', this.onWheel, { passive: false });
    dom.addEventListener('webglcontextlost', this.onContextLost);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('visibilitychange', this.onBlur);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('wheel', this.onWheel);
    dom.removeEventListener('webglcontextlost', this.onContextLost);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('visibilitychange', this.onBlur);
    this.renderer.dispose();
    if (dom.parentElement === this.container) {
      this.container.removeChild(dom);
    }
  }
}
