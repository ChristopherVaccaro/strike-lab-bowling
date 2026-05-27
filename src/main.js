import * as THREE from 'three';
import RAPIER from '@dimforge/rapier3d-compat';
import './style.css';

const canvas = document.querySelector('#game-canvas');
const hud = document.querySelector('#hud');
const menu = document.querySelector('#menu');

const LANE = {
  width: 4.2,
  length: 45,
  centerZ: -1,
  startZ: 20,
  pinZ: -18.5,
  pinY: 0.48,
  ballY: 0.37,
  gutterX: 2.75,
};

const SAVE_KEY = 'strike-lab-bowling-save-v1';
const MAX_POWER = 1;
const MIN_POWER = 0.18;
const POWER_RATE = 1.12;
const HOOK_LIMIT = 1;
const AIM_ANGLE_LIMIT = 0.16;
const OIL_BREAKPOINT = 0.65;

const BALLS = [
  {
    id: 'house',
    name: 'House Pearl',
    price: 0,
    speed: 0.98,
    hook: 0.55,
    control: 0.95,
    color: 0x37b7a5,
    accent: 0xf4d35e,
  },
  {
    id: 'reactor',
    name: 'Reactor Core',
    price: 420,
    speed: 1.04,
    hook: 0.9,
    control: 0.88,
    color: 0x8b5cf6,
    accent: 0xffc857,
  },
  {
    id: 'straight',
    name: 'Spare Rail',
    price: 360,
    speed: 1.08,
    hook: 0.25,
    control: 1.18,
    color: 0xe8e1d9,
    accent: 0x2e5266,
  },
  {
    id: 'storm',
    name: 'Angle Breaker',
    price: 760,
    speed: 1,
    hook: 1.25,
    control: 0.78,
    color: 0xf07167,
    accent: 0x46c2a5,
  },
  {
    id: 'urethane',
    name: 'Tour Urethane',
    price: 520,
    speed: 0.94,
    hook: 0.74,
    control: 1.2,
    color: 0x2e5266,
    accent: 0xf7f3e9,
  },
  {
    id: 'cranker',
    name: 'Rev Monster',
    price: 980,
    speed: 0.97,
    hook: 1.48,
    control: 0.7,
    color: 0x111827,
    accent: 0x46c2a5,
  },
  {
    id: 'plastic',
    name: 'Spare Plastic',
    price: 260,
    speed: 1.12,
    hook: 0.08,
    control: 1.32,
    color: 0xf7f3e9,
    accent: 0xf07167,
  },
];

const state = {
  booted: false,
  mode: 'menu',
  playMode: 'career',
  regulation: createGame(),
  practice: { shots: 0, best: 0, streak: 0, rollInRack: 0, firstRollPins: 0 },
  career: loadCareer(),
  aimX: 0,
  aimAngle: 0,
  hook: 0,
  revRate: 0,
  spinAxis: 0,
  power: 0,
  powerPhase: 0,
  releaseFeedback: '',
  charging: false,
  launched: false,
  rollTime: 0,
  currentPinfall: 0,
  settleTime: 0,
  lastShotPins: 0,
  impactBoosted: false,
  impactX: null,
  guttered: false,
  machineTime: 0,
  pendingMachineAction: null,
  returnTime: 0,
  returnDuration: 2.7,
  returnAction: null,
  returnStart: { x: 0, y: 0.2, z: 0 },
  strikeEffectTime: 0,
  impactEffectTime: 0,
  bumperEffectTime: 0,
  rollSoundTime: 0,
  ui: {
    drawerOpen: false,
    shotPanelOpen: false,
  },
  message: '',
  messageTimer: 0,
  input: {
    left: false,
    right: false,
    hookLeft: false,
    hookRight: false,
    charge: false,
    chargeWasDown: false,
    controllerChargeWasDown: false,
    pointerActive: false,
    pointerId: null,
    pointerStartX: 0,
    pointerStartY: 0,
    pointerStartTime: 0,
    pointerLastX: 0,
    pointerLastY: 0,
    pointerLastTime: 0,
    pointerType: '',
    pointerSamples: [],
    aimLocked: false,
  },
};

let renderer;
let scene;
let camera;
let world;
let ballBody;
let ballMesh;
let aimLine;
let powerRing;
let trajectoryLine;
let pocketHighlight;
let pins = [];
let pinMaterial;
let laneTexture;
let muralTexture;
let panoramaTexture;
let arcadeBackdropTexture;
let scoreboardCanvas;
let scoreboardTexture;
let scoreboardMesh;
let sweeperMesh;
let pinSetterMesh;
let returnBallMesh;
let strikeBurst;
let ballTrail = [];
let impactFlashMesh;
let kidBumperMeshes = [];
let audio;
let lastTime = 0;
let running = true;
let hudDirty = true;
let shopOpen = false;

init();

async function init() {
  await RAPIER.init();
  setupRenderer();
  setupScene();
  setupPhysics();
  setupObjects();
  setupInput();
  resetForNextRoll(true);
  state.booted = true;
  showMenu();
  window.render_game_to_text = renderGameToText;
  window.advanceTime = (ms) => {
    const steps = Math.max(1, Math.round(ms / (1000 / 60)));
    for (let i = 0; i < steps; i += 1) {
      step(1 / 60);
    }
    render();
  };
  requestAnimationFrame(loop);
}

function setupRenderer() {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.03;
  camera = new THREE.PerspectiveCamera(42, 1, 0.1, 90);
  resize();
  window.addEventListener('resize', resize);
}

function setupScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x20313a);
  scene.fog = new THREE.Fog(0x20313a, 36, 72);

  const hemi = new THREE.HemisphereLight(0xfff3d0, 0x45606a, 2.15);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xfff4d7, 2.35);
  key.position.set(-3.5, 8, 8);
  key.castShadow = true;
  key.shadow.camera.left = -8;
  key.shadow.camera.right = 8;
  key.shadow.camera.top = 8;
  key.shadow.camera.bottom = -18;
  key.shadow.mapSize.set(2048, 2048);
  scene.add(key);

  for (let i = 0; i < 9; i += 1) {
    const light = new THREE.PointLight(0xffd99c, 1.45, 12, 2);
    light.position.set((i % 3 - 1) * 2.1, 3.2, 10 - Math.floor(i / 3) * 9);
    scene.add(light);
  }

  laneTexture = makeLaneTexture();
  muralTexture = new THREE.TextureLoader().load('/assets/bowling_mural.webp');
  muralTexture.colorSpace = THREE.SRGBColorSpace;
  panoramaTexture = new THREE.TextureLoader().load('/assets/bowling_center_panorama.webp');
  panoramaTexture.colorSpace = THREE.SRGBColorSpace;
  arcadeBackdropTexture = new THREE.TextureLoader().load('/assets/bowling_arcade_backdrop.webp');
  arcadeBackdropTexture.colorSpace = THREE.SRGBColorSpace;
}

function setupPhysics() {
  world = new RAPIER.World({ x: 0, y: -9.82, z: 0 });

  const laneCollider = RAPIER.ColliderDesc.cuboid(LANE.width / 2, 0.08, LANE.length / 2)
    .setTranslation(0, -0.08, LANE.centerZ)
    .setFriction(0.82)
    .setRestitution(0.02);
  world.createCollider(laneCollider);

  const deckCollider = RAPIER.ColliderDesc.cuboid(3.3, 0.08, 2.2)
    .setTranslation(0, -0.08, LANE.pinZ - 0.45)
    .setFriction(0.9)
    .setRestitution(0.04);
  world.createCollider(deckCollider);

  const pitCollider = RAPIER.ColliderDesc.cuboid(3.7, 0.1, 4.2)
    .setTranslation(0, -0.1, LANE.pinZ - 4.1)
    .setFriction(0.82)
    .setRestitution(0.08);
  world.createCollider(pitCollider);

  const backWall = RAPIER.ColliderDesc.cuboid(3.7, 1.05, 0.12)
    .setTranslation(0, 0.85, LANE.pinZ - 7.05)
    .setFriction(0.3)
    .setRestitution(0.42);
  world.createCollider(backWall);

  for (const x of [-3.1, 3.1]) {
    const kickback = RAPIER.ColliderDesc.cuboid(0.12, 0.9, 4.8)
      .setTranslation(x, 0.72, LANE.pinZ - 3.9)
      .setFriction(0.26)
      .setRestitution(0.58);
    world.createCollider(kickback);
  }

  const leftWall = RAPIER.ColliderDesc.cuboid(0.08, 0.36, LANE.length / 2)
    .setTranslation(-LANE.gutterX, 0.28, LANE.centerZ)
    .setFriction(0.62)
    .setRestitution(0.02);
  const rightWall = RAPIER.ColliderDesc.cuboid(0.08, 0.36, LANE.length / 2)
    .setTranslation(LANE.gutterX, 0.28, LANE.centerZ)
    .setFriction(0.62)
    .setRestitution(0.02);
  world.createCollider(leftWall);
  world.createCollider(rightWall);
}

function setupObjects() {
  const floorMaterial = new THREE.MeshStandardMaterial({ color: 0x35474c, roughness: 0.62 });
  const floor = new THREE.Mesh(new THREE.BoxGeometry(18, 0.12, 58), floorMaterial);
  floor.position.set(0, -0.14, LANE.centerZ);
  floor.receiveShadow = true;
  scene.add(floor);

  const laneMaterial = new THREE.MeshStandardMaterial({
    map: laneTexture,
    roughness: 0.36,
    metalness: 0.04,
  });
  const lane = new THREE.Mesh(new THREE.BoxGeometry(LANE.width, 0.1, LANE.length), laneMaterial);
  lane.position.set(0, 0, LANE.centerZ);
  lane.receiveShadow = true;
  scene.add(lane);

  const gutterMaterial = new THREE.MeshStandardMaterial({ color: 0x2d6470, roughness: 0.38, metalness: 0.18 });
  for (const x of [-2.5, 2.5]) {
    const gutter = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.08, LANE.length), gutterMaterial);
    gutter.position.set(x, -0.04, LANE.centerZ);
    gutter.receiveShadow = true;
    scene.add(gutter);
  }

  const railMaterial = new THREE.MeshStandardMaterial({ color: 0xe0d7c5, roughness: 0.33, metalness: 0.1 });
  for (const x of [-LANE.gutterX, LANE.gutterX]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.34, LANE.length), railMaterial);
    rail.position.set(x, 0.16, LANE.centerZ);
    rail.castShadow = true;
    rail.receiveShadow = true;
    scene.add(rail);
  }

  const bumperMaterial = new THREE.MeshStandardMaterial({
    color: 0xffd166,
    emissive: 0xf0a33a,
    emissiveIntensity: 0.18,
    roughness: 0.28,
    metalness: 0.08,
  });
  for (const x of [-LANE.width / 2 - 0.08, LANE.width / 2 + 0.08]) {
    const bumper = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, LANE.length - 2.8, 8, 18), bumperMaterial.clone());
    bumper.rotation.x = Math.PI / 2;
    bumper.position.set(x, 0.22, LANE.centerZ - 0.8);
    bumper.castShadow = true;
    bumper.visible = state.career.kidMode;
    kidBumperMeshes.push(bumper);
    scene.add(bumper);
  }

  const foulLine = new THREE.Mesh(
    new THREE.BoxGeometry(LANE.width, 0.012, 0.08),
    new THREE.MeshStandardMaterial({ color: 0xf07167, emissive: 0x4d1615, roughness: 0.3 })
  );
  foulLine.position.set(0, 0.07, LANE.startZ - 1.05);
  scene.add(foulLine);

  const arrowsMaterial = new THREE.MeshStandardMaterial({ color: 0x263f52, roughness: 0.5 });
  for (let i = -3; i <= 3; i += 1) {
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.46, 3), arrowsMaterial);
    arrow.rotation.x = Math.PI / 2;
    arrow.rotation.z = Math.PI;
    arrow.position.set(i * 0.42, 0.075, LANE.startZ - 10.2);
    scene.add(arrow);
  }

  const mural = new THREE.Mesh(
    new THREE.PlaneGeometry(20, 12),
    new THREE.MeshBasicMaterial({ map: arcadeBackdropTexture, side: THREE.DoubleSide })
  );
  mural.position.set(0, 5, LANE.pinZ - 7.2);
  mural.rotation.y = Math.PI;
  scene.add(mural);

  const trophyMural = new THREE.Mesh(
    new THREE.PlaneGeometry(8.2, 4.8),
    new THREE.MeshBasicMaterial({ map: muralTexture, transparent: true, opacity: 0.34, side: THREE.DoubleSide })
  );
  trophyMural.position.set(0, 3.05, LANE.pinZ - 6.95);
  trophyMural.rotation.y = Math.PI;
  scene.add(trophyMural);

  const sideMaterial = new THREE.MeshStandardMaterial({ color: 0x496266, roughness: 0.48, metalness: 0.04 });
  for (const [x, rot] of [[-7.3, Math.PI / 2], [7.3, -Math.PI / 2]]) {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.5, 52), sideMaterial);
    wall.position.set(x, 2.15, LANE.centerZ - 1.5);
    wall.rotation.y = 0;
    wall.receiveShadow = true;
    scene.add(wall);

    const art = new THREE.Mesh(
      new THREE.PlaneGeometry(14, 3.4),
      new THREE.MeshBasicMaterial({ map: panoramaTexture, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
    );
    art.position.set(x * 0.996, 2.55, LANE.centerZ - 4.5);
    art.rotation.y = rot;
    scene.add(art);
  }

  const ceiling = new THREE.Mesh(
    new THREE.BoxGeometry(18, 0.12, 58),
    new THREE.MeshStandardMaterial({
      color: 0x31464a,
      emissive: 0x172526,
      emissiveIntensity: 0.35,
      roughness: 0.42,
      metalness: 0.05,
    })
  );
  ceiling.position.set(0, 6.65, LANE.centerZ - 1.5);
  ceiling.receiveShadow = true;
  scene.add(ceiling);

  for (let z = LANE.startZ - 4; z > LANE.pinZ - 5; z -= 5.8) {
    const lightStrip = new THREE.Mesh(
      new THREE.BoxGeometry(10.5, 0.035, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xffdca0 })
    );
    lightStrip.position.set(0, 5.05, z);
    scene.add(lightStrip);
  }

  for (let z = LANE.startZ - 2; z > LANE.pinZ - 1; z -= 4.6) {
    for (const x of [-4.9, 4.9]) {
      const accent = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.035, 2.2),
        new THREE.MeshBasicMaterial({ color: z % 9 > 3 ? 0x46c2a5 : 0xffd166 })
      );
      accent.position.set(x, 0.16, z);
      scene.add(accent);
    }
  }

  createLaneDecor();

  const pinSpot = new THREE.SpotLight(0xfff4cf, 3.4, 16, 0.48, 0.3, 1.2);
  pinSpot.position.set(0, 5.8, LANE.pinZ + 2.2);
  pinSpot.target.position.set(0, 0.35, LANE.pinZ - 0.8);
  scene.add(pinSpot, pinSpot.target);

  const backStop = new THREE.Mesh(
    new THREE.BoxGeometry(7.4, 1.05, 0.25),
    new THREE.MeshStandardMaterial({ color: 0x27313a, roughness: 0.58 })
  );
  backStop.position.set(0, 0.42, LANE.pinZ - 2.8);
  backStop.castShadow = true;
  backStop.receiveShadow = true;
  scene.add(backStop);

  createBall();
  createPins();
  createAimingHelpers();
  createShotEffects();
  createWorldScoreboard();
  createPinMachine();
  createBallReturn();
  createStrikeEffects();
}

function makeLaneTexture() {
  const texCanvas = document.createElement('canvas');
  texCanvas.width = 512;
  texCanvas.height = 2048;
  const ctx = texCanvas.getContext('2d');
  const grain = ctx.createLinearGradient(0, 0, texCanvas.width, 0);
  grain.addColorStop(0, '#b97535');
  grain.addColorStop(0.28, '#dfa85a');
  grain.addColorStop(0.52, '#c7853e');
  grain.addColorStop(0.75, '#edbb6f');
  grain.addColorStop(1, '#ad6a31');
  ctx.fillStyle = grain;
  ctx.fillRect(0, 0, texCanvas.width, texCanvas.height);
  for (let x = 22; x < texCanvas.width; x += 47) {
    ctx.fillStyle = 'rgba(80, 43, 19, 0.23)';
    ctx.fillRect(x, 0, 2, texCanvas.height);
    ctx.fillStyle = 'rgba(255, 234, 174, 0.15)';
    ctx.fillRect(x + 7, 0, 3, texCanvas.height);
  }
  for (let i = 0; i < 1200; i += 1) {
    const x = Math.random() * texCanvas.width;
    const y = Math.random() * texCanvas.height;
    ctx.fillStyle = `rgba(255,255,255,${Math.random() * 0.08})`;
    ctx.fillRect(x, y, Math.random() * 32 + 6, 1);
  }
  const texture = new THREE.CanvasTexture(texCanvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(1, 1);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createBall() {
  const ball = selectedBall();
  const geometry = new THREE.SphereGeometry(0.36, 48, 32);
  const material = new THREE.MeshStandardMaterial({
    color: ball.color,
    roughness: 0.28,
    metalness: 0.08,
  });
  ballMesh = new THREE.Mesh(geometry, material);
  ballMesh.castShadow = true;
  scene.add(ballMesh);

  const stripe = new THREE.Mesh(
    new THREE.TorusGeometry(0.365, 0.012, 8, 72),
    new THREE.MeshStandardMaterial({ color: ball.accent, roughness: 0.26, metalness: 0.18 })
  );
  stripe.rotation.x = Math.PI / 2;
  ballMesh.add(stripe);

  const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
    .setTranslation(state.aimX, LANE.ballY, LANE.startZ)
    .setLinearDamping(0.1)
    .setAngularDamping(0.08)
    .setCcdEnabled(true)
    .setCanSleep(false);
  ballBody = world.createRigidBody(bodyDesc);
  const colliderDesc = RAPIER.ColliderDesc.ball(0.36)
    .setDensity(3.4)
    .setFriction(0.9)
    .setRestitution(0.06);
  world.createCollider(colliderDesc, ballBody);
}

function createPins() {
  pinMaterial = new THREE.MeshStandardMaterial({ color: 0xfffbef, roughness: 0.28, metalness: 0.02 });
  const redMaterial = new THREE.MeshStandardMaterial({ color: 0xb92e2a, roughness: 0.32 });
  const baseMaterial = new THREE.MeshStandardMaterial({ color: 0xeee5d8, roughness: 0.36, metalness: 0.02 });
  const pinGeometry = makePinGeometry();
  const positions = rackPositions();

  for (let i = 0; i < positions.length; i += 1) {
    const mesh = new THREE.Group();
    const body = new THREE.Mesh(pinGeometry, pinMaterial);
    body.castShadow = true;
    body.receiveShadow = true;
    const neckBandA = new THREE.Mesh(new THREE.TorusGeometry(0.123, 0.012, 8, 40), redMaterial);
    neckBandA.position.y = 0.54;
    neckBandA.rotation.x = Math.PI / 2;
    const neckBandB = new THREE.Mesh(new THREE.TorusGeometry(0.116, 0.009, 8, 40), redMaterial);
    neckBandB.position.y = 0.595;
    neckBandB.rotation.x = Math.PI / 2;
    const baseRing = new THREE.Mesh(new THREE.TorusGeometry(0.205, 0.013, 8, 40), baseMaterial);
    baseRing.position.y = 0.035;
    baseRing.rotation.x = Math.PI / 2;
    mesh.add(body, neckBandA, neckBandB, baseRing);
    mesh.scale.setScalar(1.16);
    scene.add(mesh);

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(positions[i].x, LANE.pinY, positions[i].z)
      .setLinearDamping(0.12)
      .setAngularDamping(0.12)
      .setCcdEnabled(true)
      .setCanSleep(false);
    const rb = world.createRigidBody(bodyDesc);
    const colliderDesc = RAPIER.ColliderDesc.cylinder(0.42, 0.17)
      .setDensity(0.58)
      .setFriction(0.64)
      .setRestitution(0.24);
    world.createCollider(colliderDesc, rb);
    pins.push({ mesh, body: rb, start: positions[i], active: true, fallen: false });
  }
}

function makePinGeometry() {
  const profile = [
    [0.115, 0.0],
    [0.205, 0.035],
    [0.218, 0.12],
    [0.18, 0.25],
    [0.138, 0.39],
    [0.104, 0.51],
    [0.126, 0.62],
    [0.164, 0.73],
    [0.125, 0.84],
    [0.038, 0.885],
    [0.0, 0.895],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const geometry = new THREE.LatheGeometry(profile, 36);
  geometry.computeVertexNormals();
  return geometry;
}

function createAimingHelpers() {
  aimLine = new THREE.Group();
  scene.add(aimLine);

  const mat = new THREE.LineBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.9 });
  const points = Array.from({ length: 18 }, (_, i) => new THREE.Vector3(0, 0.1, -i * 0.38));
  trajectoryLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), mat);
  aimLine.add(trajectoryLine);

  pocketHighlight = new THREE.Group();
  const pocketMaterial = new THREE.MeshBasicMaterial({
    color: 0x46c2a5,
    transparent: true,
    opacity: 0.24,
    side: THREE.DoubleSide,
    depthWrite: false,
  });
  for (const x of [-0.2, 0.2]) {
    const pocket = new THREE.Mesh(new THREE.RingGeometry(0.16, 0.32, 36), pocketMaterial.clone());
    pocket.rotation.x = -Math.PI / 2;
    pocket.position.set(x, 0.095, LANE.pinZ + 0.14);
    pocketHighlight.add(pocket);
  }
  scene.add(pocketHighlight);

  powerRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.55, 0.025, 8, 72),
    new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.7 })
  );
  powerRing.rotation.x = Math.PI / 2;
  scene.add(powerRing);
}

function createShotEffects() {
  const trailMaterial = new THREE.MeshBasicMaterial({
    color: 0x8bd3dd,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  for (let i = 0; i < 14; i += 1) {
    const ghost = new THREE.Mesh(new THREE.SphereGeometry(0.24 - i * 0.008, 24, 16), trailMaterial.clone());
    ghost.visible = false;
    ghost.userData.age = 99;
    ballTrail.push(ghost);
    scene.add(ghost);
  }
  impactFlashMesh = new THREE.Mesh(
    new THREE.RingGeometry(0.25, 1.35, 56),
    new THREE.MeshBasicMaterial({
      color: 0xffd166,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  impactFlashMesh.rotation.x = -Math.PI / 2;
  impactFlashMesh.visible = false;
  scene.add(impactFlashMesh);
}

function createWorldScoreboard() {
  scoreboardCanvas = document.createElement('canvas');
  scoreboardCanvas.width = 1024;
  scoreboardCanvas.height = 384;
  scoreboardTexture = new THREE.CanvasTexture(scoreboardCanvas);
  scoreboardTexture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({ map: scoreboardTexture, side: THREE.DoubleSide });
  scoreboardMesh = new THREE.Mesh(new THREE.PlaneGeometry(4.15, 1.45), material);
  scoreboardMesh.position.set(0, 4.35, LANE.pinZ - 3.2);
  scoreboardMesh.rotation.y = 0;
  scene.add(scoreboardMesh);
  updateWorldScoreboard();
}

function createPinMachine() {
  const railMaterial = new THREE.MeshStandardMaterial({ color: 0xded6c5, roughness: 0.34, metalness: 0.12 });
  const sweepMaterial = new THREE.MeshStandardMaterial({ color: 0x1f2f33, roughness: 0.42, metalness: 0.16 });
  sweeperMesh = new THREE.Group();
  const sweepBar = new THREE.Mesh(new THREE.BoxGeometry(5.8, 0.18, 0.16), sweepMaterial);
  sweepBar.castShadow = true;
  const sweepFace = new THREE.Mesh(new THREE.BoxGeometry(5.65, 0.52, 0.08), sweepMaterial);
  sweepFace.position.y = -0.25;
  sweepFace.castShadow = true;
  sweeperMesh.add(sweepBar, sweepFace);
  sweeperMesh.position.set(0, 1.03, LANE.pinZ + 1.55);
  sweeperMesh.visible = false;
  scene.add(sweeperMesh);

  pinSetterMesh = new THREE.Group();
  const head = new THREE.Mesh(new THREE.BoxGeometry(4.7, 0.34, 1.35), railMaterial);
  head.castShadow = true;
  pinSetterMesh.add(head);
  for (const pos of rackPositions()) {
    const cup = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.18, 0.18, 20),
      new THREE.MeshStandardMaterial({ color: 0x2d6470, roughness: 0.3, metalness: 0.18 })
    );
    cup.position.set(pos.x, -0.24, pos.z - LANE.pinZ + 0.18);
    cup.castShadow = true;
    pinSetterMesh.add(cup);
  }
  pinSetterMesh.position.set(0, 3.7, LANE.pinZ - 0.18);
  pinSetterMesh.visible = false;
  scene.add(pinSetterMesh);
}

function createBallReturn() {
  const beltMaterial = new THREE.MeshStandardMaterial({ color: 0x161f26, roughness: 0.42, metalness: 0.16 });
  const railMaterial = new THREE.MeshStandardMaterial({ color: 0xf0dca5, roughness: 0.3, metalness: 0.2 });
  const returnX = LANE.gutterX + 0.82;
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.12, LANE.length + 3.4), beltMaterial);
  belt.position.set(returnX, 0.16, LANE.centerZ - 0.7);
  belt.castShadow = true;
  belt.receiveShadow = true;
  scene.add(belt);
  for (const xOffset of [-0.34, 0.34]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.18, LANE.length + 3.2), railMaterial);
    rail.position.set(returnX + xOffset, 0.33, LANE.centerZ - 0.7);
    rail.castShadow = true;
    scene.add(rail);
  }
  for (let z = LANE.startZ - 5; z > LANE.pinZ - 5; z -= 4.2) {
    const roller = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.08, 0.58, 18),
      new THREE.MeshStandardMaterial({ color: 0x46c2a5, roughness: 0.36, metalness: 0.32 })
    );
    roller.rotation.z = Math.PI / 2;
    roller.position.set(returnX, 0.25, z);
    scene.add(roller);
  }
  returnBallMesh = new THREE.Mesh(
    new THREE.SphereGeometry(0.31, 32, 24),
    new THREE.MeshStandardMaterial({ color: selectedBall().color, roughness: 0.28, metalness: 0.08 })
  );
  returnBallMesh.visible = false;
  returnBallMesh.castShadow = true;
  scene.add(returnBallMesh);
}

function createLaneDecor() {
  const colors = [0x46c2a5, 0xffd166, 0xf07167, 0x8bd3dd];
  for (let z = LANE.startZ - 4; z > LANE.pinZ - 6; z -= 6.2) {
    colors.forEach((color, index) => {
      for (const side of [-1, 1]) {
        const panel = new THREE.Mesh(
          new THREE.BoxGeometry(0.08, 0.68, 1.25),
          new THREE.MeshStandardMaterial({
            color,
            emissive: color,
            emissiveIntensity: index % 2 === 0 ? 0.18 : 0.1,
            roughness: 0.35,
            metalness: 0.06,
          })
        );
        panel.position.set(side * 6.15, 1.2 + index * 0.62, z - index * 0.9);
        panel.castShadow = true;
        scene.add(panel);
      }
    });
  }
  for (const side of [-1, 1]) {
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(1.35, 0.38, LANE.length - 4),
      new THREE.MeshStandardMaterial({ color: side < 0 ? 0x2d6470 : 0x7b4f32, roughness: 0.45, metalness: 0.04 })
    );
    bench.position.set(side * 5.8, 0.18, LANE.centerZ - 1.5);
    bench.castShadow = true;
    bench.receiveShadow = true;
    scene.add(bench);
  }
}

function createStrikeEffects() {
  strikeBurst = new THREE.Group();
  strikeBurst.visible = false;
  scene.add(strikeBurst);
  const colors = [0xffd166, 0x46c2a5, 0xf07167, 0xf7f3e9];
  for (let i = 0; i < 56; i += 1) {
    const material = new THREE.MeshBasicMaterial({
      color: colors[i % colors.length],
      transparent: true,
      opacity: 0,
      depthWrite: false,
    });
    const particle = new THREE.Mesh(new THREE.SphereGeometry(0.035 + (i % 3) * 0.012, 10, 8), material);
    const angle = (i / 56) * Math.PI * 2;
    const speed = 1.6 + (i % 7) * 0.22;
    particle.userData.velocity = new THREE.Vector3(Math.cos(angle) * speed, 1.0 + (i % 5) * 0.28, Math.sin(angle) * speed * 0.7);
    particle.userData.origin = new THREE.Vector3(0, 1.25, LANE.pinZ - 0.6);
    particle.visible = false;
    strikeBurst.add(particle);
  }
}

function rackPositions() {
  const positions = [];
  const gapX = 0.43;
  const gapZ = 0.48;
  for (let row = 0; row < 4; row += 1) {
    for (let col = 0; col <= row; col += 1) {
      const x = (col - row / 2) * gapX;
      const z = LANE.pinZ - row * gapZ;
      positions.push({ x, z });
    }
  }
  return positions;
}

function setupInput() {
  window.addEventListener('keydown', (event) => {
    ensureAudio();
    if (event.repeat && event.code !== 'Space') return;
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') state.input.left = true;
    if (event.code === 'ArrowRight' || event.code === 'KeyD') state.input.right = true;
    if (event.code === 'KeyQ') state.input.hookLeft = true;
    if (event.code === 'KeyE') state.input.hookRight = true;
    if (event.code === 'Space' || event.code === 'Enter') state.input.charge = true;
    if (event.code === 'KeyR') resetCurrentGame();
    if (event.code === 'KeyF') toggleFullscreen();
    if (event.code === 'Escape' && document.fullscreenElement) document.exitFullscreen();
  });

  window.addEventListener('keyup', (event) => {
    if (event.code === 'ArrowLeft' || event.code === 'KeyA') state.input.left = false;
    if (event.code === 'ArrowRight' || event.code === 'KeyD') state.input.right = false;
    if (event.code === 'KeyQ') state.input.hookLeft = false;
    if (event.code === 'KeyE') state.input.hookRight = false;
    if (event.code === 'Space' || event.code === 'Enter') state.input.charge = false;
  });

  canvas.addEventListener('pointermove', (event) => {
    if (state.mode !== 'aim' && state.mode !== 'charging') return;
    if (state.input.pointerActive) {
      recordPointer(event);
      maybeUpdateTouchAimDuringSwipe(event);
      updateSpinPreviewFromPointer(event);
    } else {
      updateAimFromPointer(event);
    }
  });

  canvas.addEventListener('pointerdown', (event) => {
    ensureAudio();
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (state.mode !== 'aim' && state.mode !== 'charging') return;
    event.preventDefault();
    state.input.pointerActive = true;
    state.input.pointerId = event.pointerId;
    state.input.pointerStartX = event.clientX;
    state.input.pointerStartY = event.clientY;
    state.input.pointerStartTime = performance.now();
    state.input.pointerType = event.pointerType || 'mouse';
    state.input.pointerSamples = [];
    state.input.aimLocked = false;
    recordPointer(event);
    safeSetPointerCapture(event);
    updateAimFromPointer(event);
    state.input.charge = true;
  });

  canvas.addEventListener('pointerup', (event) => {
    if (!state.input.pointerActive || state.input.pointerId !== event.pointerId) return;
    event.preventDefault();
    recordPointer(event);
    finalizePointerRelease(event);
    state.input.pointerActive = false;
    state.input.pointerId = null;
    state.input.pointerType = '';
    state.input.pointerSamples = [];
    state.input.aimLocked = false;
    state.input.charge = false;
    safeReleasePointerCapture(event);
    if (state.mode === 'charging' && state.input.chargeWasDown) {
      launchBall();
      state.input.chargeWasDown = false;
    }
  });

  canvas.addEventListener('pointercancel', (event) => {
    if (state.input.pointerId === event.pointerId) {
      state.input.pointerActive = false;
      state.input.pointerId = null;
      state.input.charge = false;
      state.input.pointerType = '';
      state.input.pointerSamples = [];
      state.input.aimLocked = false;
    }
  });

  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  window.addEventListener('pointermove', (event) => {
    if (event.target === canvas) return;
    if (state.mode !== 'aim' && state.mode !== 'charging') return;
    if (!state.input.pointerActive || isUiPointerTarget(event.target)) return;
    recordPointer(event);
    maybeUpdateTouchAimDuringSwipe(event);
    updateSpinPreviewFromPointer(event);
  });

  window.addEventListener('pointerdown', (event) => {
    ensureAudio();
    if (event.target === canvas) return;
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (state.mode !== 'aim' && state.mode !== 'charging') return;
    if (isUiPointerTarget(event.target)) return;
    event.preventDefault();
    state.input.pointerActive = true;
    state.input.pointerId = event.pointerId;
    state.input.pointerStartX = event.clientX;
    state.input.pointerStartY = event.clientY;
    state.input.pointerStartTime = performance.now();
    state.input.pointerType = event.pointerType || 'mouse';
    state.input.pointerSamples = [];
    state.input.aimLocked = false;
    recordPointer(event);
    updateAimFromPointer(event);
    state.input.charge = true;
  });

  window.addEventListener('pointerup', (event) => {
    if (event.target === canvas) return;
    if (!state.input.pointerActive || state.input.pointerId !== event.pointerId) return;
    if (isUiPointerTarget(event.target) && state.mode !== 'charging') return;
    event.preventDefault();
    recordPointer(event);
    finalizePointerRelease(event);
    state.input.pointerActive = false;
    state.input.pointerId = null;
    state.input.pointerType = '';
    state.input.pointerSamples = [];
    state.input.aimLocked = false;
    state.input.charge = false;
    if (state.mode === 'charging' && state.input.chargeWasDown) {
      launchBall();
      state.input.chargeWasDown = false;
    }
  });
}

function recordPointer(event) {
  state.input.pointerLastX = event.clientX;
  state.input.pointerLastY = event.clientY;
  state.input.pointerLastTime = performance.now();
  state.input.pointerSamples.push({ x: event.clientX, y: event.clientY, t: state.input.pointerLastTime });
  if (state.input.pointerSamples.length > 18) state.input.pointerSamples.shift();
}

function safeSetPointerCapture(event) {
  try {
    canvas.setPointerCapture?.(event.pointerId);
  } catch {
    // Synthetic touch tests and some browser edge cases can lack an active pointer.
  }
}

function safeReleasePointerCapture(event) {
  try {
    canvas.releasePointerCapture?.(event.pointerId);
  } catch {
    // The pointer may already be released by the browser.
  }
}

function maybeUpdateTouchAimDuringSwipe(event) {
  if (state.input.pointerType !== 'touch') return;
  const rect = canvas.getBoundingClientRect();
  const upwardDistance = state.input.pointerStartY - event.clientY;
  if (!state.input.aimLocked && upwardDistance < rect.height * 0.08) {
    updateAimFromPointer(event);
  } else {
    state.input.aimLocked = true;
  }
}

function updateAimFromPointer(event) {
  const rect = canvas.getBoundingClientRect();
  const normalized = clamp((event.clientX - rect.left) / rect.width, 0, 1);
  const laneX = (normalized - 0.5) * (LANE.width - 0.76);
  state.aimX = clamp(laneX, -LANE.width / 2 + 0.38, LANE.width / 2 - 0.38);
  state.aimAngle = clamp((normalized - 0.5) * 0.22, -AIM_ANGLE_LIMIT, AIM_ANGLE_LIMIT);
  hudDirty = true;
}

function isUiPointerTarget(target) {
  return Boolean(target?.closest?.('#menu, button, a, input, select, textarea'));
}

function updateSpinPreviewFromPointer(event) {
  const rect = canvas.getBoundingClientRect();
  const dragScale = state.input.pointerType === 'touch' ? 0.3 : 0.22;
  const drag = (event.clientX - state.input.pointerStartX) / Math.max(1, rect.width * dragScale);
  const hookLimit = state.input.pointerType === 'touch' ? 0.68 : HOOK_LIMIT;
  state.spinAxis = clamp(drag, -hookLimit, hookLimit);
  state.hook = state.spinAxis;
  hudDirty = true;
}

function finalizePointerRelease(event) {
  const rect = canvas.getBoundingClientRect();
  const samples = state.input.pointerSamples.length >= 2
    ? state.input.pointerSamples
    : [{ x: state.input.pointerStartX, y: state.input.pointerStartY, t: state.input.pointerStartTime }, { x: event.clientX, y: event.clientY, t: performance.now() }];
  const first = samples[0];
  const last = samples[samples.length - 1];
  const recent = samples.find((sample) => last.t - sample.t <= 180) || first;
  const dx = last.x - recent.x;
  const dy = recent.y - last.y;
  const totalDx = last.x - first.x;
  const totalDy = first.y - last.y;
  const elapsed = Math.max(70, last.t - recent.t);
  const velocity = Math.hypot(dx, dy) / elapsed * 1000;
  const upwardness = clamp(dy / Math.max(1, Math.hypot(dx, dy)), 0, 1);
  const velocityPower = clamp((velocity - 260) / 1350, 0, 1);
  const distancePower = clamp(totalDy / Math.max(1, rect.height * 0.28), 0, 1);

  const mid = samples[Math.floor(samples.length / 2)] || first;
  const midT = clamp((mid.t - first.t) / Math.max(1, last.t - first.t), 0, 1);
  const lineMidX = first.x + (last.x - first.x) * midT;
  const curve = (mid.x - lineMidX) / Math.max(1, rect.width * 0.16);
  const curveAmount = Math.abs(curve);
  const flickSpin = totalDx / Math.max(1, rect.width * 0.24);
  let spin = clamp(flickSpin + curve * 0.42, -HOOK_LIMIT, HOOK_LIMIT);
  if (upwardness > 0.82 && Math.abs(spin) < 0.16 && curveAmount < 0.16) spin = 0;

  const isTouch = state.input.pointerType === 'touch';
  if (isTouch) {
    const swipePower = clamp(distancePower * 0.48 + velocityPower * 0.52, 0, 1);
    if (swipePower > 0.06) state.power = clamp(MIN_POWER + swipePower * (MAX_POWER - MIN_POWER), MIN_POWER, MAX_POWER);
    spin = clamp(spin, -0.72, 0.72);
  }

  const revFromSpin = Math.abs(spin) * 0.72;
  const revFromCurve = curveAmount * 0.5;
  const revFromSpeed = velocityPower * 0.22;
  state.spinAxis = spin;
  state.hook = spin;
  state.revRate = clamp(revFromSpin + revFromCurve + revFromSpeed, 0, 1);
  state.releaseFeedback = releaseFeedbackLabel(state.power, state.revRate, upwardness);
  hudDirty = true;
}

function releaseFeedbackLabel(power, revRate, upwardness) {
  if (power > 0.88 && upwardness > 0.74) return 'Clean release';
  if (revRate > 0.62 && upwardness > 0.54) return 'Strong revs';
  if (power < 0.36) return 'Soft roll';
  if (upwardness < 0.45) return 'Pulled release';
  return 'Good release';
}

function loop(time) {
  if (!running) return;
  const dt = Math.min(0.033, (time - lastTime) / 1000 || 1 / 60);
  lastTime = time;
  step(dt);
  render();
  requestAnimationFrame(loop);
}

function step(dt) {
  readGamepad();
  if (state.messageTimer > 0) {
    state.messageTimer -= dt;
    if (state.messageTimer <= 0) {
      state.message = '';
      hudDirty = true;
    }
  }

  if (state.mode === 'aim' || state.mode === 'charging') {
    updateAiming(dt);
  }

  if (state.mode === 'rolling') {
    updateRolling(dt);
  }

  if (state.mode === 'settling') {
    updateSettling(dt);
  }

  if (state.mode === 'sweeping' || state.mode === 'setting') {
    updatePinMachine(dt);
  }

  if (state.mode === 'returning') {
    updateBallReturn(dt);
  }

  updateStrikeEffects(dt);
  updateShotEffects(dt);
  updateKidBumpers(dt);

  world.timestep = dt;
  world.step();
  containLooseBodies();
  syncMeshes();
  updateCamera(dt);
  updateHelpers();

  if (hudDirty) renderHud();
}

function readGamepad() {
  const pad = navigator.getGamepads?.().find(Boolean);
  if (!pad) {
    state.input.controllerChargeWasDown = false;
    return;
  }
  const stickX = Math.abs(pad.axes[0] || 0) > 0.12 ? pad.axes[0] : 0;
  if (state.mode === 'aim' || state.mode === 'charging') {
    state.aimX = clamp(state.aimX + stickX * 0.052, -LANE.width / 2 + 0.38, LANE.width / 2 - 0.38);
    state.aimAngle = clamp(state.aimAngle + stickX * 0.0016, -AIM_ANGLE_LIMIT, AIM_ANGLE_LIMIT);
    const hookAxis = Math.abs(pad.axes[2] || 0) > 0.18 ? pad.axes[2] : 0;
    state.spinAxis = clamp(state.spinAxis + hookAxis * 0.018, -HOOK_LIMIT, HOOK_LIMIT);
    state.hook = state.spinAxis;
    state.revRate = Math.max(state.revRate, Math.abs(state.spinAxis) * 0.68);
  }
  const chargeDown = Boolean(pad.buttons[0]?.pressed || pad.buttons[7]?.pressed);
  if (chargeDown && !state.input.controllerChargeWasDown) state.input.charge = true;
  if (!chargeDown && state.input.controllerChargeWasDown) state.input.charge = false;
  state.input.controllerChargeWasDown = chargeDown;
}

function updateAiming(dt) {
  const ball = selectedBall();
  const aimSpeed = 2.25 * ball.control;
  const angleSpeed = 0.48 * ball.control;
  if (state.input.left) {
    state.aimX -= aimSpeed * dt;
    state.aimAngle -= angleSpeed * dt * 0.22;
  }
  if (state.input.right) {
    state.aimX += aimSpeed * dt;
    state.aimAngle += angleSpeed * dt * 0.22;
  }
  if (state.input.hookLeft) state.spinAxis = clamp(state.spinAxis - 1.45 * dt, -HOOK_LIMIT, HOOK_LIMIT);
  if (state.input.hookRight) state.spinAxis = clamp(state.spinAxis + 1.45 * dt, -HOOK_LIMIT, HOOK_LIMIT);
  state.hook = state.spinAxis;
  state.revRate = Math.abs(state.spinAxis) * 0.68;
  state.aimX = clamp(state.aimX, -LANE.width / 2 + 0.38, LANE.width / 2 - 0.38);
  state.aimAngle = clamp(state.aimAngle, -AIM_ANGLE_LIMIT, AIM_ANGLE_LIMIT);

  if (state.input.charge && !state.input.chargeWasDown) {
    state.mode = 'charging';
    state.charging = true;
    state.powerPhase = 0;
    state.power = MIN_POWER;
    hudDirty = true;
  }
  if (state.mode === 'charging' && state.input.charge) {
    state.powerPhase += POWER_RATE * dt;
    state.power = oscillatingPower(state.powerPhase);
    hudDirty = true;
  }
  if (state.mode === 'charging' && !state.input.charge && state.input.chargeWasDown) {
    launchBall();
  }
  state.input.chargeWasDown = state.input.charge;
}

function oscillatingPower(phase) {
  const cycle = phase % 2;
  const triangle = cycle <= 1 ? cycle : 2 - cycle;
  return MIN_POWER + triangle * (MAX_POWER - MIN_POWER);
}

function launchBall() {
  if (state.launched) return;
  playSound('release');
  const ball = selectedBall();
  state.launched = true;
  state.charging = false;
  state.mode = 'rolling';
  state.ui.shotPanelOpen = false;
  state.rollTime = 0;
  state.settleTime = 0;
  state.impactBoosted = false;
  state.impactX = null;
  state.guttered = false;
  ballMesh.visible = true;
  if (returnBallMesh) returnBallMesh.visible = false;
  if (!state.releaseFeedback) state.releaseFeedback = releaseFeedbackLabel(state.power, state.revRate, 0.75);
  toast(state.releaseFeedback);
  const releaseNoise = (Math.random() - 0.5) * (0.018 + (1 - ball.control) * 0.018);
  const releaseAngle = clamp(state.aimAngle + releaseNoise, -AIM_ANGLE_LIMIT, AIM_ANGLE_LIMIT);
  const speed = THREE.MathUtils.lerp(12, 24, state.power) * ball.speed * THREE.MathUtils.lerp(0.985, 1.015, Math.random());
  const side = Math.sin(releaseAngle) * speed * 0.46;
  const forward = -Math.cos(releaseAngle) * speed;
  const revs = state.revRate * ball.hook;
  const spin = state.spinAxis * revs;
  ballBody.setLinvel({ x: side, y: 0, z: forward }, true);
  ballBody.setAngvel({ x: -speed * 1.55, y: spin * 8.2, z: side * 0.95 }, true);
  ballBody.applyTorqueImpulse({ x: 0, y: spin * 1.1, z: -spin * 0.18 }, true);
  hudDirty = true;
}

function updateRolling(dt) {
  state.rollTime += dt;
  state.rollSoundTime -= dt;
  if (state.rollSoundTime <= 0) {
    playSound('roll', 0.12);
    state.rollSoundTime = 0.22;
  }
  const ball = selectedBall();
  const pos = ballBody.translation();
  const vel = ballBody.linvel();
  const ang = ballBody.angvel();
  const laneProgress = clamp((LANE.startZ - pos.z) / (LANE.startZ - LANE.pinZ), 0, 1);
  const oil = 1 - smoothstep(0, OIL_BREAKPOINT, laneProgress);
  const backendGrip = smoothstep(OIL_BREAKPOINT, 1, laneProgress);
  const speed = Math.max(0.1, Math.hypot(vel.x, vel.z));
  const revs = Math.abs(ang.y);
  const speedHookScale = clamp(14 / speed, 0.45, 1.55);
  const revHookScale = clamp(revs / 6.2, 0, 1.5);
  const laneGrip = 0.04 + backendGrip * 0.82 + (1 - oil) * 0.12;
  const hookForce = ang.y * ball.hook * laneGrip * speedHookScale * revHookScale * 0.014;
  if (pos.z < LANE.startZ - 1 && Math.abs(pos.x) < LANE.gutterX - 0.35) {
    ballBody.applyImpulse({ x: hookForce, y: 0, z: 0 }, true);
  }
  const revDecay = Math.max(0, 1 - dt * (0.1 + backendGrip * 0.52 + speed * 0.002));
  ballBody.setAngvel({ x: ang.x, y: ang.y * revDecay, z: ang.z }, true);
  state.revRate = clamp(Math.abs(ang.y) / 8.2, 0, 1);
  updateGutterState(pos, vel);
  if (state.guttered) {
    state.currentPinfall = 0;
    hudDirty = true;
  } else {
    const pinfall = countFallenPins();
    if (pinfall !== state.currentPinfall) {
      state.currentPinfall = pinfall;
      hudDirty = true;
    }
  }

  if (!state.guttered && !state.impactBoosted && pos.z < LANE.pinZ + 0.9) {
    state.impactX = pos.x;
    boostPinImpact();
    state.impactBoosted = true;
    triggerImpactEffect(pos.x, LANE.pinZ - 0.6);
    playSound('pins');
  }

  const slow = Math.hypot(vel.x, vel.y, vel.z) < 0.45 && state.rollTime > 2.1;
  const pastDeck = pos.z < LANE.pinZ - 3.8;
  if (pos.z < LANE.pinZ - 2.1) {
    ballMesh.visible = false;
  }
  const timedOut = state.rollTime > 9.2;
  if (slow || pastDeck || timedOut) {
    beginSettling();
  }
}

function updateGutterState(pos, vel) {
  if (state.career.kidMode) {
    const bumperLine = LANE.width / 2 - 0.16;
    if (Math.abs(pos.x) > bumperLine && pos.z > LANE.pinZ + 0.65) {
      const side = Math.sign(pos.x || vel.x || 1);
      ballBody.setTranslation({ x: side * bumperLine, y: Math.max(pos.y, LANE.ballY), z: pos.z }, true);
      ballBody.setLinvel({ x: -side * Math.max(1.15, Math.abs(vel.x) * 0.82), y: 0, z: vel.z * 0.985 }, true);
      ballBody.applyTorqueImpulse({ x: 0, y: -side * 0.32, z: side * 0.08 }, true);
      state.bumperEffectTime = 0.55;
      playSound('bumper', 0.75);
    }
    state.guttered = false;
    return;
  }
  const gutterLine = LANE.width / 2 + 0.16;
  if (!state.guttered && Math.abs(pos.x) > gutterLine && pos.z > LANE.pinZ + 0.65) {
    state.guttered = true;
    state.impactX = null;
    toast('Gutter ball');
  }
  if (!state.guttered) return;
  const gutterX = Math.sign(pos.x || vel.x || 1) * (LANE.width / 2 + 0.44);
  ballBody.setTranslation({ x: gutterX, y: Math.min(pos.y, LANE.ballY - 0.16), z: pos.z }, true);
  ballBody.setLinvel({ x: vel.x * 0.08, y: 0, z: vel.z * 0.96 }, true);
}

function beginSettling() {
  if (state.mode === 'settling') return;
  state.mode = 'settling';
  state.settleTime = 0;
  hudDirty = true;
}

function updateSettling(dt) {
  state.settleTime += dt;
  if (state.guttered) {
    if (state.currentPinfall !== 0) {
      state.currentPinfall = 0;
      hudDirty = true;
    }
  } else {
    const pinfall = countFallenPins();
    if (pinfall !== state.currentPinfall) {
      state.currentPinfall = pinfall;
      hudDirty = true;
    }
  }
  const allQuiet = pins.every((pin) => {
    if (!pin.active) return true;
    const v = pin.body.linvel();
    const w = pin.body.angvel();
    return Math.hypot(v.x, v.y, v.z) + Math.hypot(w.x, w.y, w.z) < 0.7;
  });
  if (state.settleTime > 2.25 || (state.settleTime > 1.45 && allQuiet)) {
    finishRollAndStartMachine();
  }
}

function boostPinImpact() {
  const ballPos = ballBody.translation();
  const ballVel = ballBody.linvel();
  pins.forEach((pin, index) => {
    if (!pin.active) return;
    const pos = pin.body.translation();
    const dx = pos.x - ballPos.x;
    const dz = pos.z - ballPos.z;
    const distance = Math.hypot(dx, dz);
    if (distance > 0.72) return;
    const strength = (0.72 - distance) / 0.72;
    const side = dx || (index % 2 === 0 ? -0.4 : 0.4);
    const forward = dz || -0.7;
    const mag = 0.05 + strength * 0.16;
    pin.body.applyImpulse(
      {
        x: side * mag + ballVel.x * 0.0025,
        y: 0.035 + strength * 0.04,
        z: forward * mag + ballVel.z * 0.0025,
      },
      true
    );
    pin.body.applyTorqueImpulse(
      {
        x: (index % 2 === 0 ? -1 : 1) * (0.08 + strength * 0.14),
        y: side * 0.04,
        z: (index % 3 - 1) * (0.06 + strength * 0.09),
      },
      true
    );
  });
}

function finishRollAndStartMachine() {
  const standingBefore = standingPinsForRoll();
  const standingAfter = countStandingPins();
  const rawPinfall = clamp(standingBefore - standingAfter, 0, standingBefore);
  const pinfall = state.guttered ? 0 : adjustPinfallForPocket(rawPinfall, standingBefore);
  state.lastShotPins = pinfall;
  state.currentPinfall = pinfall;

  if (state.playMode === 'practice') {
    finishPracticeRoll(pinfall, standingBefore);
    return;
  }

  applyRegulationRoll(pinfall);
  const finished = state.regulation.done;
  const strike = pinfall === 10;
  const spare = isLastRollSpare();
  if (strike) triggerStrikeEffect();
  awardCareer(pinfall, strike ? 48 : spare ? 30 : 8 + pinfall * 2, finished);
  toast(strike ? 'Strike' : spare ? 'Spare' : `${pinfall} pins`);
  const noPinsTouched = pinfall === 0 && standingBefore === 10;
  if (finished) {
    if (noPinsTouched) beginBallReturn('result');
    else beginPinMachine('result');
  } else {
    const frame = state.regulation.frames[state.regulation.frameIndex];
    const needsFreshRack = frame.rolls.length === 0 || state.regulation.pendingFreshRack;
    const action = needsFreshRack ? 'freshRack' : 'clearFallen';
    if (noPinsTouched) beginBallReturn(action);
    else beginPinMachine(action);
  }
  hudDirty = true;
}

function finishPracticeRoll(pinfall, standingBefore) {
  state.practice.shots += 1;
  awardCareer(pinfall, pinfall === 10 ? 36 : 6 + pinfall * 2, false);
  const noPinsTouched = pinfall === 0 && standingBefore === 10;
  if (state.practice.rollInRack === 0) {
    if (pinfall === 10) {
      state.practice.best = Math.max(state.practice.best, 10);
      state.practice.streak += 1;
      state.practice.firstRollPins = 0;
      triggerStrikeEffect();
      toast('Practice strike');
      beginPinMachine('freshRack');
      hudDirty = true;
      return;
    }
    state.practice.firstRollPins = pinfall;
    state.practice.rollInRack = 1;
    state.practice.streak = 0;
    toast(`${pinfall} pins - spare try`);
    if (noPinsTouched) beginBallReturn('clearFallen');
    else beginPinMachine('clearFallen');
    hudDirty = true;
    return;
  }

  const rackTotal = clamp(state.practice.firstRollPins + pinfall, 0, 10);
  state.practice.best = Math.max(state.practice.best, rackTotal);
  const spare = rackTotal === 10;
  toast(spare ? 'Practice spare' : `${rackTotal} pins this rack`);
  state.practice.rollInRack = 0;
  state.practice.firstRollPins = 0;
  if (noPinsTouched) beginBallReturn('freshRack');
  else beginPinMachine('freshRack');
  hudDirty = true;
}

function adjustPinfallForPocket(rawPinfall, standingBefore) {
  if (standingBefore !== 10 || rawPinfall !== 10) return rawPinfall;
  const impactX = Math.abs(state.impactX ?? 0);
  if (impactX > 0.88) return 7;
  if (impactX > 0.62) return 8;
  if (impactX > 0.42 && state.power < 0.92) return 9;
  return rawPinfall;
}

function beginPinMachine(action) {
  state.pendingMachineAction = action;
  state.machineTime = 0;
  state.mode = 'sweeping';
  ballMesh.visible = false;
  startBallReturnVisual();
  playSound('machine');
  playSound('return', 0.7);
  if (sweeperMesh) {
    sweeperMesh.visible = true;
    sweeperMesh.position.z = LANE.pinZ + 1.55;
  }
  if (pinSetterMesh) {
    pinSetterMesh.visible = false;
  }
  hudDirty = true;
}

function beginBallReturn(action) {
  state.pendingMachineAction = action;
  state.machineTime = 0;
  state.mode = 'returning';
  ballMesh.visible = false;
  if (sweeperMesh) sweeperMesh.visible = false;
  if (pinSetterMesh) pinSetterMesh.visible = false;
  startBallReturnVisual();
  playSound('return');
  hudDirty = true;
}

function startBallReturnVisual() {
  const ballPos = ballBody.translation();
  state.returnTime = 0;
  state.returnDuration = 2.85;
  state.returnStart = {
    x: clamp(ballPos.x, -1.9, 1.9),
    y: Math.max(0.18, Math.min(LANE.ballY, ballPos.y)),
    z: clamp(ballPos.z, LANE.pinZ - 5.2, LANE.pinZ - 1.8),
  };
  if (returnBallMesh) {
    returnBallMesh.visible = true;
    returnBallMesh.position.set(state.returnStart.x, state.returnStart.y, state.returnStart.z);
  }
}

function updatePinMachine(dt) {
  state.machineTime += dt;
  updateReturnBall(dt);
  if (state.mode === 'sweeping') {
    const t = clamp(state.machineTime / 1.15, 0, 1);
    const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    if (sweeperMesh) {
      sweeperMesh.visible = true;
      sweeperMesh.position.z = THREE.MathUtils.lerp(LANE.pinZ + 1.55, LANE.pinZ - 5.55, eased);
    }
    if (t >= 0.72 && state.pendingMachineAction !== 'clearApplied') {
      if (state.pendingMachineAction === 'clearFallen') {
        clearFallenPins();
        state.pendingMachineAction = 'clearApplied';
      } else {
        hideAllPinsForMachine();
        state.pendingMachineAction = `${state.pendingMachineAction}:pinsHidden`;
      }
    }
    if (t >= 1) {
      if (state.pendingMachineAction === 'clearApplied') {
        finishMachineOrWaitForReturn();
      } else {
        state.mode = 'setting';
        state.machineTime = 0;
        if (sweeperMesh) sweeperMesh.visible = false;
        if (pinSetterMesh) pinSetterMesh.visible = true;
      }
    }
    return;
  }

  if (state.mode === 'setting') {
    const t = clamp(state.machineTime / 1.35, 0, 1);
    const down = t < 0.5 ? t / 0.5 : 1 - (t - 0.5) / 0.5;
    if (pinSetterMesh) {
      pinSetterMesh.visible = true;
      pinSetterMesh.position.y = THREE.MathUtils.lerp(3.75, 1.18, smoothstep(0, 1, down));
    }
    if (t > 0.43 && t < 0.58 && !state.pendingMachineAction?.includes('rackPlaced')) {
      resetPins(true);
      state.pendingMachineAction = `${state.pendingMachineAction}:rackPlaced`;
    }
    if (t >= 1) {
      finishMachineOrWaitForReturn();
    }
  }
}

function updateBallReturn(dt) {
  state.machineTime += dt;
  updateReturnBall(dt);
  if (state.returnTime >= state.returnDuration) {
    finishMachineCycle();
  }
}

function updateReturnBall(dt) {
  if (!returnBallMesh || !returnBallMesh.visible) return;
  state.returnTime = Math.min(state.returnDuration, state.returnTime + dt);
  const t = clamp(state.returnTime / state.returnDuration, 0, 1);
  const dropT = clamp(t / 0.18, 0, 1);
  const beltT = clamp((t - 0.18) / 0.82, 0, 1);
  const returnX = LANE.gutterX + 0.82;
  const chuteX = THREE.MathUtils.lerp(state.returnStart.x, returnX, smoothstep(0, 1, dropT));
  const chuteZ = THREE.MathUtils.lerp(state.returnStart.z, LANE.pinZ - 4.45, smoothstep(0, 1, dropT));
  const chuteY = THREE.MathUtils.lerp(state.returnStart.y, 0.18, smoothstep(0, 1, dropT));
  const beltZ = THREE.MathUtils.lerp(LANE.pinZ - 4.45, LANE.startZ - 2.4, smoothstep(0, 1, beltT));
  returnBallMesh.position.set(
    t < 0.18 ? chuteX : returnX,
    t < 0.18 ? chuteY : 0.52 + Math.sin(beltT * Math.PI) * 0.06,
    t < 0.18 ? chuteZ : beltZ
  );
  returnBallMesh.rotation.x -= 0.18 + beltT * 0.08;
}

function finishMachineOrWaitForReturn() {
  if (sweeperMesh) sweeperMesh.visible = false;
  if (pinSetterMesh) pinSetterMesh.visible = false;
  if (state.returnTime >= state.returnDuration) {
    finishMachineCycle();
    return;
  }
  state.mode = 'returning';
  state.machineTime = 0;
  hudDirty = true;
}

function triggerStrikeEffect() {
  state.strikeEffectTime = 1.8;
  playSound('strike');
  if (!strikeBurst) return;
  strikeBurst.visible = true;
  strikeBurst.children.forEach((particle) => {
    particle.visible = true;
    particle.position.copy(particle.userData.origin);
    particle.material.opacity = 1;
  });
}

function updateStrikeEffects(dt) {
  if (state.strikeEffectTime <= 0 || !strikeBurst) return;
  state.strikeEffectTime = Math.max(0, state.strikeEffectTime - dt);
  const age = 1.8 - state.strikeEffectTime;
  const fade = clamp(state.strikeEffectTime / 1.1, 0, 1);
  strikeBurst.children.forEach((particle, index) => {
    const velocity = particle.userData.velocity;
    particle.position.copy(particle.userData.origin).addScaledVector(velocity, age);
    particle.position.y -= age * age * 1.35;
    particle.position.x += Math.sin(age * 10 + index) * 0.05;
    particle.material.opacity = fade;
    particle.scale.setScalar(1 + age * 1.7);
  });
  if (state.strikeEffectTime <= 0) {
    strikeBurst.visible = false;
    strikeBurst.children.forEach((particle) => {
      particle.visible = false;
      particle.material.opacity = 0;
    });
  }
}

function triggerImpactEffect(x, z) {
  state.impactEffectTime = 0.42;
  if (!impactFlashMesh) return;
  impactFlashMesh.position.set(clamp(x, -1.1, 1.1), 0.12, z);
  impactFlashMesh.scale.setScalar(0.35);
  impactFlashMesh.material.opacity = 0.85;
  impactFlashMesh.visible = true;
}

function updateShotEffects(dt) {
  if (state.mode === 'rolling' && ballMesh.visible) {
    const head = ballTrail.shift();
    head.position.copy(ballMesh.position);
    head.quaternion.copy(ballMesh.quaternion);
    head.userData.age = 0;
    head.visible = true;
    ballTrail.push(head);
  }
  ballTrail.forEach((ghost) => {
    ghost.userData.age += dt;
    const fade = clamp(1 - ghost.userData.age / 0.42, 0, 1);
    ghost.material.opacity = fade * 0.28;
    ghost.scale.setScalar(0.72 + fade * 0.42);
    if (fade <= 0) ghost.visible = false;
  });
  if (state.impactEffectTime > 0 && impactFlashMesh) {
    state.impactEffectTime = Math.max(0, state.impactEffectTime - dt);
    const t = 1 - state.impactEffectTime / 0.42;
    impactFlashMesh.visible = true;
    impactFlashMesh.scale.setScalar(0.45 + t * 1.9);
    impactFlashMesh.material.opacity = (1 - t) * 0.74;
  } else if (impactFlashMesh) {
    impactFlashMesh.visible = false;
  }
}

function hideAllPinsForMachine() {
  pins.forEach((pin) => {
    pin.active = false;
    pin.fallen = false;
    pin.mesh.visible = false;
    pin.body.setEnabled(false);
  });
}

function finishMachineCycle() {
  const action = state.pendingMachineAction || '';
  if (sweeperMesh) sweeperMesh.visible = false;
  if (pinSetterMesh) pinSetterMesh.visible = false;
  if (action.includes('result')) {
    state.mode = 'result';
    state.launched = false;
    showResult();
  } else {
    if (action.includes('freshRack')) {
      state.regulation.pendingFreshRack = false;
    }
    resetForNextRoll(false);
  }
  if (returnBallMesh) returnBallMesh.visible = false;
  state.pendingMachineAction = null;
  state.machineTime = 0;
  state.returnTime = 0;
  hudDirty = true;
}

function standingPinsForRoll() {
  if (state.playMode === 'practice') {
    return state.practice.rollInRack === 1 ? Math.max(0, 10 - state.practice.firstRollPins) : 10;
  }
  const frame = state.regulation.frames[state.regulation.frameIndex];
  if (state.regulation.frameIndex === 9) {
    if (frame.rolls.length === 0) return 10;
    if (frame.rolls.length === 1) {
      return frame.rolls[0] === 10 ? 10 : Math.max(0, 10 - frame.rolls[0]);
    }
    if (frame.rolls[0] === 10) {
      return frame.rolls[1] === 10 ? 10 : Math.max(0, 10 - frame.rolls[1]);
    }
    if (frame.rolls[0] + frame.rolls[1] === 10) return 10;
    return 0;
  }
  return frame.rolls.length === 0 ? 10 : Math.max(0, 10 - frame.rolls[0]);
}

function preparePinsAfterRegulationRoll() {
  const frame = state.regulation.frames[state.regulation.frameIndex];
  const needsFreshRack = frame.rolls.length === 0 || state.regulation.pendingFreshRack;
  if (needsFreshRack) {
    resetPins(true);
    state.regulation.pendingFreshRack = false;
  } else {
    clearFallenPins();
  }
}

function applyRegulationRoll(pinfall) {
  const game = state.regulation;
  const frame = game.frames[game.frameIndex];
  frame.rolls.push(pinfall);
  game.rolls.push(pinfall);

  if (game.frameIndex < 9) {
    if (frame.rolls[0] === 10 || frame.rolls.length === 2) {
      game.frameIndex += 1;
      game.pendingFreshRack = true;
    }
  } else {
    const rolls = frame.rolls;
    if (rolls.length === 1 && rolls[0] === 10) {
      game.pendingFreshRack = true;
    } else if (rolls.length === 2) {
      if ((rolls[0] === 10 && rolls[1] === 10) || (rolls[0] !== 10 && rolls[0] + rolls[1] === 10)) {
        game.pendingFreshRack = true;
      } else {
        game.done = rolls[0] !== 10;
      }
    } else if (rolls.length === 3) {
      game.done = true;
    }
  }

  game.score = scoreGame(game.frames);
  if (game.done) {
    state.career.games += 1;
    state.career.bestScore = Math.max(state.career.bestScore, game.score.total);
  }
  saveCareer();
}

function isLastRollSpare() {
  if (state.playMode !== 'career') return false;
  const frame = state.regulation.frames[Math.min(9, state.regulation.frameIndex)];
  return frame?.rolls.length === 2 && frame.rolls[0] !== 10 && frame.rolls[0] + frame.rolls[1] === 10;
}

function scoreGame(frames) {
  const rolls = frames.flatMap((frame) => frame.rolls);
  let total = 0;
  let rollIndex = 0;
  const frameScores = [];
  for (let frameIndex = 0; frameIndex < 10; frameIndex += 1) {
    const first = rolls[rollIndex];
    if (first == null) {
      frameScores.push(null);
      break;
    }
    if (first === 10 && frameIndex < 9) {
      const bonusA = rolls[rollIndex + 1];
      const bonusB = rolls[rollIndex + 2];
      if (bonusA == null || bonusB == null) frameScores.push(null);
      else {
        total += 10 + bonusA + bonusB;
        frameScores.push(total);
      }
      rollIndex += 1;
    } else {
      const second = rolls[rollIndex + 1];
      if (second == null) {
        frameScores.push(null);
        break;
      }
      if (frameIndex < 9 && first + second === 10) {
        const bonus = rolls[rollIndex + 2];
        if (bonus == null) frameScores.push(null);
        else {
          total += 10 + bonus;
          frameScores.push(total);
        }
      } else if (frameIndex === 9) {
        total += frames[9].rolls.reduce((sum, roll) => sum + roll, 0);
        frameScores.push(total);
      } else {
        total += first + second;
        frameScores.push(total);
      }
      rollIndex += frameIndex === 9 ? frames[9].rolls.length : 2;
    }
  }
  return { total, frameScores };
}

function resetForNextRoll(firstReset) {
  const z = LANE.startZ;
  const x = clamp(state.aimX, -LANE.width / 2 + 0.38, LANE.width / 2 - 0.38);
  ballBody.setTranslation({ x, y: LANE.ballY, z }, true);
  ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
  ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
  state.mode = firstReset && state.mode === 'menu' ? 'menu' : 'aim';
  state.launched = false;
  state.charging = false;
  state.power = 0;
  state.powerPhase = 0;
  state.spinAxis = 0;
  state.hook = 0;
  state.revRate = 0;
  state.releaseFeedback = '';
  state.rollTime = 0;
  state.settleTime = 0;
  state.currentPinfall = 0;
  state.impactBoosted = false;
  state.impactX = null;
  state.guttered = false;
  ballMesh.visible = true;
  if (returnBallMesh) returnBallMesh.visible = false;
  state.input.chargeWasDown = false;
  state.input.aimLocked = false;
  hudDirty = true;
}

function resetPins(fullRack) {
  const starts = rackPositions();
  pins.forEach((pin, index) => {
    const pos = starts[index];
    pin.start = pos;
    pin.active = true;
    pin.fallen = false;
    pin.mesh.visible = true;
    pin.body.setEnabled(true);
    pin.body.setTranslation({ x: pos.x, y: LANE.pinY, z: pos.z }, true);
    pin.body.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    pin.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    pin.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  });
  if (fullRack) state.currentPinfall = 0;
}

function clearFallenPins() {
  pins.forEach((pin) => {
    if (pin.fallen || isPinFallen(pin)) {
      pin.active = false;
      pin.mesh.visible = false;
      pin.body.setEnabled(false);
    } else {
      pin.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      pin.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    }
  });
}

function countFallenPins() {
  return pins.filter((pin) => {
    if (!pin.active) return false;
    if (pin.fallen || isPinFallen(pin)) {
      pin.fallen = true;
      return true;
    }
    return false;
  }).length;
}

function countStandingPins() {
  return pins.filter((pin) => pin.active && !pin.fallen && !isPinFallen(pin)).length;
}

function isPinFallen(pin) {
  const t = pin.body.translation();
  const r = pin.body.rotation();
  const upY = 1 - 2 * (r.x * r.x + r.z * r.z);
  return t.y < 0.28 || Math.abs(t.x) > 2.08 || t.z < LANE.pinZ - 2.35 || upY < 0.5;
}

function containLooseBodies() {
  if (!['rolling', 'settling', 'sweeping', 'setting', 'returning'].includes(state.mode)) return;
  const ballPos = ballBody.translation();
  if (ballPos.z < LANE.pinZ - 6.5 || ballPos.y < 0.18) {
    ballBody.setTranslation(
      {
        x: clamp(ballPos.x, -2.45, 2.45),
        y: LANE.ballY,
        z: clamp(ballPos.z, LANE.pinZ - 6.5, LANE.startZ),
      },
      true
    );
    ballBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    ballBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  pins.forEach((pin) => {
    if (!pin.active) return;
    const pos = pin.body.translation();
    const clamped = {
      x: clamp(pos.x, -2.02, 2.02),
      y: clamp(pos.y, 0.22, 2.05),
      z: clamp(pos.z, LANE.pinZ - 4.95, LANE.pinZ + 0.65),
    };
    if (clamped.x !== pos.x || clamped.y !== pos.y || clamped.z !== pos.z) {
      pin.body.setTranslation(clamped, true);
      const v = pin.body.linvel();
      pin.body.setLinvel(
        {
          x: Math.abs(pos.x) > 2.02 ? -v.x * 0.18 : v.x * 0.32,
          y: (pos.y > 2.05 ? -Math.abs(v.y) : Math.max(0, v.y)) * 0.16,
          z: (pos.z < LANE.pinZ - 4.95 || pos.z > LANE.pinZ + 0.65) ? -v.z * 0.18 : v.z * 0.32,
        },
        true
      );
      const w = pin.body.angvel();
      pin.body.setAngvel({ x: w.x * 0.45, y: w.y * 0.45, z: w.z * 0.45 }, true);
    }
  });
}

function syncMeshes() {
  const bp = ballBody.translation();
  const br = ballBody.rotation();
  ballMesh.position.set(bp.x, bp.y, bp.z);
  ballMesh.quaternion.set(br.x, br.y, br.z, br.w);
  pins.forEach((pin) => {
    if (!pin.mesh.visible) return;
    const t = pin.body.translation();
    const r = pin.body.rotation();
    pin.mesh.position.set(t.x, t.y - 0.42, t.z);
    pin.mesh.quaternion.set(r.x, r.y, r.z, r.w);
  });
}

function updateCamera(dt) {
  const bp = ballBody.translation();
  const liveRoll = state.mode === 'rolling' || state.mode === 'settling';
  const pinView = liveRoll && bp.z < LANE.pinZ + 6.2;
  const followZ = pinView ? LANE.pinZ + 15.4 : liveRoll ? clamp(bp.z + 10.5, LANE.pinZ + 15.4, LANE.startZ + 7.5) : LANE.startZ + 6.4;
  const target = new THREE.Vector3(
    pinView ? 0 : clamp(bp.x * 0.36, -1.7, 1.7),
    pinView ? 4.25 : liveRoll ? 3.45 : 2.95,
    followZ
  );
  camera.position.lerp(target, 1 - Math.pow(0.001, dt));
  const look = new THREE.Vector3(
    pinView ? 0 : liveRoll ? bp.x * 0.4 : 0,
    pinView ? 0.58 : liveRoll ? 0.45 : 0.62,
    pinView ? LANE.pinZ - 0.85 : liveRoll ? Math.min(bp.z - 9, LANE.pinZ - 0.6) : LANE.pinZ + 0.6
  );
  camera.lookAt(look);
}

function updateHelpers() {
  const visible = state.mode === 'aim' || state.mode === 'charging';
  aimLine.visible = visible;
  if (pocketHighlight) pocketHighlight.visible = visible;
  powerRing.visible = visible || state.mode === 'rolling' || state.mode === 'settling';
  aimLine.position.set(state.aimX, 0.08, LANE.startZ - 0.4);
  aimLine.rotation.y = state.aimAngle;
  const points = trajectoryLine.geometry.attributes.position;
  const ball = selectedBall();
  const projectedSpin = state.spinAxis * ball.hook * Math.max(0.25, state.revRate || Math.abs(state.spinAxis) * 0.55);
  for (let i = 0; i < points.count; i += 1) {
    const t = i / (points.count - 1);
    const z = -t * 9.6;
    const delayedHook = Math.max(0, (t - 0.56) / 0.44);
    const x = projectedSpin * delayedHook * delayedHook * 1.55;
    points.setXYZ(i, x, 0.1, z);
  }
  points.needsUpdate = true;
  if (pocketHighlight) {
    pocketHighlight.children.forEach((pocket, index) => {
      const sign = index === 0 ? -1 : 1;
      const pocketBias = state.spinAxis || state.aimAngle;
      const active = Math.abs(pocketBias) < 0.04 || Math.sign(pocketBias) === sign;
      pocket.material.opacity = active ? 0.32 : 0.11;
      pocket.scale.setScalar(active ? 1.08 : 0.86);
    });
  }
  powerRing.position.copy(ballMesh.position);
  const scale = 0.72 + state.power * 0.58;
  powerRing.scale.set(scale, scale, scale);
  powerRing.material.opacity = visible ? 0.38 + state.power * 0.44 : 0.18;
}

function updateKidBumpers(dt) {
  state.bumperEffectTime = Math.max(0, state.bumperEffectTime - dt);
  kidBumperMeshes.forEach((bumper, index) => {
    bumper.visible = state.career.kidMode;
    if (!bumper.visible) return;
    const pulse = 1 + Math.sin((0.55 - state.bumperEffectTime) * 28 + index) * 0.08 * clamp(state.bumperEffectTime / 0.55, 0, 1);
    bumper.scale.set(pulse, 1, pulse);
    bumper.material.emissiveIntensity = 0.18 + clamp(state.bumperEffectTime / 0.55, 0, 1) * 0.55;
  });
}

function render() {
  renderer.render(scene, camera);
}

function renderHud() {
  hudDirty = false;
  updateWorldScoreboard();
  const score = state.regulation.score.total;
  const ball = selectedBall();
  hud.innerHTML = `
    <div class="mobile-hud-actions">
      <button type="button" data-action="drawer">${state.ui.drawerOpen ? 'Close' : 'Menu'}</button>
      <button type="button" data-action="shotPanel">${state.ui.shotPanelOpen ? 'Hide' : 'Shot'}</button>
    </div>
    <div class="topbar">
      <section class="brand panel">
        <h1>Strike Lab Bowling</h1>
        <p>${state.playMode === 'practice' ? `Practice: ${state.practice.shots} shots, best ${state.practice.best}` : `Frame ${Math.min(10, state.regulation.frameIndex + 1)} · Score ${score}`}</p>
      </section>
      ${state.playMode === 'practice' ? renderPracticeScoreboard() : renderScorecard()}
      ${renderStatusPanel(ball)}
    </div>
    <button type="button" class="drawer-scrim ${state.ui.drawerOpen ? 'open' : ''}" data-action="drawerClose" aria-label="Close menu"></button>
    <section class="shot panel ${state.ui.shotPanelOpen ? 'open' : ''}">
      <h2>${shotLabel()}${state.releaseFeedback ? ` <span>${escapeHtml(state.releaseFeedback)}</span>` : ''}</h2>
      <p class="shot-hint">Desktop: move mouse to aim, hold for timing, flick up or up-left/right to release spin. Touch: drag to line up, swipe up with curve for revs.</p>
      <div class="meters">
        ${renderMeter('Power', state.power)}
        ${renderMeter('Spin', (state.spinAxis + 1) / 2)}
        ${renderMeter('Revs', state.revRate)}
      </div>
    </section>
    <div class="toast ${state.message ? 'visible' : ''}">${escapeHtml(state.message)}</div>
  `;
  hud.querySelectorAll('button[data-action]').forEach((button) => {
    button.addEventListener('click', () => handleAction(button.dataset.action));
  });
  hud.querySelectorAll('input[data-action]').forEach((input) => {
    input.addEventListener('change', () => handleAction(input.dataset.action));
  });
}

function renderStatusPanel(ball) {
  return `
    <section class="career panel ${state.ui.drawerOpen ? 'open' : ''}" aria-label="Game menu and settings">
      <div class="drawer-head">
        <h2>Career</h2>
        <button type="button" data-action="drawerClose" class="icon-button">Close</button>
      </div>
      <div class="stat-line"><span>Level</span><strong>${state.career.level}</strong></div>
      <div class="stat-line"><span>Coins</span><strong>${state.career.coins}</strong></div>
      <div class="stat-line"><span>Best</span><strong>${state.career.bestScore}</strong></div>
      <div class="stat-line"><span>Ball</span><strong>${ball.name}</strong></div>
      <label class="toggle-row">
        <span>
          <strong>Kid Mode</strong>
          <small>Bumpers keep shots out of the gutters.</small>
        </span>
        <input type="checkbox" data-action="kidMode" ${state.career.kidMode ? 'checked' : ''} />
      </label>
      <div class="nav-row">
        <button type="button" data-action="career">Career</button>
        <button type="button" data-action="practice" class="secondary">Practice</button>
        <button type="button" data-action="shop" class="secondary">Shop</button>
        <button type="button" data-action="reset" class="secondary">Reset</button>
      </div>
    </section>
  `;
}

function renderScorecard() {
  const score = state.regulation.score;
  return `
    <section class="scorecard panel" aria-label="Scorecard">
      ${state.regulation.frames
        .map((frame, index) => {
          const rolls = formatRolls(frame.rolls, index);
          const slots = index === 9 ? 3 : 2;
          const cells = Array.from({ length: slots }, (_, i) => `<span>${rolls[i] ?? ''}</span>`).join('');
          return `
            <div class="frame ${index === state.regulation.frameIndex && !state.regulation.done ? 'active' : ''}">
              <div class="frame-label">${index + 1}</div>
              <div class="rolls">${cells}</div>
              <div class="frame-score">${score.frameScores[index] ?? ''}</div>
            </div>
          `;
        })
        .join('')}
    </section>
  `;
}

function renderPracticeScoreboard() {
  const livePins = livePinDisplay();
  const pinLabel = state.mode === 'rolling' || state.mode === 'settling' || state.mode === 'sweeping' ? 'Live' : 'Last';
  return `
    <section class="practice-board panel" aria-label="Practice scoreboard">
      <div>
        <span>Shots</span>
        <strong>${state.practice.shots}</strong>
      </div>
      <div>
        <span>${pinLabel}</span>
        <strong>${livePins}</strong>
      </div>
      <div>
        <span>Rack</span>
        <strong>${state.practice.rollInRack === 1 ? `${state.practice.firstRollPins}/` : '-'}</strong>
      </div>
      <div>
        <span>Best</span>
        <strong>${state.practice.best}</strong>
      </div>
      <div>
        <span>Strike Streak</span>
        <strong>${state.practice.streak}</strong>
      </div>
    </section>
  `;
}

function practiceRackLabel() {
  return state.practice.rollInRack === 1
    ? `shot ${state.practice.shots + 1}, spare try after ${state.practice.firstRollPins}`
    : `${state.practice.shots} shots`;
}

function livePinDisplay() {
  if (state.mode === 'rolling' || state.mode === 'settling') return state.currentPinfall;
  if (state.mode === 'sweeping' || state.mode === 'setting' || state.mode === 'returning') return state.lastShotPins;
  return state.lastShotPins;
}

function formatRolls(rolls, frameIndex) {
  if (frameIndex === 9) {
    return rolls.map((roll, i) => {
      if (roll === 10) return 'X';
      if (i > 0 && rolls[i - 1] !== 10 && rolls[i - 1] + roll === 10) return '/';
      return roll === 0 ? '-' : String(roll);
    });
  }
  if (rolls[0] === 10) return ['', 'X'];
  return rolls.map((roll, i) => {
    if (i === 1 && rolls[0] + roll === 10) return '/';
    return roll === 0 ? '-' : String(roll);
  });
}

function renderMeter(label, value) {
  return `
    <div class="meter">
      <span>${label}</span>
      <div class="bar"><div class="fill" style="width: ${Math.round(clamp(value, 0, 1) * 100)}%"></div></div>
    </div>
  `;
}

function shotLabel() {
  if (state.mode === 'rolling') return 'Rolling';
  if (state.mode === 'settling') return 'Watching the hit';
  if (state.mode === 'sweeping') return 'Clearing the deck';
  if (state.mode === 'setting') return 'Setting fresh pins';
  if (state.mode === 'returning') return 'Ball return';
  if (state.mode === 'charging') return 'Release to launch';
  if (state.mode === 'result') return 'Game complete';
  return 'Aim, charge, release';
}

function updateWorldScoreboard() {
  if (!scoreboardCanvas || !scoreboardTexture) return;
  const ctx = scoreboardCanvas.getContext('2d');
  ctx.clearRect(0, 0, scoreboardCanvas.width, scoreboardCanvas.height);
  const gradient = ctx.createLinearGradient(0, 0, 0, scoreboardCanvas.height);
  gradient.addColorStop(0, '#15202b');
  gradient.addColorStop(1, '#0b1118');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, scoreboardCanvas.width, scoreboardCanvas.height);
  ctx.strokeStyle = '#46c2a5';
  ctx.lineWidth = 10;
  ctx.strokeRect(16, 16, scoreboardCanvas.width - 32, scoreboardCanvas.height - 32);
  ctx.fillStyle = '#f7f3e9';
  ctx.font = '700 54px Inter, Arial, sans-serif';
  ctx.fillText(state.playMode === 'practice' ? 'PRACTICE BOARD' : 'CAREER SCORE', 48, 82);
  ctx.font = '700 92px Inter, Arial, sans-serif';
  const main = state.playMode === 'practice' ? `${livePinDisplay()} PINS` : `${state.regulation.score.total}`;
  ctx.fillText(main, 48, 198);
  ctx.font = '600 34px Inter, Arial, sans-serif';
  ctx.fillStyle = '#ffd166';
  if (state.playMode === 'practice') {
    const rack = state.practice.rollInRack === 1 ? `Rack ${state.practice.firstRollPins}/` : 'Rack fresh';
    ctx.fillText(`Shots ${state.practice.shots}   Best ${state.practice.best}   ${rack}`, 48, 272);
  } else {
    ctx.fillText(`Frame ${Math.min(10, state.regulation.frameIndex + 1)}   Last ${state.lastShotPins}   Best ${state.career.bestScore}`, 48, 272);
  }
  ctx.fillStyle = '#d5d9df';
  ctx.font = '500 26px Inter, Arial, sans-serif';
  ctx.fillText(selectedBall().name, 48, 328);
  scoreboardTexture.needsUpdate = true;
}

function showMenu() {
  state.mode = 'menu';
  menu.innerHTML = `
    <section class="modal panel">
      <div class="menu-grid">
        <div>
          <h1>Strike Lab Bowling</h1>
          <p class="lead">Line up, time the release, shape delayed hook, and build a bowler over repeat games. Keyboard: arrows or A/D, Q/E spin, hold Space. Mouse: move to aim, hold, then flick up or up-left/right. Touch: drag to line up, swipe up with curve for revs.</p>
          <div class="mode-grid">
            <article class="mode-card">
              <h3>Career Game</h3>
              <p>Ten frames, standard strike and spare scoring, coin rewards, best score tracking.</p>
            </article>
            <article class="mode-card">
              <h3>Practice</h3>
              <p>Unlimited racks with quick payouts and a strike streak counter.</p>
            </article>
          </div>
        </div>
        ${renderShop(true)}
      </div>
      <div class="button-row" style="margin-top: 14px">
        <button type="button" data-action="career">Start Career</button>
        <button type="button" data-action="practice" class="secondary">Practice</button>
        <button type="button" data-action="close" class="secondary">Close</button>
      </div>
    </section>
  `;
  wireMenuButtons();
  hudDirty = true;
}

function showShop() {
  shopOpen = true;
  menu.innerHTML = `
    <section class="modal panel">
      ${renderShop(false)}
      <div class="button-row" style="margin-top: 14px">
        <button type="button" data-action="close">Close</button>
      </div>
    </section>
  `;
  wireMenuButtons();
}

function showResult() {
  const score = state.regulation.score.total;
  const coins = Math.max(30, Math.round(score * 0.8));
  menu.innerHTML = `
    <section class="modal panel result">
      <h1>Game Complete</h1>
      <p class="lead">Score ${score}. Best ${state.career.bestScore}. Earned match bonus ${coins} coins.</p>
      <div class="button-row">
        <button type="button" data-action="career">New Career Game</button>
        <button type="button" data-action="practice" class="secondary">Practice</button>
        <button type="button" data-action="shop" class="secondary">Shop</button>
      </div>
    </section>
  `;
  awardCareer(0, coins, false);
  wireMenuButtons();
}

function renderShop(compact) {
  return `
    <section class="shop">
      <h2>Ball Locker · ${state.career.coins} coins</h2>
      <div class="ball-grid">
        ${BALLS.map((ball) => {
          const owned = state.career.ownedBalls.includes(ball.id);
          const equipped = state.career.equippedBall === ball.id;
          return `
            <article class="ball-card ${equipped ? 'equipped' : ''}">
              <h3>${ball.name}</h3>
              <p>Speed ${Math.round(ball.speed * 100)} · Hook ${Math.round(ball.hook * 100)} · Control ${Math.round(ball.control * 100)}</p>
              <button type="button" data-ball="${ball.id}" class="${owned ? 'secondary' : ''}">
                ${equipped ? 'Equipped' : owned ? 'Equip' : `${ball.price} coins`}
              </button>
            </article>
          `;
        }).join('')}
      </div>
      ${compact ? '<p class="lead">Balls change speed, hook potential, and control. Your career is saved in this browser.</p>' : ''}
    </section>
  `;
}

function wireMenuButtons() {
  menu.querySelectorAll('button[data-action]').forEach((button) => {
    button.addEventListener('click', () => handleAction(button.dataset.action));
  });
  menu.querySelectorAll('button[data-ball]').forEach((button) => {
    button.addEventListener('click', () => buyOrEquipBall(button.dataset.ball));
  });
}

function handleAction(action) {
  if (action === 'drawer') {
    state.ui.drawerOpen = !state.ui.drawerOpen;
    hudDirty = true;
    return;
  }
  if (action === 'drawerClose') {
    state.ui.drawerOpen = false;
    hudDirty = true;
    return;
  }
  if (action === 'shotPanel') {
    state.ui.shotPanelOpen = !state.ui.shotPanelOpen;
    hudDirty = true;
    return;
  }
  if (action === 'kidMode') {
    state.career.kidMode = !state.career.kidMode;
    saveCareer();
    toast(state.career.kidMode ? 'Kid Mode on' : 'Kid Mode off');
    hudDirty = true;
    return;
  }
  if (action === 'career') {
    state.playMode = 'career';
    state.ui.drawerOpen = false;
    state.regulation = createGame();
    state.lastShotPins = 0;
    state.practice.rollInRack = 0;
    state.practice.firstRollPins = 0;
    resetPins(true);
    resetForNextRoll(false);
    menu.innerHTML = '';
    shopOpen = false;
  }
  if (action === 'practice') {
    state.playMode = 'practice';
    state.ui.drawerOpen = false;
    state.lastShotPins = 0;
    state.practice.rollInRack = 0;
    state.practice.firstRollPins = 0;
    resetPins(true);
    resetForNextRoll(false);
    menu.innerHTML = '';
    shopOpen = false;
  }
  if (action === 'shop') {
    state.ui.drawerOpen = false;
    showShop();
  }
  if (action === 'reset') {
    state.ui.drawerOpen = false;
    resetCurrentGame();
  }
  if (action === 'close') {
    menu.innerHTML = '';
    if (state.mode === 'menu' || state.mode === 'result') resetForNextRoll(false);
    shopOpen = false;
  }
  hudDirty = true;
}

function buyOrEquipBall(id) {
  const ball = BALLS.find((item) => item.id === id);
  if (!ball) return;
  if (!state.career.ownedBalls.includes(id)) {
    if (state.career.coins < ball.price) {
      toast('Need more coins');
      return;
    }
    state.career.coins -= ball.price;
    state.career.ownedBalls.push(id);
  }
  state.career.equippedBall = id;
  saveCareer();
  updateBallMaterial();
  if (shopOpen || state.mode === 'menu') showShop();
  toast(`${ball.name} equipped`);
  hudDirty = true;
}

function updateBallMaterial() {
  const ball = selectedBall();
  ballMesh.material.color.setHex(ball.color);
  const stripe = ballMesh.children[0];
  stripe.material.color.setHex(ball.accent);
  if (returnBallMesh) returnBallMesh.material.color.setHex(ball.color);
}

function resetCurrentGame() {
  if (state.playMode === 'career') state.regulation = createGame();
  state.practice.rollInRack = 0;
  state.practice.firstRollPins = 0;
  resetPins(true);
  resetForNextRoll(false);
  menu.innerHTML = '';
  hudDirty = true;
}

function createGame() {
  return {
    frames: Array.from({ length: 10 }, () => ({ rolls: [] })),
    frameIndex: 0,
    rolls: [],
    score: { total: 0, frameScores: Array(10).fill(null) },
    done: false,
    pendingFreshRack: true,
  };
}

function loadCareer() {
  const fallback = {
    coins: 180,
    xp: 0,
    level: 1,
    games: 0,
    bestScore: 0,
    ownedBalls: ['house'],
    equippedBall: 'house',
    kidMode: false,
  };
  try {
    const parsed = JSON.parse(localStorage.getItem(SAVE_KEY));
    return { ...fallback, ...parsed, ownedBalls: parsed?.ownedBalls?.length ? parsed.ownedBalls : ['house'] };
  } catch {
    return fallback;
  }
}

function awardCareer(pinfall, coins, gameFinished) {
  state.career.coins += coins;
  state.career.xp += pinfall * 8 + (gameFinished ? 120 : 0);
  const nextLevel = Math.floor(state.career.xp / 260) + 1;
  if (nextLevel > state.career.level) {
    state.career.level = nextLevel;
    state.career.coins += 120;
    toast(`Level ${nextLevel}`);
  }
  saveCareer();
}

function saveCareer() {
  localStorage.setItem(SAVE_KEY, JSON.stringify(state.career));
}

function selectedBall() {
  return BALLS.find((ball) => ball.id === state.career.equippedBall) || BALLS[0];
}

function toast(message) {
  state.message = message;
  state.messageTimer = 1.65;
  hudDirty = true;
}

function ensureAudio() {
  if (audio) {
    if (audio.context.state === 'suspended') audio.context.resume();
    return audio;
  }
  const AudioContext = window.AudioContext || window.webkitAudioContext;
  if (!AudioContext) return null;
  const context = new AudioContext();
  const master = context.createGain();
  master.gain.value = 0.34;
  master.connect(context.destination);
  audio = { context, master, last: new Map() };
  return audio;
}

function playSound(name, volume = 1) {
  const rig = ensureAudio();
  if (!rig) return;
  const now = rig.context.currentTime;
  const last = rig.last.get(name) ?? -Infinity;
  if (name === 'roll' && now - last < 0.16) return;
  rig.last.set(name, now);
  if (name === 'release') {
    tone(96, 0.06, 0.09, 'sine', volume);
    noise(0.08, 0.08, 900, volume);
  } else if (name === 'roll') {
    noise(0.16, 0.045, 220, volume);
  } else if (name === 'pins') {
    noise(0.32, 0.24, 2600, volume);
    tone(420, 0.04, 0.08, 'triangle', volume * 0.45);
    tone(740, 0.035, 0.1, 'triangle', volume * 0.32);
  } else if (name === 'machine') {
    tone(72, 0.45, 0.11, 'sawtooth', volume * 0.42);
    noise(0.38, 0.05, 500, volume * 0.5);
  } else if (name === 'return') {
    tone(118, 0.7, 0.08, 'square', volume * 0.25);
    noise(0.68, 0.035, 360, volume * 0.5);
  } else if (name === 'strike') {
    [392, 494, 587, 784].forEach((freq, index) => {
      tone(freq, 0.16, 0.06, 'triangle', volume * 0.45, index * 0.055);
    });
  } else if (name === 'bumper') {
    tone(220, 0.08, 0.07, 'square', volume * 0.55);
    tone(330, 0.08, 0.04, 'triangle', volume * 0.35, 0.04);
  }
}

function tone(freq, duration, gain, type, volume, delay = 0) {
  if (!audio) return;
  const { context, master } = audio;
  const osc = context.createOscillator();
  const amp = context.createGain();
  const start = context.currentTime + delay;
  osc.type = type;
  osc.frequency.setValueAtTime(freq, start);
  amp.gain.setValueAtTime(0.0001, start);
  amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain * volume), start + 0.015);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  osc.connect(amp).connect(master);
  osc.start(start);
  osc.stop(start + duration + 0.03);
}

function noise(duration, gain, filterFreq, volume, delay = 0) {
  if (!audio) return;
  const { context, master } = audio;
  const buffer = context.createBuffer(1, Math.max(1, Math.floor(context.sampleRate * duration)), context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / data.length);
  }
  const source = context.createBufferSource();
  const filter = context.createBiquadFilter();
  const amp = context.createGain();
  const start = context.currentTime + delay;
  filter.type = 'bandpass';
  filter.frequency.setValueAtTime(filterFreq, start);
  filter.Q.value = 0.7;
  amp.gain.setValueAtTime(gain * volume, start);
  amp.gain.exponentialRampToValueAtTime(0.0001, start + duration);
  source.buffer = buffer;
  source.connect(filter).connect(amp).connect(master);
  source.start(start);
  source.stop(start + duration + 0.03);
}

function renderGameToText() {
  const ballPos = ballBody?.translation?.() ?? { x: 0, y: 0, z: 0 };
  const ballVel = ballBody?.linvel?.() ?? { x: 0, y: 0, z: 0 };
  const payload = {
    note: 'Coordinates: x is lane left/right, y is up, z decreases toward pins.',
    mode: state.mode,
    playMode: state.playMode,
    frame: state.regulation.frameIndex + 1,
    score: state.regulation.score.total,
    lastShotPins: state.lastShotPins,
    settleTime: round(state.settleTime),
    power: round(state.power),
    aimX: round(state.aimX),
    hook: round(state.hook),
    spinAxis: round(state.spinAxis),
    revRate: round(state.revRate),
    releaseFeedback: state.releaseFeedback,
    guttered: state.guttered,
    practice: {
      shots: state.practice.shots,
      bestRack: state.practice.best,
      rollInRack: state.practice.rollInRack,
      firstRollPins: state.practice.firstRollPins,
    },
    machine: {
      action: state.pendingMachineAction,
      time: round(state.machineTime),
    },
    ballReturn: {
      active: Boolean(returnBallMesh?.visible),
      time: round(state.returnTime),
      duration: round(state.returnDuration),
    },
    controls: {
      keyboard: 'A/D or arrows aim; Q/E spin axis; hold and release Space to bowl.',
      mouse: 'Move over lane to aim; hold left button for timing; release with an up, up-left, or up-right flick for spin and revs.',
      controller: 'Left stick aims; right stick sets hook; A or trigger charges and releases.',
    },
    ball: {
      name: selectedBall().name,
      position: { x: round(ballPos.x), y: round(ballPos.y), z: round(ballPos.z) },
      velocity: { x: round(ballVel.x), y: round(ballVel.y), z: round(ballVel.z) },
    },
    pins: pins.map((pin, index) => {
      const t = pin.body.translation();
      return { id: index + 1, standing: pin.active && !isPinFallen(pin), x: round(t.x), z: round(t.z) };
    }),
    career: {
      coins: state.career.coins,
      level: state.career.level,
      bestScore: state.career.bestScore,
      equippedBall: state.career.equippedBall,
      kidMode: state.career.kidMode,
    },
  };
  return JSON.stringify(payload);
}

function resize() {
  const width = window.innerWidth || 1280;
  const height = window.innerHeight || 720;
  renderer.setSize(width, height, false);
  camera.aspect = width / height;
  camera.updateProjectionMatrix();
}

function toggleFullscreen() {
  if (document.fullscreenElement) {
    document.exitFullscreen();
  } else {
    document.documentElement.requestFullscreen?.();
  }
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(edge0, edge1, value) {
  const x = clamp((value - edge0) / (edge1 - edge0), 0, 1);
  return x * x * (3 - 2 * x);
}

function round(value) {
  return Math.round(value * 100) / 100;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => {
    const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;' };
    return map[char];
  });
}
