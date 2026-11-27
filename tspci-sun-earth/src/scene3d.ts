// The 3D view: the Sun in the middle, the Earth on its orbit with its axis tilted 23.44° (always towards the same
// direction in space), lit by the Sun, so the day and night halves follow from the light. Not to scale.
// On the globe: the equator, the tropics and the polar circles, the border of day and night, the places (the chosen
// one marked), and where the sun is overhead, with a ray from the Sun.
// Turn the view by dragging (mouse, touch) or with the keyboard; drag the Earth along its orbit to change the date
// and click a place to choose it (raycasting). Without WebGL the constructor throws and the interaction shows the
// 2D drawing. Renders on demand: no loop.
// The labels keep one size on the screen however far away they are, and the date labels of the orbit are laid out
// before every frame: outside the orbit, clear of the Earth and inside the view.
import {
  AmbientLight, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, Line, LineBasicMaterial, LineDashedMaterial,
  LineLoop, Matrix4, Mesh, MeshBasicMaterial, MeshMatcapMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera, Plane, PointLight,
  Points, PointsMaterial, Quaternion, Raycaster, RingGeometry, Scene, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace,
  TorusGeometry, Vector2, Vector3, WebGLRenderer,
} from "three";
import { TILT, dayOfOrbitAngle, orbitAngle, sunVector } from "./solar";
import type { Place, Setting } from "./setup";

/** The orbit's radius and the sizes, in scene units: nowhere near to scale (the real orbit is 23 000 Earth radii). */
const ORBIT = 12, EARTH = 1, SUN = 2.3;
/** In the orbit view the Earth is drawn bigger still, or it would be a dot. */
const EARTH_IN_ORBIT = 2;
const RAD = Math.PI / 180;

export type SceneInput = {
  places: Place[];
  setting: Setting;
  /** the four orbit marks (equinoxes and solstices), in the candidate's language */
  marks: [string, string, string, string];
  /** the label of the chosen place */
  placeLabel: string;
  canDrag: boolean;
  canPick: boolean;
};
export type SceneEvents = {
  /** dragging the Earth along its orbit: the day under the pointer, and when the candidate lets go */
  onDay: (day: number, done: boolean) => void;
  onPlace: (id: string) => void;
};
export type Focus = "orbit" | "earth";

/** A point at (lat, lon) on a sphere of radius r, in the Earth's frame (x to 0° E, y north, z to 90° W). */
const onEarth = (lat: number, lon: number, r = EARTH) =>
  new Vector3(r * Math.cos(lat * RAD) * Math.cos(lon * RAD), r * Math.sin(lat * RAD), -r * Math.cos(lat * RAD) * Math.sin(lon * RAD));

/** Outlines of the land (lon, lat), drawn by hand for a recognisable globe, not a map. */
const LAND: [number, number][][] = [
  // North and Central America, with Hudson Bay
  [[-168, 66], [-162, 70], [-156, 71], [-141, 70], [-128, 70], [-118, 69], [-108, 68], [-96, 68], [-94, 72], [-85, 70], [-82, 67], [-87, 64], [-93, 61], [-94, 58], [-88, 56], [-82, 55], [-80, 51], [-79, 55], [-77, 58], [-78, 62], [-72, 62], [-65, 60], [-62, 57], [-56, 52], [-60, 50], [-66, 50], [-65, 48], [-61, 46], [-66, 44], [-70, 43], [-70, 41.5], [-74, 40], [-76, 37], [-76, 35], [-79, 33], [-81, 31], [-80, 27], [-80.5, 25], [-82, 26], [-83, 29], [-85, 30], [-89, 30], [-91, 29], [-94, 29.5], [-97, 28], [-97.5, 25], [-97, 21], [-95, 18.5], [-91, 18.5], [-90, 21], [-87, 21.5], [-88, 18], [-88.5, 16], [-84, 15.5], [-83.5, 11], [-82, 9], [-79.5, 9.5], [-77.5, 8.5], [-78, 7.5], [-80, 7.3], [-81.5, 8], [-83, 8.5], [-85.5, 10], [-87.5, 13], [-91, 14], [-94, 16], [-97, 15.8], [-101, 17.5], [-105, 19.5], [-105.5, 22.5], [-108, 25.5], [-112, 29], [-114.5, 31.5], [-114.5, 30], [-112, 26], [-110, 23], [-112, 24.5], [-115, 28], [-117, 32.5], [-120.5, 34.5], [-122, 37], [-124, 40], [-124, 46], [-123, 48.5], [-127, 51], [-131, 54.5], [-134, 58], [-140, 60], [-147, 61], [-152, 59], [-158, 56], [-164, 54.5], [-160, 58.5], [-165, 61], [-166, 64]],
  [[-80, 73], [-72, 71], [-62, 66.5], [-66, 62], [-74, 64.5], [-78, 69], [-86, 72]], // Baffin Island
  [[-117, 72], [-105, 73], [-100, 69.5], [-110, 68.5], [-116, 69.5]],
  [[-90, 77], [-75, 77], [-62, 82], [-75, 83], [-90, 81]],
  [[-73, 78], [-60, 76], [-54, 70], [-52, 65], [-48, 61], [-43, 60], [-40, 65], [-27, 68.5], [-22, 71], [-20, 76], [-18, 80], [-30, 83.5], [-50, 82.5], [-62, 81.5]], // Greenland
  [[-84.8, 21.9], [-80, 23], [-74.3, 20.2], [-77.5, 19.9]],
  [[-74.4, 18.5], [-72, 19.8], [-68.5, 18.5], [-71.5, 17.7]],
  // South America
  [[-79.5, 9.5], [-76, 9], [-75, 11], [-71.5, 12.5], [-68, 11], [-63, 10.7], [-60, 8.5], [-57, 6], [-52, 5], [-50, 1], [-48, -1], [-44, -2.5], [-39, -3.5], [-35, -6], [-35, -9], [-38, -13], [-39, -17.5], [-41, -22], [-45, -23.7], [-48.5, -26.5], [-50.5, -30.5], [-53.5, -34], [-57, -35], [-57, -38], [-62, -39], [-65, -41], [-63.5, -42.5], [-67, -46], [-66, -48], [-69, -51.5], [-68.5, -54], [-66, -55], [-71, -54], [-75, -51.5], [-74.5, -46], [-73, -41], [-73.5, -37], [-71.5, -30.5], [-70, -23], [-70.5, -18], [-76, -14], [-79.5, -8], [-81, -5], [-80, -2.5], [-80.5, -0.5], [-78.5, 2], [-77.5, 5], [-77.5, 8]],
  // Europe and Asia, with the Baltic, the Black Sea, the Red Sea and the Gulf
  [[-9.5, 37], [-9, 39], [-9.3, 43], [-2, 43.5], [-1.5, 46], [-4.5, 48], [-1.5, 49], [2, 51], [4, 52], [7, 53.5], [8.5, 55], [8.5, 57], [10.5, 57.5], [10.5, 55.5], [12, 54], [14, 54], [18.5, 54.5], [21, 55.5], [21.5, 57.5], [24, 57.5], [23.5, 59.3], [28.5, 59.8], [23, 60], [21.5, 61], [21.5, 63], [25, 65.5], [22, 65.7], [18, 62.5], [17, 60.5], [18.5, 59], [16.5, 56.5], [14.5, 56], [12.8, 55.5], [11.5, 58.5], [9, 58.3], [6, 58.5], [5, 61], [8, 63.5], [12, 65.5], [14.5, 68], [19, 70], [25, 71], [30, 70], [33, 69.3], [41, 67], [40, 65], [35, 64.3], [37, 63.8], [40, 64.5], [44, 66.3], [44, 68.3], [54, 68.5], [60, 69], [66, 69], [68, 72.5], [73, 72.5], [80, 73], [87, 75], [100, 77.5], [112, 75], [113, 73.7], [127, 72.5], [131, 71], [140, 72.5], [150, 71.5], [160, 69.8], [170, 69.8], [178, 69], [180, 68.5], [180, 65], [177, 62.3], [170, 60], [163.5, 57.5], [162.5, 54.5], [156.5, 51], [156, 57], [163, 61.5], [156, 60], [150, 59.3], [142.5, 59], [137, 54], [141, 53], [140.5, 48.5], [135.5, 43.5], [130, 42.3], [129.5, 37], [127, 34.5], [126, 37.5], [125, 39.5], [121.5, 39], [122, 40.5], [118, 39], [119, 37.3], [122.5, 37.3], [119.5, 35], [121.8, 31], [121.5, 28], [118.5, 24.5], [114, 22.3], [110.5, 21], [108.5, 21.5], [106, 19.5], [108.5, 16], [109.3, 12], [106.5, 10], [105, 8.7], [104.7, 10.3], [102.5, 12.3], [100.8, 13.3], [99.5, 11], [100, 9], [102.5, 6.5], [103.5, 1.5], [101.5, 2.7], [100.3, 6], [98.3, 8], [98.5, 12], [97.7, 16], [94.5, 16], [94, 19], [92, 21.5], [90.5, 22.5], [88, 21.8], [86.5, 20], [82.5, 16.5], [80.2, 13.5], [79.8, 10.3], [77.5, 8], [76.3, 10], [74.5, 14], [72.8, 19], [72.5, 21.5], [70.5, 20.8], [69, 22.3], [67, 24.8], [61.5, 25.2], [57.3, 25.7], [56.3, 27.2], [52.5, 27.5], [50, 30], [48, 30], [48.5, 28.5], [50.2, 26.5], [51.5, 25], [51.5, 24], [54, 24], [56.3, 26], [56.6, 24.5], [59.8, 22.5], [57.7, 19], [55, 17], [52, 16], [48.5, 14], [45, 12.8], [43.3, 12.7], [42.5, 16.5], [39, 21.5], [37, 25], [35, 28], [34.3, 27.8], [33.5, 28.2], [32.5, 29.9], [32.3, 31.2], [34.3, 31.3], [35.6, 34.5], [36, 36.6], [32.5, 36.2], [30.5, 36.3], [27.3, 36.7], [26.3, 39.3], [29, 41], [31.5, 41.2], [35, 42], [38.5, 40.9], [41.5, 41.5], [41, 43], [37.5, 45], [38.5, 47], [35, 46], [33.5, 44.5], [30.5, 46.3], [28.5, 43.5], [28, 41.5], [26, 40.6], [23.5, 40.2], [22.7, 38], [23.3, 36.5], [21.5, 37], [19.5, 40.3], [19.3, 42], [15, 44.3], [13.7, 45.6], [12.3, 45.3], [12.5, 44], [15.8, 42], [18.5, 40.2], [16.8, 39.5], [16.5, 38], [15.7, 38], [15.8, 40], [12.5, 41.5], [10.3, 43.3], [8.7, 44.4], [6, 43.1], [3.2, 43.2], [3.2, 41.8], [0.3, 40], [-0.3, 38.5], [-2, 36.8], [-5.3, 36.2], [-6.3, 36.8], [-7.5, 37.2]],
  [[-180, 68.5], [-175, 67.5], [-170, 66], [-173, 64.3], [-180, 65]], // the tip of Asia, east of 180°
  [[-5.5, 50], [-3, 50.6], [1.3, 51.2], [1.7, 52.7], [0.3, 53], [-0.2, 54.5], [-1.5, 55.5], [-2, 57.5], [-3.5, 58.6], [-5, 58.6], [-6, 56.7], [-5, 55], [-3.2, 54.8], [-3, 53.4], [-4.5, 53.2], [-4.2, 52.5], [-5.2, 51.8], [-3, 51.4]],
  [[-10, 51.6], [-6.3, 52.2], [-6, 53.5], [-5.5, 54.7], [-7.5, 55.3], [-10, 54.2], [-9.3, 53.2], [-10.3, 52.2]],
  [[-24, 65.5], [-22, 64], [-18.5, 63.5], [-14, 64.5], [-14.5, 66], [-18, 66.5], [-22.5, 66.4]],
  [[11, 79], [20, 80.5], [27, 80], [21, 77.2], [15, 76.8]],
  [[52, 71], [57, 73.5], [68, 76.8], [60, 75.5], [54, 72.5]],
  [[8.2, 39], [9.6, 41], [9.6, 39.2], [8.8, 38.9]],
  [[12.5, 38], [15.5, 38.2], [15.1, 36.7], [12.6, 37.6]],
  [[23.6, 35.5], [26.2, 35.3], [24.5, 34.9]],
  [[32.3, 35], [34.5, 35.6], [33, 34.6]],
  // Africa
  [[-6, 35.8], [-2, 35.2], [3, 36.8], [10, 37.3], [11, 34], [15, 32.3], [20, 32.7], [25, 31.7], [29, 31], [32.3, 31.2], [32.6, 29.9], [34, 27], [35.7, 24], [37.2, 21], [38.5, 18], [39.7, 15], [43, 12.5], [43.5, 11.3], [47, 11.2], [51.2, 11.8], [50.5, 9], [48, 5], [45, 2], [42, -1], [40, -3.5], [39, -6.5], [40.5, -10.5], [40.5, -15], [36.5, -18.5], [35, -20.5], [35.5, -24], [33, -26], [32, -29], [28, -33], [25, -34], [20, -34.8], [18.3, -34], [18, -32], [16.5, -28.5], [14.5, -22.5], [12, -17.5], [13.5, -12], [12, -6], [9, -1], [9.5, 1], [9.7, 4], [7, 4.5], [4.5, 6.3], [1, 6], [-3, 5], [-7.5, 4.5], [-11, 6.8], [-13.5, 9.5], [-16.7, 12.5], [-17.5, 14.7], [-16.3, 19], [-17, 21], [-15, 24], [-13, 27.7], [-10, 29.5], [-9.7, 32], [-7, 34]],
  [[49.3, -12], [50.3, -15.5], [47.5, -24.8], [45.2, -25.5], [43.5, -22], [44.3, -16.2]],
  // Australia and the islands of Asia and the Pacific
  [[113.5, -22], [114, -26], [115, -31.5], [115, -34.3], [118, -35], [123.5, -34], [129, -31.7], [131.5, -31.5], [135, -34.7], [137.7, -33], [138, -35.5], [140, -38], [144, -38.3], [146.5, -39], [150, -37.5], [151.3, -33.5], [153.5, -28.5], [153, -25], [149.5, -22], [146, -19], [145.3, -15], [143.5, -14], [142.5, -10.8], [141.5, -13], [141, -17.5], [139, -17.5], [136, -15.5], [136.7, -12], [132.5, -11.3], [130, -13], [129, -15], [126, -14], [124.5, -16.5], [122, -18], [119, -20]],
  [[144.7, -41], [148.3, -41], [148, -43.3], [146, -43.5]],
  [[130, 33], [131.5, 31.3], [132, 33.5], [135.5, 33.6], [137, 34.6], [139.8, 35], [140.9, 36.5], [141.9, 39.5], [141.4, 41.3], [140, 40.5], [139.5, 38.2], [137, 37], [136, 35.8], [132.5, 35.5], [130.9, 34]],
  [[140.2, 41.8], [143.2, 42], [145.5, 43.3], [142, 45.4], [141.5, 43.2]],
  [[142, 46.2], [143.5, 49.3], [143, 54], [142, 52], [142, 48]],
  [[120.2, 23], [121, 25.2], [121.9, 24.5], [120.8, 22]],
  [[120, 16], [122.2, 18.5], [122, 15.5], [124, 13], [121, 13.7]],
  [[122, 7], [125.5, 9.7], [126.5, 7], [125.3, 5.8]],
  [[95.3, 5.6], [98.5, 3.7], [103.5, -1], [106, -3.3], [105.7, -5.9], [102, -4], [98.8, 0.7]],
  [[105.3, -6.8], [108.5, -6.6], [112.8, -6.9], [114.5, -7.8], [114.3, -8.6], [108, -7.8]],
  [[109, 1.5], [111.5, 2.8], [115, 5], [117, 7], [119, 5], [117.8, 1], [116.2, -4], [114, -3.4], [110.2, -3], [109.2, -0.5]],
  [[119.5, 0.8], [121, 1.2], [124.5, 1.3], [121.5, -0.9], [123, -4.5], [120.5, -5.5], [119.5, -3.5]],
  [[131, -0.8], [134, -0.8], [138, -1.6], [141, -2.6], [145.5, -4.3], [147.8, -6.7], [150.5, -10.3], [146.5, -8.5], [144, -7.7], [141, -9.1], [138.5, -8.2], [138, -5.5], [133, -4], [132, -2.5]],
  [[79.8, 9.5], [81.8, 7.5], [81, 6], [80, 6.2]],
  [[172.7, -34.5], [175.5, -36.5], [178.4, -37.7], [177, -39.3], [175, -41.5], [174, -39.3]],
  [[172.7, -40.6], [174.2, -41.7], [171, -44.5], [168.5, -46.6], [166.5, -45.8], [170.5, -42.8]],
];
/** Water inside the land. */
const LAKES: [number, number][][] = [
  [[47, 45], [51, 47], [53.5, 45], [51, 42.5], [54, 40], [53.5, 37], [50, 37], [49, 40], [47, 43]], // the Caspian Sea
  [[-92, 47], [-88, 48.5], [-84.5, 46.5], [-80, 45.5], [-79.5, 43.3], [-83, 42], [-82.5, 44.5], [-87, 42], [-87.5, 45.5]], // the Great Lakes
  [[32, 0.3], [34, 0], [33.5, -2.5], [32, -2.3]],
];
/** Tints on the land (lon, lat, half-width, half-height in degrees): deserts, rainforest, the northern forests, mountains. */
const TINTS: [string, number, [number, number, number, number][]][] = [
  ["#dcc48d", 0.8, [[8, 23, 30, 9], [47, 23, 11, 9], [59, 34, 12, 7], [63, 43, 12, 5], [100, 42, 15, 6], [71, 27, 4, 4], [132, -25, 15, 8], [19, -24, 7, 7], [-110, 31, 9, 7], [-69, -23, 3, 8], [46, 7, 5, 5]]],
  ["#3c7a3a", 0.85, [[-62, -4, 14, 10], [22, 0, 11, 7], [108, 2, 20, 9], [-88, 15, 6, 5], [-4, 7, 10, 3], [140, -5, 9, 4], [95, 22, 9, 6]]],
  ["#4a7a52", 0.7, [[-105, 57, 42, 7], [70, 60, 85, 8], [18, 63, 12, 6]]],
  ["#b9aa8f", 0.5, [[88, 33, 13, 4], [-71, -33, 3, 14], [-112, 42, 6, 9], [-68, -47, 4, 7]]],
];

/** The globe: its colours, and how smooth each part is (the sea shines a little, the land does not). */
const globeTextures = (anisotropy: number) => {
  const W = 2048, H = 1024;
  const make = (w = W, h = H) => {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    return [canvas, canvas.getContext("2d")!] as const;
  };
  const x = (lon: number) => ((lon + 180) / 360) * W, y = (lat: number) => ((90 - lat) / 180) * H;
  const trace = (g: CanvasRenderingContext2D, shapes: [number, number][][]) => {
    g.beginPath();
    for (const shape of shapes) {
      shape.forEach(([lon, lat], i) => (i ? g.lineTo(x(lon), y(lat)) : g.moveTo(x(lon), y(lat))));
      g.closePath();
    }
  };
  // Antarctica: a coast that wanders around 70° S, with the peninsula towards South America
  const antarctica: [number, number][] = [];
  for (let lon = -180; lon <= 180; lon += 5) {
    const peninsula = Math.max(0, 1 - Math.abs(lon + 60) / 9) * 7;
    antarctica.push([lon, -70 + 2.5 * Math.sin(lon * RAD * 3 + 1) + 1.5 * Math.sin(lon * RAD * 7) + peninsula - (lon > 160 || lon < -150 ? 5 : 0)]);
  }
  antarctica.push([180, -90], [-180, -90]);

  // the land on a sheet of its own, so the tints stay inside the coasts
  const [landCanvas, land] = make();
  land.fillStyle = "#6f9c50";
  land.lineJoin = "round";
  trace(land, LAND);
  land.fill();
  land.globalCompositeOperation = "source-atop";
  for (const [color, alpha, spots] of TINTS) {
    for (const [lon, lat, rx, ry] of spots) {
      land.save();
      land.translate(x(lon), y(lat));
      land.scale((rx / 360) * W, (ry / 180) * H);
      const blob = land.createRadialGradient(0, 0, 0, 0, 0, 1);
      blob.addColorStop(0, color);
      blob.addColorStop(0.3, color);
      blob.addColorStop(0.7, `${color}66`);
      blob.addColorStop(1, `${color}00`); // fades out in its own colour
      land.globalAlpha = alpha;
      land.fillStyle = blob;
      land.fillRect(-1, -1, 2, 2);
      land.restore();
    }
  }
  // tundra and ice towards the north pole, the ice of Greenland
  const north = land.createLinearGradient(0, y(78), 0, y(58));
  north.addColorStop(0, "rgba(238,243,246,0.95)");
  north.addColorStop(0.45, "rgba(196,207,196,0.75)");
  north.addColorStop(1, "rgba(196,207,196,0)");
  land.fillStyle = north;
  land.fillRect(0, 0, W, y(58));
  land.save();
  land.translate(x(-41), y(73));
  land.scale((17 / 360) * W, (13 / 180) * H);
  const ice = land.createRadialGradient(0, 0, 0, 0, 0, 1);
  ice.addColorStop(0, "#f4f7fa");
  ice.addColorStop(0.75, "#f4f7fa");
  ice.addColorStop(1, "rgba(244,247,250,0)");
  land.fillStyle = ice;
  land.fillRect(-1, -1, 2, 2);
  land.restore();
  land.globalCompositeOperation = "source-over";

  const [canvas, g] = make();
  // the sea: deeper blue towards the poles
  const sea = g.createLinearGradient(0, 0, 0, H);
  sea.addColorStop(0, "#143b70");
  sea.addColorStop(0.3, "#1a4f93");
  sea.addColorStop(0.5, "#1f5aa3");
  sea.addColorStop(0.7, "#1a4f93");
  sea.addColorStop(1, "#143b70");
  g.fillStyle = sea;
  g.fillRect(0, 0, W, H);
  // shallow water along the coasts: the land's own glow, under the land
  g.save();
  g.shadowColor = "rgba(125,190,230,0.75)";
  g.shadowBlur = 14;
  g.fillStyle = "#2a67ad";
  trace(g, LAND);
  g.fill();
  g.restore();
  g.drawImage(landCanvas, 0, 0);
  g.fillStyle = "#1f5aa3";
  trace(g, LAKES);
  g.fill();
  // the ice of Antarctica and of the Arctic Ocean
  g.save();
  g.shadowColor = "rgba(190,220,240,0.8)";
  g.shadowBlur = 10;
  g.fillStyle = "#f1f5f9";
  trace(g, [antarctica]);
  g.fill();
  g.restore();
  const arctic = g.createLinearGradient(0, 0, 0, y(80));
  arctic.addColorStop(0, "rgba(241,245,249,1)");
  arctic.addColorStop(0.6, "rgba(241,245,249,0.9)");
  arctic.addColorStop(1, "rgba(241,245,249,0)");
  g.fillStyle = arctic;
  g.fillRect(0, 0, W, y(80));
  // a grid every 30°
  g.strokeStyle = "rgba(255,255,255,0.16)";
  g.lineWidth = 1.5;
  for (let lon = -180; lon <= 180; lon += 30) {
    g.beginPath();
    g.moveTo(x(lon), 0);
    g.lineTo(x(lon), H);
    g.stroke();
  }
  for (let lat = -60; lat <= 60; lat += 30) {
    g.beginPath();
    g.moveTo(0, y(lat));
    g.lineTo(W, y(lat));
    g.stroke();
  }
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = Math.min(8, anisotropy);

  // roughness (the green channel counts): the sea 0.6, land and ice 1
  const [roughCanvas, r] = make();
  r.fillStyle = "#999999";
  r.fillRect(0, 0, W, H);
  r.fillStyle = "#ffffff";
  trace(r, [...LAND, antarctica]);
  r.fill();
  r.fillRect(0, 0, W, y(84));
  const roughnessMap = new CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = map.anisotropy;
  return { map, roughnessMap };
};

const labelSprite = (text: string, color = "#f8fafc", background = "rgba(15,23,42,0.78)") => {
  const canvas = document.createElement("canvas");
  const g = canvas.getContext("2d")!;
  g.font = "600 30px system-ui, sans-serif";
  const w = Math.ceil(g.measureText(text).width) + 24;
  canvas.width = w;
  canvas.height = 44;
  g.font = "600 30px system-ui, sans-serif";
  g.fillStyle = background;
  g.beginPath();
  g.roundRect(0, 0, w, 44, 10);
  g.fill();
  g.fillStyle = color;
  g.textBaseline = "middle";
  g.fillText(text, 12, 23);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map: texture, depthTest: false, transparent: true, sizeAttenuation: false }));
  sprite.userData.aspect = w / 44;
  sprite.renderOrder = 10;
  return sprite;
};

const radialTexture = (size: number, stops: [number, string][]) => {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const g = canvas.getContext("2d")!;
  const gradient = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  g.fillStyle = gradient;
  g.fillRect(0, 0, size, size);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
};

/** The stars: points far away, the same sky every time (no Math.random), small and faint so they stay background. */
const starField = (count: number, size: number, bright: number) => {
  let seed = count * 7919 + 17;
  const random = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
  const positions: number[] = [], colors: number[] = [];
  for (let i = 0; i < count; i++) {
    const y = random() * 2 - 1, a = random() * Math.PI * 2, r = Math.sqrt(1 - y * y);
    positions.push(230 * r * Math.cos(a), 230 * y, 230 * r * Math.sin(a));
    const v = bright * (0.35 + 0.65 * random() ** 2), warm = random();
    colors.push(v * (0.86 + 0.14 * warm), v * 0.92, v * (1 - 0.14 * warm));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  const stars = new Points(geometry, new PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false }));
  stars.renderOrder = -5;
  return stars;
};

/** A circle of latitude on the globe; dashed or dotted lines carry the meaning, not the colour alone. */
const latitudeLine = (lat: number, color: number, dash: [number, number] | null) => {
  const points: number[] = [];
  for (let k = 0; k <= 128; k++) {
    const p = onEarth(lat, (k / 128) * 360 - 180, EARTH * 1.004);
    points.push(p.x, p.y, p.z);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  const line = new Line(geometry, dash ? new LineDashedMaterial({ color, dashSize: dash[0], gapSize: dash[1] }) : new LineBasicMaterial({ color }));
  if (dash) line.computeLineDistances();
  return line;
};

export class SunEarthScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(40, 1.6, 0.05, 400);
  private earth = new Group(); // at the Earth's place in the orbit
  private globe = new Group(); // turned and tilted: the Earth's own frame
  private globeMesh: Mesh;
  private terminator: Mesh;
  private ray: Line<BufferGeometry, LineBasicMaterial>;
  private subsolar: Mesh;
  private pins = new Group();
  private placeLabel: Sprite | null = null;
  private north: Sprite;
  private marks = new Group();
  private markLabels: { sprite: Sprite; at: Vector3 }[] = [];
  private input: SceneInput | null = null;
  private placesKey = "";
  private marksKey = "";
  private observer: ResizeObserver;
  private watch: ReturnType<typeof setInterval>;
  private disposed = false;
  private pending = 0;
  private sunDirection = new Vector3(1, 0, 0); // from the Earth to the Sun
  // the camera: around a target, angles in radians; in Earth focus the turn is relative to the sun's direction
  private focusMode: Focus = "orbit";
  private orbit = { theta: 0.5, phi: 0.95, radius: 36 };
  private starts: Record<Focus, { theta: number; phi: number; radius: number }> = {
    orbit: { theta: 0.5, phi: 0.95, radius: 36 },
    earth: { theta: 1.3, phi: 1.22, radius: 5.2 },
  };
  private pointers = new Map<number, { x: number; y: number; startX: number; startY: number }>();
  private drag: { plane: Plane } | null = null;
  private pinch = 0;
  /** two fingers were down in this gesture: lifting them is no tap (a pinch with one still finger picked a place) */
  private multi = false;

  constructor(private host: HTMLElement, private events: SceneEvents) {
    // throws without WebGL: the caller shows the drawing only
    this.renderer = new WebGLRenderer({ antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.setClearColor(0x000000, 0);
    const canvas = this.renderer.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = "none";
    canvas.setAttribute("aria-hidden", "true");
    host.appendChild(canvas);

    this.scene.add(new AmbientLight(0xffffff, 0.16));
    this.scene.add(new PointLight(0xffffff, 3.2, 0, 0));

    // the Sun: brightest in the middle (a matcap needs no light), with a glow around it; the stars far behind
    const sun = new Mesh(
      new SphereGeometry(SUN, 64, 32),
      new MeshMatcapMaterial({ matcap: radialTexture(256, [[0, "#fffbe0"], [0.45, "#fde68a"], [0.78, "#fbbf24"], [0.96, "#f59e0b"], [1, "#ea580c"]]) })
    );
    const glow = new Sprite(new SpriteMaterial({
      map: radialTexture(256, [[0, "rgba(253,224,71,0.6)"], [0.22, "rgba(253,224,71,0.5)"], [0.36, "rgba(251,191,36,0.2)"], [0.62, "rgba(251,146,60,0.06)"], [1, "rgba(251,146,60,0)"]]),
      depthWrite: false, transparent: true,
    }));
    glow.scale.set(SUN * 8, SUN * 8, 1);
    glow.renderOrder = -1;
    const ratio = this.renderer.getPixelRatio();
    this.scene.add(sun, glow, starField(520, 1.3 * ratio, 0.75), starField(60, 2.2 * ratio, 1));

    // the orbit, with a faint disc so the plane of the orbit reads
    const ring: number[] = [];
    for (let k = 0; k < 180; k++) {
      const a = (k / 180) * Math.PI * 2;
      ring.push(ORBIT * Math.cos(a), 0, ORBIT * Math.sin(a));
    }
    const ringGeometry = new BufferGeometry();
    ringGeometry.setAttribute("position", new Float32BufferAttribute(ring, 3));
    this.scene.add(new LineLoop(ringGeometry, new LineBasicMaterial({ color: 0x7c8ba1 })));
    const disc = new Mesh(new RingGeometry(SUN * 1.15, ORBIT, 96).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: 0x94a3b8, transparent: true, opacity: 0.055, side: DoubleSide, depthWrite: false }));
    disc.renderOrder = -2;
    this.scene.add(disc, this.marks);

    // the sea is a little smoother than the land: the Sun glints on it, on the day side only
    const { map, roughnessMap } = globeTextures(this.renderer.capabilities.getMaxAnisotropy());
    this.globeMesh = new Mesh(new SphereGeometry(EARTH, 96, 48), new MeshStandardMaterial({ map, roughnessMap, roughness: 1, metalness: 0 }));
    this.globeMesh.name = "globe";
    this.globe.add(this.globeMesh);
    this.globe.add(latitudeLine(0, 0xf8fafc, null));
    for (const lat of [TILT, -TILT]) this.globe.add(latitudeLine(lat, 0xfbbf24, [0.08, 0.05]));
    for (const lat of [90 - TILT, -(90 - TILT)]) this.globe.add(latitudeLine(lat, 0x7dd3fc, [0.02, 0.04]));
    // the axis through the poles, longer than the Earth, with N at the top
    const axis = new BufferGeometry();
    axis.setAttribute("position", new Float32BufferAttribute([0, -1.55 * EARTH, 0, 0, 1.55 * EARTH, 0], 3));
    this.globe.add(new Line(axis, new LineBasicMaterial({ color: 0xe2e8f0 })));
    this.north = labelSprite("N");
    this.north.position.set(0, 1.58 * EARTH, 0);
    this.north.center.set(0.5, -0.1); // just above the end of the axis
    this.globe.add(this.north, this.pins);
    this.subsolar = new Mesh(new SphereGeometry(0.06, 16, 12), new MeshBasicMaterial({ color: 0xfde047 }));
    this.globe.add(this.subsolar);

    // the border of day and night: a ring at right angles to the sun's direction, around the Earth
    this.terminator = new Mesh(new TorusGeometry(EARTH * 1.006, 0.012, 6, 128), new MeshBasicMaterial({ color: 0xfb923c }));
    this.earth.add(this.globe, this.terminator);
    this.ray = new Line(new BufferGeometry(), new LineBasicMaterial({ color: 0xfde047, transparent: true, opacity: 0.7 }));
    this.scene.add(this.earth, this.ray);

    canvas.addEventListener("pointerdown", this.onPointerDown);
    canvas.addEventListener("pointermove", this.onPointerMove);
    canvas.addEventListener("pointerup", this.onPointerUp);
    canvas.addEventListener("pointercancel", this.onPointerUp);
    canvas.addEventListener("wheel", this.onWheel, { passive: false });

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    // the page took the PCI away without unmounting it: free the WebGL context
    this.watch = setInterval(() => !this.host.isConnected && this.dispose(), 2000);
    this.resize();
  }

  get canvas() {
    return this.renderer.domElement;
  }

  update(input: SceneInput) {
    if (this.disposed) return;
    this.input = input;
    const { day, minutes } = input.setting;

    // where the Earth is: opposite the sun's ecliptic longitude λ, the orbit in the plane y = 0
    const lambda = orbitAngle(day, minutes);
    this.sunDirection.set(Math.cos(lambda), 0, -Math.sin(lambda));
    this.earth.position.copy(this.sunDirection).multiplyScalar(-ORBIT);
    this.earth.scale.setScalar(this.focusMode === "orbit" ? EARTH_IN_ORBIT : 1);
    this.marks.visible = this.focusMode === "orbit";

    // the axis tilts towards λ = 90° (the June solstice) and always the same way in space
    const axis = new Vector3(0, Math.cos(TILT * RAD), -Math.sin(TILT * RAD));
    // turn the Earth so the subsolar point of solar.ts faces the Sun: frames (north, sun ⟂ north) matched
    const [sx, sy, sz] = sunVector(day, minutes);
    const local = new Vector3(sx, sy, sz);
    const a1 = new Vector3(0, 1, 0), a2 = local.clone().sub(a1.clone().multiplyScalar(local.dot(a1))).normalize(), a3 = a1.clone().cross(a2);
    const b1 = axis.clone(), b2 = this.sunDirection.clone().sub(b1.clone().multiplyScalar(this.sunDirection.dot(b1))).normalize(), b3 = b1.clone().cross(b2);
    const m = new Matrix4().makeBasis(b1, b2, b3).multiply(new Matrix4().makeBasis(a1, a2, a3).transpose());
    this.globe.quaternion.setFromRotationMatrix(m);
    this.subsolar.position.copy(local).multiplyScalar(EARTH * 1.01);
    this.terminator.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), this.sunDirection));
    // the ray from the Sun to where it is overhead
    this.earth.updateMatrixWorld(true);
    const hit = this.subsolar.getWorldPosition(new Vector3());
    this.ray.geometry.dispose();
    this.ray.geometry = new BufferGeometry().setFromPoints([this.earth.position.clone().add(this.sunDirection.clone().multiplyScalar(ORBIT - SUN * 1.05)), hit]);

    this.buildPins(input);
    this.buildMarks(input);
    if (this.focusMode === "earth") this.placeCamera();
    this.draw();
  }

  private buildPins(input: SceneInput) {
    const key = JSON.stringify([input.places, input.setting.place, input.placeLabel]);
    if (key === this.placesKey) return;
    this.placesKey = key;
    this.disposeTree(this.pins);
    this.pins.clear();
    this.placeLabel = null;
    for (const p of input.places) {
      const chosen = p.id === input.setting.place;
      const pin = new Mesh(new SphereGeometry(chosen ? 0.065 : 0.04, 16, 12), new MeshBasicMaterial({ color: chosen ? 0xffffff : 0xe2e8f0 }));
      pin.position.copy(onEarth(p.lat, p.lon, EARTH * 1.012));
      pin.userData = { kind: "place", id: p.id };
      this.pins.add(pin);
      if (chosen) {
        // a ring around the chosen place: shape, not colour alone
        const ring = new Mesh(new TorusGeometry(0.11, 0.014, 6, 32), new MeshBasicMaterial({ color: 0x0f172a }));
        ring.position.copy(onEarth(p.lat, p.lon, EARTH * 1.014));
        ring.lookAt(onEarth(p.lat, p.lon, 2));
        this.pins.add(ring);
        this.placeLabel = labelSprite(input.placeLabel);
        this.placeLabel.center.set(0.5, -0.55); // above the place
        this.placeLabel.position.copy(onEarth(p.lat, p.lon, EARTH * 1.03));
        this.pins.add(this.placeLabel);
      }
    }
  }

  private buildMarks(input: SceneInput) {
    const key = input.marks.join("|");
    if (key === this.marksKey) return;
    this.marksKey = key;
    this.disposeTree(this.marks);
    this.marks.clear();
    this.markLabels = [];
    // the equinoxes and solstices: where the Earth is on about 20 March, 21 June, 22 September and 21 December
    [80, 172, 266, 355].forEach((day, i) => {
      const l = orbitAngle(day);
      const at = new Vector3(-Math.cos(l), 0, Math.sin(l)).multiplyScalar(ORBIT);
      const tick = new Mesh(new SphereGeometry(0.16, 16, 10), new MeshBasicMaterial({ color: 0xcbd5e1 }));
      tick.position.copy(at);
      const label = labelSprite(input.marks[i], "#e2e8f0", "rgba(30,41,59,0.85)");
      label.position.copy(at);
      this.marks.add(tick, label);
      this.markLabels.push({ sprite: label, at });
    });
  }

  private disposeTree(root: Object3D) {
    root.traverse((o) => {
      const mesh = o as Mesh;
      if (o === root) return;
      mesh.geometry?.dispose();
      const material = mesh.material as (MeshBasicMaterial & { roughnessMap?: CanvasTexture; matcap?: CanvasTexture }) | undefined;
      material?.map?.dispose();
      material?.roughnessMap?.dispose();
      material?.matcap?.dispose();
      material?.dispose?.();
    });
  }

  // ------------------------------------------------------------ the camera

  get focus() {
    return this.focusMode;
  }

  setFocus(focus: Focus) {
    if (focus === this.focusMode) return;
    this.starts[this.focusMode] = { ...this.orbit };
    this.focusMode = focus;
    this.orbit = { ...this.starts[focus] };
    if (focus === "earth" && this.orbit.radius > 12) this.orbit = { theta: 1.3, phi: 1.22, radius: 5.2 };
    if (this.input) this.update(this.input);
    this.placeCamera();
    this.draw();
  }

  private placeCamera() {
    const { phi, radius } = this.orbit;
    let theta = this.orbit.theta;
    const target = this.focusMode === "earth" ? this.earth.position : new Vector3();
    if (this.focusMode === "earth") theta += Math.atan2(this.sunDirection.x, this.sunDirection.z); // relative to the Sun
    this.camera.position.set(
      target.x + radius * Math.sin(phi) * Math.sin(theta),
      target.y + radius * Math.cos(phi),
      target.z + radius * Math.sin(phi) * Math.cos(theta)
    );
    this.camera.lookAt(target);
  }

  /** Turn (radians) and zoom (factor); the keyboard and the buttons call this. */
  turn(dTheta: number, dPhi: number, zoom = 1) {
    this.orbit.theta += dTheta;
    this.orbit.phi = Math.max(0.12, Math.min(Math.PI - 0.12, this.orbit.phi + dPhi));
    const [lo, hi] = this.focusMode === "earth" ? [2, 12] : [14, 70];
    this.orbit.radius = Math.max(lo, Math.min(hi, this.orbit.radius * zoom));
    this.placeCamera();
    this.draw();
  }

  resetView() {
    this.orbit = this.focusMode === "earth" ? { theta: 1.3, phi: 1.22, radius: 5.2 } : { theta: 0.5, phi: 0.95, radius: 36 };
    this.placeCamera();
    this.draw();
  }

  /** The camera's angles and the focus, for tests. */
  get view() {
    return { ...this.orbit, focus: this.focusMode };
  }

  // ------------------------------------------------------------ pointer

  private raycaster(e: { clientX: number; clientY: number }) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    const caster = new Raycaster();
    caster.setFromCamera(ndc, this.camera);
    return caster;
  }

  private hitsEarth(e: { clientX: number; clientY: number }) {
    return this.raycaster(e).intersectObject(this.globeMesh, false)[0] ?? null;
  }

  /** The place under the pointer (raycasting): a pin, or the place nearest to where the globe was hit (within 20°). */
  pick(e: { clientX: number; clientY: number }): string | null {
    if (!this.input) return null;
    const caster = this.raycaster(e);
    const pin = caster.intersectObjects(this.pins.children.filter((c) => c.userData.kind === "place"), false)[0];
    if (pin) return pin.object.userData.id;
    const hit = caster.intersectObject(this.globeMesh, false)[0];
    if (!hit) return null;
    const local = this.globe.worldToLocal(hit.point.clone()).normalize();
    let best: string | null = null, bestAngle = 20 * RAD;
    for (const p of this.input.places) {
      const angle = local.angleTo(onEarth(p.lat, p.lon));
      if (angle < bestAngle) {
        bestAngle = angle;
        best = p.id;
      }
    }
    return best;
  }

  /** Where a place (or the Earth's centre) is on the page, for tests. */
  screenPoint(id?: string) {
    let v = this.earth.position.clone();
    const place = id && this.input?.places.find((p) => p.id === id);
    if (place) v = this.globe.localToWorld(onEarth(place.lat, place.lon, EARTH * 1.012));
    v.project(this.camera);
    const r = this.renderer.domElement.getBoundingClientRect();
    return { x: r.left + ((v.x + 1) / 2) * r.width, y: r.top + ((1 - v.y) / 2) * r.height };
  }

  private dayAt(e: { clientX: number; clientY: number }) {
    const point = this.raycaster(e).ray.intersectPlane(this.drag!.plane, new Vector3());
    if (!point) return null;
    // the Earth at λ is at (−cos λ, 0, sin λ) · ORBIT
    return dayOfOrbitAngle(Math.atan2(point.z, -point.x));
  }

  private onPointerDown = (e: PointerEvent) => {
    this.renderer.domElement.setPointerCapture?.(e.pointerId);
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY });
    if (this.pointers.size === 1) this.multi = false;
    if (this.pointers.size === 2) {
      this.multi = true;
      this.drag = null;
      const [a, b] = [...this.pointers.values()];
      this.pinch = Math.hypot(a.x - b.x, a.y - b.y);
      return;
    }
    // in the orbit view the Earth can be dragged along its orbit
    if (this.focusMode === "orbit" && this.input?.canDrag && this.hitsEarth(e)) {
      this.drag = { plane: new Plane(new Vector3(0, 1, 0), 0) };
      this.renderer.domElement.style.cursor = "grabbing";
    }
  };

  private onPointerMove = (e: PointerEvent) => {
    const previous = this.pointers.get(e.pointerId);
    if (!previous) {
      const over = (this.input?.canPick && this.pick(e)) || (this.focusMode === "orbit" && this.input?.canDrag && this.hitsEarth(e));
      this.renderer.domElement.style.cursor = over ? "pointer" : "grab";
      return;
    }
    this.pointers.set(e.pointerId, { ...previous, x: e.clientX, y: e.clientY });
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (this.pinch > 0 && d > 0) this.turn(0, 0, this.pinch / d);
      this.pinch = d;
      return;
    }
    if (this.drag) {
      const day = this.dayAt(e);
      if (day !== null && day !== this.input?.setting.day) this.events.onDay(day, false);
      return;
    }
    const r = this.renderer.domElement.getBoundingClientRect();
    this.turn((-(e.clientX - previous.x) / r.width) * Math.PI, (-(e.clientY - previous.y) / r.height) * Math.PI * 0.6);
  };

  private onPointerUp = (e: PointerEvent) => {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (this.pointers.size < 2) this.pinch = 0;
    const click = p && !this.multi && Math.hypot(e.clientX - p.startX, e.clientY - p.startY) < 5;
    if (this.drag) {
      const day = click ? null : this.dayAt({ clientX: e.clientX, clientY: e.clientY }) ?? this.input?.setting.day;
      this.drag = null;
      this.renderer.domElement.style.cursor = "grab";
      if (day) {
        this.events.onDay(day, true);
        return;
      }
    }
    if (click && this.input?.canPick && e.type === "pointerup") {
      const id = this.pick(e);
      if (id && id !== this.input.setting.place) this.events.onPlace(id);
    }
  };

  private onWheel = (e: WheelEvent) => {
    // zoom only with Ctrl (or a pinch on a touchpad): a plain wheel scrolls the page
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    this.turn(0, 0, Math.exp(e.deltaY * 0.002));
  };

  // ------------------------------------------------------------ drawing

  private resize() {
    if (!this.host.isConnected) return this.dispose();
    const width = Math.max(1, this.host.clientWidth);
    const height = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.placeCamera();
    this.draw();
  }

  /** The labels: one size on the screen, and the dates of the orbit outside it, clear of the Earth and of the edges. */
  private layoutLabels() {
    const width = Math.max(1, this.host.clientWidth), height = Math.max(1, this.host.clientHeight);
    const perPixel = (2 * Math.tan((this.camera.fov * RAD) / 2)) / height; // a sprite's scale for one pixel of height
    const size = (sprite: Sprite, px: number, parentScale = 1) => {
      const h = (px * perPixel) / parentScale;
      sprite.scale.set(h * sprite.userData.aspect, h, 1);
    };
    const orbit = this.focusMode === "orbit";
    const earthScale = this.earth.scale.x;
    size(this.north, orbit ? 15 : 20, earthScale);
    if (this.placeLabel) {
      size(this.placeLabel, orbit ? 17 : 22, earthScale);
      this.placeLabel.center.set(0.5, -0.55); // above the place
    }
    if (!orbit) return;

    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    const toScreen = (v: Vector3) => {
      const p = v.clone().project(this.camera);
      return new Vector2(((p.x + 1) / 2) * width, ((1 - p.y) / 2) * height);
    };
    // what a date label may not cover: the Earth with its N and its place, and the texts and buttons over the view
    const taken: [number, number, number, number][] = [];
    const take = (cx: number, cy: number, w: number, h: number, pad = 3) => taken.push([cx - w / 2 - pad, cy - h / 2 - pad, cx + w / 2 + pad, cy + h / 2 + pad]);
    const earth = toScreen(this.earth.position);
    const radius = (EARTH * earthScale) / this.camera.position.distanceTo(this.earth.position) / perPixel;
    take(earth.x, earth.y, 2 * radius, 2 * radius);
    const tip = toScreen(this.north.getWorldPosition(new Vector3()));
    take(tip.x, tip.y - 0.6 * 15, 15 * this.north.userData.aspect, 15);
    if (this.placeLabel) {
      // the Earth is small here: its place is written under it, where the N is not
      const pin = toScreen(this.placeLabel.getWorldPosition(new Vector3()));
      const w = 17 * this.placeLabel.userData.aspect, y = earth.y + radius * 1.3 + 14;
      this.placeLabel.center.set(0.5 - (earth.x - pin.x) / w, 0.5 + (y - pin.y) / 17);
      take(earth.x, y, w, 17);
    }
    const frame = this.host.getBoundingClientRect();
    for (const el of Array.from(this.host.parentElement?.children ?? [])) {
      if (el === this.host) continue;
      const r = el.getBoundingClientRect();
      if (r.width && r.height) taken.push([r.left - frame.left - 2, r.top - frame.top - 2, r.right - frame.left + 2, r.bottom - frame.top + 2]);
    }

    const sun = toScreen(new Vector3());
    const px = 21, origin = new Vector2();
    for (const { sprite, at } of this.markLabels) {
      size(sprite, px);
      const w = px * sprite.userData.aspect, h = px;
      const tick = toScreen(at);
      const out = tick.clone().sub(sun);
      if (out.lengthSq() < 1) out.set(0, -1);
      out.normalize();
      const free = (cx: number, cy: number) =>
        cx - w / 2 >= 6 && cx + w / 2 <= width - 6 && cy - h / 2 >= 6 && cy + h / 2 <= height - 6 &&
        !taken.some(([x0, y0, x1, y1]) => cx + w / 2 > x0 && cx - w / 2 < x1 && cy + h / 2 > y0 && cy - h / 2 < y1);
      const place = (dir: Vector2, extra: number) => {
        const reach = (Math.abs(dir.x) * w) / 2 + (Math.abs(dir.y) * h) / 2;
        return tick.clone().addScaledVector(dir, 9 + reach + extra);
      };
      // straight out from the Sun when there is room; else the nearest free spot, turning away as little as needed
      let c: Vector2 | null = null, cost = Infinity;
      for (const turn of [0, 0.5, -0.5, 1, -1, 1.57, -1.57, 2.4, -2.4, Math.PI]) {
        const dir = out.clone().rotateAround(origin, turn);
        for (let extra = 0; extra <= 90 && extra + Math.abs(turn) * 22 < cost; extra += 5) {
          const at = place(dir, extra);
          if (!free(at.x, at.y)) continue;
          c = at;
          cost = extra + Math.abs(turn) * 22;
          break;
        }
      }
      if (!c) {
        c = place(out, 0);
        c.x = Math.min(width - w / 2 - 6, Math.max(w / 2 + 6, c.x));
        c.y = Math.min(height - h / 2 - 6, Math.max(h / 2 + 6, c.y));
      }
      // the sprite stays at the mark; its anchor moves so the label lands at c
      sprite.center.set(0.5 - (c.x - tick.x) / w, 0.5 + (c.y - tick.y) / h);
    }
  }

  private draw() {
    if (this.disposed || this.pending) return;
    // one render per frame, however many changes
    this.pending = requestAnimationFrame(() => {
      this.pending = 0;
      this.renderNow();
    });
  }

  /** Renders now (tests, screenshots). */
  renderNow() {
    if (this.disposed) return;
    this.layoutLabels();
    this.renderer.render(this.scene, this.camera);
  }

  get isDisposed() {
    return this.disposed;
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.pending);
    clearInterval(this.watch);
    this.observer.disconnect();
    const canvas = this.renderer.domElement;
    canvas.removeEventListener("pointerdown", this.onPointerDown);
    canvas.removeEventListener("pointermove", this.onPointerMove);
    canvas.removeEventListener("pointerup", this.onPointerUp);
    canvas.removeEventListener("pointercancel", this.onPointerUp);
    canvas.removeEventListener("wheel", this.onWheel);
    this.disposeTree(this.scene);
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    canvas.remove();
  }
}
