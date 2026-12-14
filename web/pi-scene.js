// An illustrative signal path. Geometry and cables are not a pinout.
import * as T from "./three.js";

export function piScene(host) {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    powerPreference: "low-power",
  });
  const canvas = renderer.domElement;
  canvas.setAttribute(
    "aria-label",
    "3D ultrasonic sensor, Raspberry Pi 4, indicator, driver and motor",
  );
  host.append(canvas);
  const scene = new T.Scene(),
    camera = new T.OrthographicCamera(-7, 7, 3, -3, 0.1, 60);
  scene.background = new T.Color(0x132234);
  const shade = new T.HemisphereLight(0xe8f4ff, 0x6487ae, 1.78);
  const key = new T.DirectionalLight(0xfff2db, 2.05),
    rim = new T.DirectionalLight(0x81dcff, 1.5);
  key.position.set(4, 10, 5);
  rim.position.set(-3, 6, -7);
  scene.add(key, rim, shade);
  const graphite = 0x162030,
    slate = 0x374d65,
    black = 0x080f1b,
    silver = 0xb4c5d5,
    gold = 0xf9bf58,
    green = 0x057958,
    teal = 0x45efc6,
    red = 0xff484f,
    amber = 0xffb63b;
  const base = new T.Group(),
    plug = new T.Group(),
    wheel = new T.Group();
  scene.add(base, plug, wheel);
  const cube = new T.BoxGeometry(),
    round = new T.CylinderGeometry(0.5, 0.5, 1, 36);
  const groups = new Map(),
    mat = new T.MeshLambertMaterial();
  // Batch repeated parts (pins, traces, socket housings and wheel spokes).
  function part(
    parent,
    shape,
    color,
    x,
    y,
    z,
    w,
    h,
    d,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    if (!groups.has(parent)) groups.set(parent, new Map());
    if (!groups.get(parent).has(shape)) groups.get(parent).set(shape, []);
    const rot = new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz));
    groups
      .get(parent)
      .get(shape)
      .push([
        new T.Matrix4().compose(
          new T.Vector3(x, y, z),
          rot,
          new T.Vector3(w, h, d),
        ),
        new T.Color(color),
      ]);
  }
  const box = (...a) => part(base, cube, ...a),
    cyl = (...a) => part(base, round, ...a),
    front = Math.PI / 2;
  function mesh(geometry, material, x, y, z, rx = 0) {
    const m = new T.Mesh(geometry, material);
    m.position.set(x, y, z);
    m.rotation.x = rx;
    scene.add(m);
    return m;
  }
  function texture(draw, width = 256, height = 256) {
    const c = document.createElement("canvas");
    c.width = width;
    c.height = height;
    draw(c.getContext("2d"));
    const t = new T.CanvasTexture(c);
    t.colorSpace = T.SRGBColorSpace;
    return t;
  }
  function text(str, x, y, z, w, h, flat = true) {
    const map = texture(
      (ctx) => {
        ctx.fillStyle = "#f4fffc";
        ctx.font = "bold 86px monospace";
        ctx.textAlign = "center";
        ctx.fillText(str, 256, 95, 500);
      },
      512,
      128,
    );
    mesh(
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
      x,
      y,
      z,
      flat ? -front : 0,
    );
  }
  const gradient = texture((ctx) => {
    const grad = ctx.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, "#fff");
    grad.addColorStop(0.46, "#ffffff7a");
    grad.addColorStop(1, "#ffffff00");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
  });
  const shadowMat = new T.MeshBasicMaterial({
    map: gradient,
    color: 0x000410,
    opacity: 0.98,
    transparent: true,
    depthWrite: false,
  });
  function shadow(x, z, w, d) {
    mesh(new T.PlaneGeometry(w, d), shadowMat, x, 0.017, z, -front);
  }
  const grid = new T.GridHelper(45, 60, 0x273952, 0x21354a);
  scene.add(grid);
  shadow(0, 0.2, 8, 6);
  shadow(-4.85, 0.55, 4.5, 2.5);
  shadow(4.6, 0.34, 5.8, 4.3);
  // PCB outline, mounting holes, standoffs and signal traces.
  box(green, 0, 0.36, 0, 4.63, 0.15, 3.12);
  box(0x1fb57d, 0, 0.329, 1.56, 4.58, 0.03, 0.01);
  for (const x of [-2.11, 1.14])
    for (const z of [-1.33, 1.33]) {
      cyl(slate, x, 0.15, z, 0.26, 0.29, 0.26);
      cyl(gold, x, 0.448, z, 0.245, 0.028, 0.245);
      cyl(black, x, 0.47, z, 0.135, 0.025, 0.135);
    }
  for (let i = 0; i < 12; i++) {
    box(0x47a986, -0.37, 0.44, -1.06 + i * 0.13, 2.98, 0.006, 0.014);
    box(0x53ae8c, -1.75 + i * 0.205, 0.44, 0.06, 0.014, 0.006, 1.94);
  }
  // 40-pin header on the back edge.
  box(black, -0.47, 0.535, -1.31, 2.99, 0.18, 0.31);
  for (let i = 0; i < 20; i++)
    for (const z of [-1.385, -1.235])
      box(gold, -1.88 + i * 0.148, 0.765, z, 0.052, 0.31, 0.052);
  box(slate, -0.61, 0.515, -0.275, 1.07, 0.14, 0.96);
  box(silver, -0.61, 0.615, -0.275, 0.91, 0.096, 0.815);
  text("CPU", -0.61, 0.667, -0.27, 0.83, 0.35);
  box(black, 0.5, 0.51, -0.29, 0.63, 0.13, 0.77);
  box(0xe0edee, -1.825, 0.5, -0.3, 0.64, 0.11, 0.88);
  for (let i = 0; i < 5; i++)
    box(slate, -2.025 + i * 0.102, 0.57, -0.33, 0.052, 0.05, 0.63);
  for (let i = 0; i < 10; i++) {
    box(graphite, -1.58 + i * 0.246, 0.483, 0.39, 0.167, 0.08, 0.096);
    box(gold, -1.58 + i * 0.246, 0.492, 0.396, 0.062, 0.097, 0.097);
  }
  for (let i = 0; i < 8; i++)
    box(silver, -1.38, 0.5, -0.83 + i * 0.121, 0.19, 0.105, 0.073);
  box(black, -0.34, 0.46, 0.871, 1.94, 0.04, 0.46);
  text("QNX  8.0", -0.34, 0.488, 0.87, 1.71, 0.44);
  // USB, Ethernet, power and display connectors.
  for (const [i, z] of [-1.02, -0.04, 0.99].entries()) {
    const h = i === 2 ? 0.72 : 0.88;
    box(silver, 1.972, 0.43 + h / 2, z, 1, h, 0.83);
    for (const y of i === 2 ? [0.79] : [0.67, 1.085]) {
      box(black, 2.475, y, z, 0.036, 0.315, 0.67);
      box(i === 0 ? 0x247ce3 : slate, 2.5, y - 0.07, z, 0.033, 0.083, 0.59);
    }
    box(0xe2ebf3, 1.946, 0.439 + h, z, 0.78, 0.01, 0.61);
  }
  for (const x of [-1.615, -0.91, -0.223]) {
    box(silver, x, 0.557, 1.438, 0.46, 0.245, 0.44);
    box(black, x, 0.557, 1.665, 0.374, 0.147, 0.022);
  }
  cyl(black, 0.58, 0.598, 1.45, 0.31, 0.56, 0.31, front);
  cyl(slate, 0.58, 0.598, 1.738, 0.207, 0.025, 0.207, front);
  // Ultrasonic distance module with mesh-covered transmit and receive cans.
  box(slate, -4.89, 0.16, 0.02, 2.35, 0.31, 0.75);
  box(0x1256ad, -4.89, 0.99, 0, 2.49, 1.35, 0.12);
  for (const x of [-6, -3.78])
    for (const y of [0.48, 1.5]) {
      cyl(gold, x, y, 0.075, 0.128, 0.037, 0.128, front);
      cyl(black, x, y, 0.105, 0.073, 0.027, 0.073, front);
    }
  for (const x of [-5.5, -4.28]) {
    cyl(0x899fb7, x, 0.99, 0.386, 0.952, 0.652, 0.952, front);
    cyl(0xe0edf5, x, 0.99, 0.703, 0.985, 0.117, 0.985, front);
    cyl(black, x, 0.99, 0.776, 0.822, 0.041, 0.822, front);
    for (let i = -5; i <= 5; i++) {
      const l = 2 * Math.sqrt(0.156 - i * i * 0.0049);
      box(slate, x + i * 0.07, 0.99, 0.805, 0.014, l, 0.015);
      box(slate, x, 0.99 + i * 0.07, 0.805, l, 0.014, 0.015);
    }
  }
  text("RANGE", -4.89, 1.54, 0.068, 1.2, 0.205, false);
  for (let j = 0; j < 4; j++)
    box(gold, -5.15 + j * 0.177, 0.57, -0.24, 0.055, 0.07, 0.4);
  // Driver, status LED and motor with a rotating demonstration wheel.
  box(0x285388, 3.51, 0.28, 0.28, 1.08, 0.16, 1.72);
  box(black, 3.51, 0.44, 0.36, 0.81, 0.165, 0.58);
  for (let i = 0; i < 5; i++)
    box(silver, 3.23 + i * 0.14, 0.563, 0.36, 0.066, 0.17, 0.48);
  for (const z of [-0.37, 0.953]) {
    box(0x18a6a5, 3.51, 0.49, z, 0.81, 0.275, 0.29);
    for (const x of [3.29, 3.69]) cyl(silver, x, 0.64, z, 0.121, 0.035, 0.121);
  }
  box(graphite, 3.49, 0.36, -1.19, 0.72, 0.67, 0.61);
  cyl(black, 3.49, 0.761, -1.19, 0.54, 0.16, 0.54);
  const lamp = new T.MeshBasicMaterial({ color: teal });
  mesh(
    new T.CylinderGeometry(0.234, 0.234, 0.275, 32),
    lamp,
    3.49,
    0.975,
    -1.19,
  );
  mesh(new T.SphereGeometry(0.236, 32, 18), lamp, 3.49, 1.11, -1.19);
  const glow = new T.Sprite(
    new T.SpriteMaterial({
      map: gradient,
      color: teal,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  );
  glow.position.set(3.49, 1.14, -1.06);
  glow.scale.setScalar(1.24);
  scene.add(glow);
  box(slate, 5.25, 0.185, -0.03, 1.39, 0.35, 1.79);
  cyl(0xfaa127, 5.25, 0.976, -0.281, 1.27, 1.856, 1.27, front);
  for (const z of [-1.15, 0.54])
    cyl(0x9eaec0, 5.25, 0.976, z, 1.31, 0.206, 1.31, front);
  cyl(silver, 5.25, 0.976, 0.823, 0.274, 0.72, 0.274, front);
  wheel.position.set(5.25, 0.976, 1.042);
  const disc = (c, r, z, d) =>
    part(wheel, round, c, 0, 0, z, 2 * r, d, 2 * r, front);
  disc(black, 0.897, 0, 0.41);
  disc(slate, 0.713, 0.216, 0.05);
  disc(black, 0.602, 0.255, 0.055);
  for (let j = 0; j < 24; j++) {
    const a = (j * Math.PI) / 12;
    part(
      wheel,
      cube,
      0x202d40,
      0.887 * Math.cos(a),
      0.887 * Math.sin(a),
      0,
      0.072,
      0.137,
      0.399,
      0,
      0,
      a,
    );
    if (j % 4 === 0)
      part(
        wheel,
        cube,
        j === 0 ? 0xffb030 : 0xb9cdde,
        0.397 * Math.cos(a),
        0.397 * Math.sin(a),
        0.285,
        0.507,
        0.123,
        0.058,
        0,
        0,
        a,
      );
  }
  disc(silver, 0.221, 0.317, 0.093);
  disc(graphite, 0.09, 0.377, 0.04);
  // Detachable sensor plug and signal leads. Gold pin locations are illustrative.
  const lead = new T.MeshBasicMaterial({ color: teal });
  const cableMat = new T.MeshLambertMaterial({ color: 0x35c6bb });
  const curve = (coords) =>
    new T.CatmullRomCurve3(coords.map((v) => new T.Vector3(...v)));
  const input = curve([
    [-4.89, 0.58, -0.25],
    [-4.5, 0.78, -1.4],
    [-3.38, 0.97, -1.8],
    [-2.62, 0.95, -1.65],
    [-2.18, 0.95, -1.33],
  ]);
  const output = curve([
    [0.62, 0.96, -1.34],
    [1.1, 1.6, -2.02],
    [2.75, 1.65, -1.96],
    [3.13, 1.07, -1.1],
    [3.27, 0.68, -0.4],
  ]);
  const motor = curve([
    [3.71, 0.68, -0.41],
    [4.16, 0.89, -1.47],
    [4.94, 1.27, -1.77],
    [5.25, 1.05, -1.23],
  ]);
  function wire(c, m) {
    return mesh(new T.TubeGeometry(c, 40, 0.046, 8, false), m, 0, 0, 0);
  }
  const sensorWire = wire(input, cableMat);
  wire(output, new T.MeshLambertMaterial({ color: 0xf2b74f }));
  wire(motor, new T.MeshLambertMaterial({ color: 0xf48c28 }));
  part(plug, cube, graphite, 0, 0, 0, 0.373, 0.31, 0.375);
  part(plug, cube, silver, 0.246, 0, 0, 0.158, 0.16, 0.254);
  plug.position.copy(input.getPoint(1));
  box(graphite, -1.799, 0.91, -1.31, 0.393, 0.292, 0.389);
  const balls = [input, output, motor].map((c) => [
    c,
    mesh(new T.SphereGeometry(0.084, 12, 8), lead, 0, 0, 0),
  ]);
  const waves = [0, 1, 2].map(() =>
    mesh(
      new T.RingGeometry(0.95, 1, 20, 1, 1.05, 1.04),
      new T.MeshBasicMaterial({
        color: teal,
        transparent: true,
        side: T.DoubleSide,
      }),
      -4.89,
      0.09,
      0.4,
      front,
    ),
  );
  for (const [g, map] of groups)
    for (const [geo, items] of map) {
      const m = new T.InstancedMesh(geo, mat, items.length);
      items.forEach(([matrix, col], i) => {
        m.setMatrixAt(i, matrix);
        m.setColorAt(i, col);
      });
      g.add(m);
    }
  let angle = 0.17,
    tilt = 0.72,
    zoom = 1,
    width = 1,
    height = 1,
    drag = null,
    last = null,
    phase = "go";
  function draw() {
    if (!width || !height || !host.clientWidth) return;
    const aspect = width / height,
      span = Math.max(13.55, aspect * 5.14) / zoom;
    camera.left = -span / 2;
    camera.right = span / 2;
    camera.top = span / aspect / 2;
    camera.bottom = -camera.top;
    camera.position.set(
      19 * Math.cos(tilt) * Math.sin(angle),
      0.78 + 19 * Math.sin(tilt),
      19 * Math.cos(tilt) * Math.cos(angle),
    );
    camera.lookAt(0, 0.78, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  function state(mode, disconnected = false) {
    phase = mode;
    const color = mode === "stop" ? red : mode === "go" ? teal : amber;
    for (const m of [lamp, lead, glow.material]) m.color.set(color);
    const loose = disconnected;
    cableMat.color.set(loose ? 0xcf575b : 0x35c6bb);
    if (last !== loose) {
      last = loose;
      const offset = loose ? -0.6 : 0;
      input.points[4].set(-2.18 + offset, 0.95, loose ? -0.65 : -1.33);
      input.points[3].set(-2.62 + offset, 0.95, loose ? -1.29 : -1.65);
      input.updateArcLengths();
      plug.position.copy(input.getPoint(1));
      sensorWire.geometry.dispose();
      sensorWire.geometry = new T.TubeGeometry(input, 40, 0.046, 8, false);
    }
    balls.forEach(([, m], i) => (m.visible = !loose && (!i || mode === "go")));
    waves.forEach((m) => (m.visible = !loose));
    draw();
  }
  function frame(t, dt) {
    if (phase === "stop" || phase === "waiting") return;
    if (phase === "go") wheel.rotation.z -= dt * 3.7;
    balls.forEach(([c, m], i) =>
      m.position.copy(c.getPointAt((t * 0.9 + i * 0.22) % 1)),
    );
    waves.forEach((m, i) => {
      const u = (t * 0.85 + i / 3) % 1;
      m.scale.setScalar(1.01 + u * 1.32);
      m.material.opacity = 1 - u;
    });
    draw();
  }
  canvas.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY, angle, tilt];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (drag) {
      angle = drag[2] - (e.clientX - drag[0]) * 0.008;
      tilt = Math.max(
        0.15,
        Math.min(1.54, drag[3] + (e.clientY - drag[1]) * 0.006),
      );
      draw();
    }
  };
  canvas.onpointerup = canvas.onpointercancel = () => (drag = null);
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom = Math.max(0.65, Math.min(2.4, zoom * Math.exp(-e.deltaY * 0.001)));
    draw();
  };
  let reduced = false;
  function resize() {
    width = host.clientWidth;
    height = host.clientHeight;
    if (!width || !height) return;
    const scale = reduced ? Math.min(1, 760 / width) : 1.45;
    renderer.setPixelRatio(Math.min(devicePixelRatio, scale));
    renderer.setSize(width, height);
    draw();
  }
  new ResizeObserver(resize).observe(host);
  state("go");
  return {
    frame,
    state,
    reduceCost: (value) => {
      if (value === reduced) return;
      reduced = value;
      resize();
    },
    reset: () => {
      angle = 0.17;
      tilt = 0.72;
      zoom = 1;
      draw();
    },
  };
}
