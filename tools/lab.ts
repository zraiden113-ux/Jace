/** Bancada: fotografa carros e cenas. Abra /lab.html com `npm run dev`. Não vai para o site. */
import { ACESFilmicToneMapping, AmbientLight, BackSide, Color, DirectionalLight, Mesh, MeshBasicMaterial, MeshStandardMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Scene, SphereGeometry, WebGLRenderer, BoxGeometry, Vector3 } from 'three';
import { factoryLook, type Look } from '../src/game/look';
import { CarModel } from '../src/three/car/car';
import * as trunk from '../src/three/car/boom';

const r = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
document.body.append(r.domElement);
r.toneMapping = ACESFilmicToneMapping;
r.shadowMap.enabled = true;
r.shadowMap.type = PCFShadowMap;
const env = new Scene();
env.add(new Mesh(new SphereGeometry(50), new MeshBasicMaterial({ color: '#20262e', side: BackSide })));
for (const [x, y, z, w, h, p] of [[0, 12, 0, 9, 16, 5], [-14, 6, 4, 3, 14, 4], [14, 6, -4, 3, 14, 3], [0, 5, -16, 16, 2, 4], [0, 4, 16, 14, 1.5, 3]]) {
  const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(p, p, p), side: 2 }));
  m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m);
}
const scene = new Scene();
scene.background = new Color('#2b3138');
scene.environment = new PMREMGenerator(r).fromScene(env, 0.02).texture;
const sun = new DirectionalLight('#fff', 2.2);
sun.position.set(4, 9, -5); sun.castShadow = true; sun.shadow.normalBias = 0.03; sun.shadow.mapSize.set(2048, 2048); sun.shadow.camera.left = sun.shadow.camera.bottom = -5; sun.shadow.camera.right = sun.shadow.camera.top = 5;
scene.add(sun, new AmbientLight('#8899aa', 0.5));
const floor = new Mesh(new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), new MeshStandardMaterial({ color: '#3a4047', roughness: 0.35 }));
floor.receiveShadow = true; scene.add(floor, new Mesh(new BoxGeometry(0.01, 0.01, 0.01)));
const cam = new PerspectiveCamera(28, 1, 0.1, 200);

/** Uma folha com vários carros: `views` são ângulos em graus. */
function sheet(looks: Look[], angles: number[], cols: number, w = 1500, h = 900, height = 2.1, dist = 9) {
  r.setSize(w, h);
  const cells = looks.flatMap((l) => angles.map((a) => [l, a] as const)), rows = Math.ceil(cells.length / cols), cw = w / cols, ch = h / rows;
  r.setScissorTest(true);
  const t0 = performance.now();
  cells.forEach(([look, angle], i) => {
    const car = new CarModel(look, 1, true, trunk);
    car.pose({ steer: 0, speed: 0, throttle: 0.4, braking: false, boost: 0, time: 1 }, 0.1);
    scene.add(car);
    const a = (angle * Math.PI) / 180;
    cam.aspect = cw / ch; cam.updateProjectionMatrix();
    cam.position.set(Math.sin(a) * dist, height, -Math.cos(a) * dist); cam.lookAt(new Vector3(0, 0.68, 0));
    const x = (i % cols) * cw, y = h - (Math.floor(i / cols) + 1) * ch;
    r.setViewport(x, y, cw, ch); r.setScissor(x, y, cw, ch);
    r.render(scene, cam);
    scene.remove(car); car.dispose();
  });
  return Math.round(performance.now() - t0) + ' ms, ' + r.info.render.triangles + ' triângulos no último';
}
Object.assign(window, { sheet, factoryLook, lab: { r, scene, cam } });
sheet([0, 5, 13, 17].map(factoryLook), [38, 142], 4);
