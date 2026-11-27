// The 3D view: the cargo space (a van with its cab and wheels, a container or a euro pallet), the boxes with their
// label on the top and the sides, the chosen box outlined, and the centre of gravity as a marker on the floor.
// OrbitControls turns and zooms with the mouse and touch; orbit()/zoom() do it for the keyboard. Picking is a raycast:
// a box, or a point of the floor. Without WebGL the constructor throws and the interaction shows a message; the 2D
// views do everything. The scene only draws when something changed (no animation loop).
// Light: a sky light for the shape of things, and a sun that casts soft shadows on the floor, the boxes and the ground.
// No tone mapping: a box keeps the colour of its stop, the same as in the 2D views.
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, EdgesGeometry, ExtrudeGeometry,
  Float32BufferAttribute, Group, HemisphereLight, LatheGeometry, LineBasicMaterial, LineSegments, Material, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PCFSoftShadowMap, PerspectiveCamera, Plane, PlaneGeometry, Raycaster, Scene, ShadowMaterial, Shape,
  ShapeGeometry, SphereGeometry, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, DoubleSide, Spherical,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Plan, Solid } from "./plan";
import { stopColor, stopInk } from "./colors";

export type Pick = { id: string } | { floor: { x: number; y: number } };

export type SceneData = {
  plan: Plan;
  solids: Solid[];
  selected: string | null;
  /** the centre of gravity, or null to hide the marker */
  cog: { x: number; y: number; z: number } | null;
  /** texts drawn in the scene */
  labels: { door: string; front: string; stop: (n: number) => string };
};

/** How far the ground lies under the floor of the cargo space (cm): a van stands on its wheels. */
const GROUND = { van: 58, container: 16, pallet: 14.5 } as const;
const WHEEL = 28; // the radius of a wheel
// the sun stands behind the far side: the shadows fall towards the viewer, where the ground is in sight
const SUN = new Vector3(0.25, 0.82, -0.5).normalize();
// where the camera starts: 34° round from the near side towards the door, 27° up
const VIEW = new Vector3(0.498, 0.454, 0.739);

/** The space's coordinates (x to the door, y to the right, z up, cm) in the scene's (x right, y up, z towards the viewer). */
const toScene = (plan: Plan, x: number, y: number, z: number) => new Vector3(x - plan.space.length / 2, z, plan.space.width / 2 - y);

export class LoadScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(38, 2, 1, 20000);
  private controls: OrbitControls;
  private sun = new DirectionalLight(0xffffff, 1.9);
  private fixed = new Group(); // the cargo space
  private load = new Group(); // the boxes and the marker
  private observer: ResizeObserver;
  private raycaster = new Raycaster();
  private down: { x: number; y: number; id: number } | null = null;
  private frame = 0;
  private disposed = false;
  private data: SceneData | null = null;
  private spaceKey = "";
  private textures = new Map<string, CanvasTexture>();
  private removers: (() => void)[] = [];

  constructor(private host: HTMLElement, private onPick: (pick: Pick) => void) {
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true }); // throws without WebGL
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFSoftShadowMap;
    const canvas = this.renderer.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = "none";
    canvas.setAttribute("aria-hidden", "true");
    host.appendChild(canvas);

    this.scene.add(new HemisphereLight(0xffffff, 0xaab4c3, 1.5));
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.8;
    this.scene.add(this.sun, this.sun.target);
    const fill = new DirectionalLight(0xffffff, 0.85); // from the viewer's side, on the faces the sun does not reach
    fill.position.set(200, 250, 600);
    this.scene.add(fill);
    this.scene.add(this.fixed, this.load);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = false;
    this.controls.enablePan = false;
    this.controls.maxPolarAngle = Math.PI * 0.49;
    this.controls.addEventListener("change", () => this.requestRender());

    const on = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void) => {
      canvas.addEventListener(type, fn as EventListener);
      this.removers.push(() => canvas.removeEventListener(type, fn as EventListener));
    };
    on("pointerdown", (e) => (this.down = { x: e.clientX, y: e.clientY, id: e.pointerId }));
    on("pointerup", (e) => {
      const d = this.down;
      this.down = null;
      if (!d || d.id !== e.pointerId || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6) return; // a drag turns the view
      const pick = this.pickAt(e.clientX, e.clientY);
      if (pick) this.onPick(pick);
    });

    this.observer = new ResizeObserver(() => {
      if (!this.host.isConnected) return this.dispose(); // the page took the PCI away without unmounting it
      this.resize();
    });
    this.observer.observe(host);
  }

  get canvas() {
    return this.renderer.domElement;
  }

  update(data: SceneData) {
    const key = JSON.stringify(data.plan.space) + data.labels.door;
    this.data = data;
    if (key !== this.spaceKey) {
      this.spaceKey = key;
      this.buildSpace();
      this.resetCamera();
    }
    this.buildLoad();
    this.requestRender();
  }

  /** The keyboard: turn around the load (radians), or up and down. */
  orbit(azimuth: number, polar: number) {
    const offset = this.camera.position.clone().sub(this.controls.target);
    const s = new Spherical().setFromVector3(offset);
    s.theta += azimuth;
    s.phi = Math.min(this.controls.maxPolarAngle, Math.max(0.05, s.phi + polar));
    this.camera.position.copy(this.controls.target).add(new Vector3().setFromSpherical(s));
    this.controls.update();
  }

  zoom(factor: number) {
    const offset = this.camera.position.clone().sub(this.controls.target).multiplyScalar(factor);
    const length = Math.min(this.controls.maxDistance, Math.max(this.controls.minDistance, offset.length()));
    this.camera.position.copy(this.controls.target).add(offset.setLength(length));
    this.controls.update();
  }

  resetCamera() {
    if (!this.data) return;
    const { length, width, height } = this.data.plan.space;
    const cab = this.data.plan.space.kind === "van" ? this.cabLength() : 0;
    const size = Math.max(length + cab, width * 1.4, height * 2.2);
    this.controls.target.set(-cab * 0.45, height * 0.3, 0);
    this.camera.position.copy(this.controls.target).addScaledVector(VIEW, size * 1.55);
    this.controls.minDistance = size * 0.4;
    this.controls.maxDistance = size * 4;
    this.camera.lookAt(this.controls.target);
    this.controls.update();
  }

  private material(color: number | string, extra: Partial<{ opacity: number; transparent: boolean; roughness: number; metalness: number }> = {}) {
    return new MeshStandardMaterial({ color, roughness: 0.85, metalness: 0, ...extra });
  }

  /** The cab of the van: long enough to stand over the front axle. */
  private cabLength() {
    const { length, axles } = this.data!.plan.space;
    return Math.max(Math.min(150, Math.max(125, length * 0.45)), axles ? -axles.front + WHEEL + 18 : 0);
  }

  private buildSpace() {
    this.clear(this.fixed);
    const plan = this.data!.plan;
    const { kind, length: L, width: W, height: H } = plan.space;
    const at = (x: number, y: number, z: number) => toScene(plan, x, y, z);
    const ground = -GROUND[kind];
    /** A part of the cargo space; `shadow` 0 none, 1 it catches shadows, 2 it casts them as well. */
    const part = (geometry: BufferGeometry, material: Material, pos: Vector3, shadow: 0 | 1 | 2 = 2, to: Object3D = this.fixed) => {
      const m = new Mesh(geometry, material);
      m.position.copy(pos);
      m.receiveShadow = shadow > 0;
      m.castShadow = shadow > 1;
      to.add(m);
      return m;
    };
    const box = (dx: number, dz: number, dy: number, material: Material, pos: Vector3, shadow: 0 | 1 | 2 = 2) => part(new BoxGeometry(dx, dz, dy), material, pos, shadow);

    // the ground only shows the shadow of what stands on it
    const reach = Math.hypot(L + (kind === "van" ? 2 * this.cabLength() : 0), W, H) * 0.62 + 80;
    const shadowFloor = part(new PlaneGeometry(reach * 8, reach * 8), new ShadowMaterial({ opacity: 0.2 }), new Vector3(0, ground, 0), 1);
    shadowFloor.rotation.x = -Math.PI / 2;
    this.sun.target.position.set(0, 0, 0);
    this.sun.position.copy(SUN).multiplyScalar(reach * 2.5);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -reach;
    sc.right = sc.top = reach;
    sc.near = reach * 0.5;
    sc.far = reach * 4.5;
    sc.updateProjectionMatrix();

    if (kind === "pallet") {
      // a euro pallet: three runners of blocks, a deck of slats; the load sits on the deck (z = 0)
      const wood = this.material(0xd2ab72);
      const dark = this.material(0xb98f58);
      for (let i = 0; i < 5; i++) box(L, 2.2, i === 2 ? 14.5 : 10, wood, at(L / 2, ((W - 10) * i) / 4 + 5, -1.1));
      for (const yy of [5, W / 2, W - 5]) for (const xx of [7.5, L / 2, L - 7.5]) box(14.5, 7.8, 10, dark, at(xx, yy, -2.2 - 3.9 - 2.2));
      for (const yy of [5, W / 2, W - 5]) box(L, 2.2, 10, wood, at(L / 2, yy, -2.2 - 7.8 - 3.3));
      for (const xx of [5, L / 2, L - 5]) box(10, 2.2, W, dark, at(xx, W / 2, -3.3));
      // how high the load may come
      const outline = new LineSegments(new EdgesGeometry(new BoxGeometry(L, H, W)), new LineBasicMaterial({ color: 0x64748b, transparent: true, opacity: 0.5 }));
      outline.position.copy(at(L / 2, W / 2, H / 2));
      this.fixed.add(outline);
    } else {
      const van = kind === "van";
      const paint = this.material(van ? 0xf4f6f9 : 0xb45309, { roughness: van ? 0.55 : 0.8 });
      const post = van ? 3.5 : 5;
      // the floor in its tray, and a frame of posts and rails around the open space
      box(L, 1, W, this.material(van ? 0x9aa4b1 : 0x9b7a55), at(L / 2, W / 2, -0.5), 1);
      box(L + 2 * post, GROUND.container - 2, W + 2 * post, paint, at(L / 2, W / 2, -1 - (GROUND.container - 2) / 2));
      for (const x of [-post / 2, L + post / 2]) for (const y of [-post / 2, W + post / 2]) box(post, H + post, post, paint, at(x, y, (H + post) / 2 - 1));
      for (const y of [-post / 2, W + post / 2]) box(L, post, post, paint, at(L / 2, y, H + post / 2 - 1));
      for (const x of [-post / 2, L + post / 2]) box(post, post, W, paint, at(x, W / 2, H + post / 2 - 1));
      // the front wall and the far side wall are see-through, the near side and the door end are open
      const wall = (w: number, h: number, pos: Vector3, rotY: number) => {
        const m = part(new PlaneGeometry(w, h), new MeshStandardMaterial({ color: van ? 0xdbe3ee : 0xb45309, transparent: true, opacity: van ? 0.4 : 0.32, side: DoubleSide, depthWrite: false }), pos, 0);
        m.rotation.y = rotY;
      };
      wall(W, H, at(0, W / 2, H / 2), Math.PI / 2);
      wall(L, H, at(L / 2, W, H / 2), 0);
      if (!van) {
        // a container: the ribs of its walls, and the corner castings it is lifted by
        const rib = this.material(0x9a3412, { opacity: 0.5, transparent: true });
        for (let x = 30; x < L - 10; x += 30) box(2, H, 1.5, rib, at(x, W + 1, H / 2), 0);
        const casting = this.material(0x7c2d12);
        for (const x of [-post / 2, L + post / 2]) for (const y of [-post / 2, W + post / 2]) for (const z of [-GROUND.container + 4, H + post / 2 - 1])
          box(post + 3, 8, post + 3, casting, at(x, y, z));
      }
    }

    if (kind === "van") this.buildVan(part);

    // the door end as a word on the ground
    if (kind !== "pallet") {
      const text = this.data!.labels.door;
      const tex = this.texture(`word:${text}`, 256, 64, (g) => {
        g.fillStyle = "#0f172a";
        g.font = "bold 40px system-ui, sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(text, 128, 34);
      });
      const w = Math.min(W, 130);
      const m = part(new PlaneGeometry(w, w / 4), new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }), at(L + 34, W / 2, ground + 0.8), 0);
      m.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    }
  }

  /** The van around the cargo space: the cab with its windows and lights, the chassis and the wheels. */
  private buildVan(part: (geometry: BufferGeometry, material: Material, pos: Vector3, shadow?: 0 | 1 | 2, to?: Object3D) => Mesh) {
    const plan = this.data!.plan;
    const { length: L, width: W, height: H, axles } = plan.space;
    const C = this.cabLength();
    const wide = W * 0.94; // the cab is a little narrower than the box
    const sill = -40, wheelY = -GROUND.van + WHEEL;
    const roof = Math.min(140, Math.max(80, H * 0.85));
    const bonnet = Math.min(48, roof - 42);
    const front = axles ? axles.front : -C * 0.6;
    const rear = axles ? axles.rear : L * 0.75;
    // local to the cab: x as in the space (negative: ahead of the front wall), y up, z across, the middle at 0
    const van = new Group();
    van.position.set(-L / 2, 0, 0);
    this.fixed.add(van);
    const paint = this.material(0xf4f6f9, { roughness: 0.5 });
    const dark = this.material(0x1f2937, { roughness: 0.7 });
    const glass = new MeshStandardMaterial({ color: 0x2c4a6b, roughness: 0.15, metalness: 0.1, side: DoubleSide });
    const local = (geometry: BufferGeometry, material: Material, x: number, y: number, z: number, shadow: 0 | 1 | 2 = 2) => part(geometry, material, new Vector3(x, y, z), shadow, van);

    // the cab, from its side: a wheel arch, the nose, the bonnet, the windscreen and the roof
    const arch = WHEEL + 5;
    const hasArch = front + arch + 6 < 0 && front - arch - 6 > -C;
    const side = new Shape();
    side.moveTo(-3, sill);
    if (hasArch) {
      const dip = Math.asin((wheelY - sill) / arch);
      side.absarc(front, wheelY, arch, -dip, Math.PI + dip, false);
    }
    side.lineTo(-C, sill);
    side.lineTo(-C, bonnet - 16);
    side.quadraticCurveTo(-C, bonnet - 1, -C + 12, bonnet);
    side.lineTo(-C + 40, bonnet + 5);
    side.lineTo(-C + 74, roof - 5);
    side.quadraticCurveTo(-C + 77, roof, -C + 86, roof);
    side.lineTo(-3, roof);
    side.closePath();
    const bevel = 2.5;
    const body = new ExtrudeGeometry(side, { depth: wide - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 3, curveSegments: 20 });
    body.translate(0, 0, -(wide - 2 * bevel) / 2);
    local(body, paint, 0, 0, 0);

    // the windscreen lies on the slope between the bonnet and the roof
    const p0 = new Vector2(-C + 40, bonnet + 5), p1 = new Vector2(-C + 74, roof - 5);
    const along = p1.clone().sub(p0);
    const out = new Vector2(-along.y, along.x).normalize().multiplyScalar(0.5);
    const a = p0.clone().addScaledVector(along, 0.1).add(out), b = p0.clone().addScaledVector(along, 0.93).add(out);
    const half = wide / 2 - 9;
    const screen = new BufferGeometry();
    screen.setAttribute("position", new Float32BufferAttribute([a.x, a.y, half, a.x, a.y, -half, b.x, b.y, -half + 3, a.x, a.y, half, b.x, b.y, -half + 3, b.x, b.y, half - 3], 3));
    screen.computeVertexNormals();
    local(screen, glass, 0, 0, 0, 0);
    // a side window on each side, its front edge along the windscreen
    const slope = along.x / along.y;
    const low = bonnet + 13, high = roof - 9;
    const pane = new Shape();
    pane.moveTo(p0.x + (low - p0.y) * slope + 11, low);
    pane.lineTo(p0.x + (high - p0.y) * slope + 11, high);
    pane.lineTo(-13, high);
    pane.lineTo(-13, low);
    pane.closePath();
    for (const z of [wide / 2 + 0.3, -wide / 2 - 0.3]) local(new ShapeGeometry(pane), glass, 0, 0, z, 0);
    // the bumper, the grille, the headlights and the mirrors
    local(new BoxGeometry(9, 12, wide + 3), dark, -C + 2, sill + 7, 0);
    local(new BoxGeometry(2, 9, wide * 0.42), dark, -C - 0.2, bonnet - 26, 0, 0);
    const lamp = new MeshStandardMaterial({ color: 0xfff7d6, emissive: 0xfde68a, emissiveIntensity: 0.35, roughness: 0.3 });
    for (const z of [wide / 2 - 17, -wide / 2 + 17]) local(new BoxGeometry(2.4, 9, 20), lamp, -C - 0.2, bonnet - 26, z, 0);
    for (const z of [wide / 2 + 7, -wide / 2 - 7]) local(new BoxGeometry(4, 17, 9), dark, -C + 52, bonnet + 24, z);

    // the chassis under the box, the bar at the back with the rear lights
    local(new BoxGeometry(L + 4, 14, W * 0.5), dark, L / 2 - 2, -GROUND.container - 7, 0);
    local(new BoxGeometry(6, 8, W * 0.92), dark, L + 1, -GROUND.container - 8, 0);
    const red = new MeshStandardMaterial({ color: 0xdc2626, emissive: 0x7f1d1d, emissiveIntensity: 0.4, roughness: 0.4 });
    for (const z of [W * 0.46 - 8, -W * 0.46 + 8]) local(new BoxGeometry(2, 6, 12), red, L + 4.2, -GROUND.container - 8, z, 0);

    // the wheels: a tyre with round shoulders, a rim and a hub
    const tyre = new LatheGeometry([[16, -11], [WHEEL - 3.5, -11], [WHEEL - 0.8, -9.5], [WHEEL, -6], [WHEEL, 6], [WHEEL - 0.8, 9.5], [WHEEL - 3.5, 11], [16, 11]].map(([r, y]) => new Vector2(r, y)), 40);
    const rubber = this.material(0x1b2330, { roughness: 0.9 });
    const steel = this.material(0xcbd5e1, { roughness: 0.35, metalness: 0.25 });
    const wheel = (x: number, z: number) => {
      const g = new Group();
      g.position.set(x, wheelY, z);
      g.rotation.x = Math.PI / 2;
      van.add(g);
      part(tyre, rubber, new Vector3(), 2, g);
      part(new CylinderGeometry(17, 17, 19, 28), steel, new Vector3(), 1, g);
      part(new CylinderGeometry(5.5, 5.5, 21, 16), this.material(0x64748b, { roughness: 0.4, metalness: 0.3 }), new Vector3(), 0, g);
      for (let i = 0; i < 5; i++) part(new CylinderGeometry(2.6, 2.6, 19.6, 12), dark, new Vector3(Math.cos((i * 2 * Math.PI) / 5) * 11, 0, Math.sin((i * 2 * Math.PI) / 5) * 11), 0, g);
    };
    for (const z of [wide / 2 - 9.5, -wide / 2 + 9.5]) wheel(front, z);
    for (const z of [W / 2 - 13, -W / 2 + 13]) wheel(rear, z);
    // the dark of the wheel housing behind the front wheels
    if (hasArch) local(new CylinderGeometry(arch - 0.6, arch - 0.6, wide - 3, 28).rotateX(Math.PI / 2), dark, front, wheelY, 0, 0);
  }

  private texture(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
    let t = this.textures.get(key);
    if (t) return t;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const g = canvas.getContext("2d");
    if (g) draw(g);
    t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    this.textures.set(key, t);
    return t;
  }

  /** A face of a box with its id, stop and symbols, drawn at the face's proportions. */
  private faceTexture(s: Solid, w: number, h: number, selected: boolean) {
    const scale = 256 / Math.max(w, h);
    const cw = Math.max(32, Math.round(w * scale)), ch = Math.max(32, Math.round(h * scale));
    const stop = this.data!.labels.stop;
    const key = `face:${s.id}:${s.box.stop}:${s.box.fragile}:${s.box.upright}:${cw}x${ch}:${selected}`;
    return this.texture(key, cw, ch, (g) => {
      g.fillStyle = stopColor(s.box.stop);
      g.fillRect(0, 0, cw, ch);
      g.strokeStyle = selected ? "#0f172a" : "rgba(15,23,42,.35)";
      g.lineWidth = selected ? 10 : 3;
      g.strokeRect(0, 0, cw, ch);
      g.fillStyle = stopInk(s.box.stop);
      g.textAlign = "center";
      g.textBaseline = "middle";
      const size = Math.max(14, Math.min(cw, ch) * 0.34);
      g.font = `bold ${size}px system-ui, sans-serif`;
      const marks = `${s.box.upright ? "↑↑ " : ""}${s.box.fragile ? "⚠" : ""}`.trim();
      const line2 = [s.box.stop !== null ? stop(s.box.stop) : "", marks].filter(Boolean).join("  ");
      g.fillText(s.id, cw / 2, line2 ? ch / 2 - size * 0.35 : ch / 2);
      if (line2) {
        g.font = `${Math.max(11, size * 0.5)}px system-ui, sans-serif`;
        g.fillText(line2, cw / 2, ch / 2 + size * 0.5);
      }
    });
  }

  private buildLoad() {
    this.clear(this.load, false);
    const { plan, solids, selected, cog } = this.data!;
    for (const s of solids) {
      const isSelected = s.id === selected;
      const plain = this.material(stopColor(s.box.stop));
      if (isSelected) plain.emissive = new Color(0x334155);
      const top = new MeshStandardMaterial({ map: this.faceTexture(s, s.dx, s.dy, isSelected), roughness: 0.85 });
      const door = new MeshStandardMaterial({ map: this.faceTexture(s, s.dy, s.dz, isSelected), roughness: 0.85 });
      const left = new MeshStandardMaterial({ map: this.faceTexture(s, s.dx, s.dz, isSelected), roughness: 0.85 });
      // BoxGeometry's faces: +x (door), −x, +y (top), −y, +z (left side), −z
      const mesh = new Mesh(new BoxGeometry(s.dx - 0.4, s.dz - 0.4, s.dy - 0.4), [door, plain, top, plain, left, plain]);
      mesh.position.copy(toScene(plan, s.x + s.dx / 2, s.y + s.dy / 2, s.z + s.dz / 2));
      mesh.userData.id = s.id;
      mesh.castShadow = mesh.receiveShadow = true;
      this.load.add(mesh);
      const edges = new LineSegments(new EdgesGeometry(mesh.geometry), new LineBasicMaterial({ color: isSelected ? 0x0f172a : 0x475569 }));
      edges.position.copy(mesh.position);
      if (isSelected) edges.scale.setScalar(1.01);
      this.load.add(edges);
    }
    if (cog) {
      // the centre of gravity: a ball where it is, a line down and a ring on the floor
      const ink = 0xbe185d;
      const ball = new Mesh(new SphereGeometry(5, 20, 12), new MeshBasicMaterial({ color: ink, depthTest: false }));
      ball.position.copy(toScene(plan, cog.x, cog.y, cog.z));
      ball.renderOrder = 10;
      const line = new LineSegments(new BufferGeometry().setFromPoints([toScene(plan, cog.x, cog.y, cog.z), toScene(plan, cog.x, cog.y, 0.5)]), new LineBasicMaterial({ color: ink, depthTest: false }));
      line.renderOrder = 10;
      const ring = new Mesh(new CylinderGeometry(9, 9, 0.6, 24, 1, true), new MeshBasicMaterial({ color: ink, side: DoubleSide, depthTest: false }));
      ring.position.copy(toScene(plan, cog.x, cog.y, 0.5));
      ring.renderOrder = 10;
      this.load.add(ball, line, ring);
    }
  }

  private pickAt(clientX: number, clientY: number): Pick | null {
    if (!this.data) return null;
    const rect = this.canvas.getBoundingClientRect();
    const ndc = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    const hit = this.raycaster.intersectObjects(this.load.children.filter((o) => o.userData.id), false)[0];
    if (hit) return { id: hit.object.userData.id };
    const point = new Vector3();
    if (!this.raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), 0), point)) return null;
    const { length, width } = this.data.plan.space;
    const x = point.x + length / 2, y = width / 2 - point.z;
    if (x < 0 || y < 0 || x > length || y > width) return null;
    return { floor: { x, y } };
  }

  /** Where a point of the space is on the canvas, in client pixels (for tests). */
  screenOf(x: number, y: number, z: number) {
    if (!this.data) return null;
    const v = toScene(this.data.plan, x, y, z).project(this.camera);
    const rect = this.canvas.getBoundingClientRect();
    return { x: rect.left + ((v.x + 1) / 2) * rect.width, y: rect.top + ((1 - v.y) / 2) * rect.height };
  }

  private resize() {
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.requestRender();
  }

  requestRender() {
    if (this.disposed || this.frame) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = 0;
      this.draw();
    });
  }

  draw() {
    if (this.disposed) return;
    this.renderer.render(this.scene, this.camera);
  }

  private clear(group: Group, textures = true) {
    for (const child of [...group.children]) {
      child.traverse((o: Object3D) => {
        const m = o as Mesh;
        m.geometry?.dispose();
        const mats = (Array.isArray(m.material) ? m.material : m.material ? [m.material] : []) as Material[];
        for (const mat of mats) mat.dispose();
      });
      group.remove(child);
    }
    if (textures) {
      for (const t of this.textures.values()) t.dispose();
      this.textures.clear();
    }
    // the faces of boxes come and go: keep the cache small
    if (!textures && this.textures.size > 400) {
      for (const [k, t] of this.textures) if (k.startsWith("face:")) { t.dispose(); this.textures.delete(k); }
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    for (const remove of this.removers) remove();
    this.controls.dispose();
    this.clear(this.fixed);
    this.clear(this.load);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }
}
