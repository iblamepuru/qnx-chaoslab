// Original procedural warehouse. Positions are derived from the trace, never wall time.
import * as T from "./three.js";
export function warehouse(container) {
  const renderer = new T.WebGLRenderer({
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  });
  const canvas = renderer.domElement;
  container.append(canvas);
  const scene = new T.Scene(),
    cam = new T.OrthographicCamera(-6, 6, 3, -3, 0.05, 100);
  scene.background = new T.Color(0x122132);
  scene.fog = new T.FogExp2(0x18273a, 0.012);
  const world = new T.Group(),
    bot = new T.Group();
  scene.add(world, bot);
  const lights = new T.HemisphereLight(0xe3f2ff, 0x6582ac, 1.85);
  const key = new T.DirectionalLight(0xffedd0, 2.12),
    rim = new T.DirectionalLight(0x93dfff, 1.3);
  key.position.set(2, 9, 5);
  rim.position.set(-4, 3, -6);
  scene.add(lights, key, rim);
  const ink = 0x142139,
    steel = 0x39536b,
    edge = 0x587994,
    orange = 0xff872e,
    gold = 0xffb23a,
    white = 0xe7edf7;
  const cube = new T.BoxGeometry(),
    cyl = new T.CylinderGeometry(0.5, 0.5, 1, 24);
  const mat = new T.MeshLambertMaterial();
  const groups = new Map();
  function part(g, geo, col, x, y, z, a, b, c, rx = 0, ry = 0, rz = 0) {
    if (!groups.has(g)) groups.set(g, new Map());
    if (!groups.get(g).has(geo)) groups.get(g).set(geo, []);
    const q = new T.Quaternion().setFromEuler(new T.Euler(rx, ry, rz));
    groups
      .get(g)
      .get(geo)
      .push([
        new T.Matrix4().compose(
          new T.Vector3(x, y, z),
          q,
          new T.Vector3(a, b, c),
        ),
        new T.Color(col),
      ]);
  }
  const box = (g, ...p) => part(g, cube, ...p);
  const drum = (g, ...p) => part(g, cyl, ...p);
  function mesh(g, geometry, material, x, y, z) {
    const m = new T.Mesh(geometry, material);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  }
  function paint(g, txt, x, y, z, w, h, col = "#c6d9ec", flat = false) {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext("2d");
    ctx.fillStyle = col;
    ctx.font = "900 91px Arial";
    ctx.textAlign = "center";
    ctx.fillText(txt, 256, 96, 500);
    const map = new T.CanvasTexture(c);
    map.colorSpace = T.SRGBColorSpace;
    const m = mesh(
      g,
      new T.PlaneGeometry(w, h),
      new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false }),
      x,
      y,
      z,
    );
    if (flat) m.rotation.x = -Math.PI / 2;
    else if (z === -0.447) m.rotation.y = Math.PI;
  }
  const shadowCanvas = document.createElement("canvas");
  shadowCanvas.width = shadowCanvas.height = 128;
  const ctx = shadowCanvas.getContext("2d"),
    grad = ctx.createRadialGradient(64, 64, 15, 64, 64, 64);
  grad.addColorStop(0, "#030914de");
  grad.addColorStop(0.66, "#03091480");
  grad.addColorStop(1, "#03091400");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const shMat = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(shadowCanvas),
    transparent: true,
    depthWrite: false,
  });
  function shadow(g, x, z, w, d) {
    mesh(g, new T.PlaneGeometry(w, d), shMat, x, 0.025, z).rotation.x =
      -Math.PI / 2;
  }
  box(world, 0x263749, 0, -0.081, 0, 40, 0.16, 36);
  const grid = new T.GridHelper(36, 36, 0x435466, 0x435466);
  grid.position.y = 0.002;
  scene.add(grid);
  for (const z of [-0.8, 2.12]) {
    box(world, 0x92aac2, 0, 0.006, z, 14, 0.009, 0.037);
    for (let i = -7; i < 7; i++)
      box(world, edge, i, 0.01, z + 0.08, 0.38, 0.009, 0.018);
  }
  for (let i = -10; i <= 10; i++)
    box(world, 0x6edadd, i * 0.66, 0.013, 0.65, 0.37, 0.01, 0.038);
  for (const x of [-4.65, -2, 1.5, 4.45])
    for (const s of [-1, 1])
      box(
        world,
        0x76a8b8,
        x,
        0.013,
        1.65 + s * 0.075,
        0.25,
        0.012,
        0.044,
        0,
        s * 0.68,
      );
  for (const x of [-5, 5])
    for (let i = 0; i < 8; i++)
      box(
        world,
        0xd5a251,
        x,
        0.014,
        -0.54 + i * 0.33,
        0.52,
        0.01,
        0.15,
        0,
        -0.45,
      );
  paint(world, "AISLE  04", 0, 0.022, 2.68, 2.2, 0.55, "#7995a8", true);
  function carton(g, x, y, z, w, h, d, tone) {
    box(g, tone, x, y + h / 2, z, w, h, d);
    box(g, 0xfde2ad, x, y + h + 0.003, z, w * 0.14, 0.009, d);
    box(g, 0xf4cd93, x, y + h * 0.88, z + d / 2, w * 0.14, h * 0.24, 0.01);
    box(
      g,
      0xf7efe1,
      x - w * 0.24,
      y + h * 0.42,
      z + d / 2,
      w * 0.32,
      h * 0.32,
      0.014,
    );
    for (let j = 0; j < 5; j++)
      box(
        g,
        0x3c3c45,
        x - w * (0.34 - 0.045 * j),
        y + h * 0.43,
        z + d / 2 + 0.01,
        w * 0.024,
        h * 0.18,
        0.01,
      );
  }
  // Three bays with gusseted uprights, shelf lips, barcoded cartons and totes.
  for (let k = -1; k <= 1; k++) {
    const x = k * 3.45,
      z = -2.1;
    shadow(world, x, z, 5, 2.9);
    for (const side of [-1, 1]) {
      for (const dz of [-0.55, 0.55]) {
        box(world, steel, x + side * 1.59, 1.12, z + dz, 0.105, 2.24, 0.11);
        box(world, edge, x + side * 1.59, 0.105, z + dz, 0.2, 0.21, 0.2);
      }
      box(world, edge, x + side * 1.59, 1.15, z, 0.055, 2.36, 0.048, 0.47);
      box(world, edge, x + side * 1.59, 1.15, z, 0.055, 2.36, 0.048, -0.47);
    }
    for (let i = 0; i < 3; i++) {
      const y = 0.23 + i * 0.86;
      box(world, steel, x, y, z, 3.2, 0.09, 1.12);
      box(world, 0xe37936, x, y, z + 0.57, 3.23, 0.105, 0.045);
      if (i === 2) continue;
      for (let j = -1; j <= 1; j++) {
        const v = (k + 1) * 6 + i * 3 + j + 1,
          xx = x + j * 0.96;
        if ([2, 9, 15].includes(v)) continue;
        if (v % 4 === 0) {
          box(world, 0x3e7398, xx, y + 0.265, z, 0.81, 0.44, 0.77);
          box(world, 0x75a3c1, xx, y + 0.49, z, 0.87, 0.072, 0.81);
          box(world, ink, xx, y + 0.33, z + 0.39, 0.27, 0.075, 0.02);
        } else
          carton(
            world,
            xx,
            y + 0.05,
            z,
            0.83,
            0.43 + (v % 3) * 0.105,
            0.83,
            v % 2 ? 0xce8847 : 0xe5ad72,
          );
      }
    }
    box(world, ink, x, 2.04, z + 0.62, 0.82, 0.3, 0.04);
    paint(world, "A-0" + (k + 2), x, 2.04, z + 0.65, 0.81, 0.29);
  }
  // Conveyor dock and overhead scanner at the end of the route.
  for (const s of [-1, 1]) {
    const x = 5.83 * s;
    shadow(world, x, 0.65, 2, 3);
    for (const side of [-1, 1]) {
      box(world, steel, x, 0.45, 0.65 + side * 0.82, 1.13, 0.15, 0.13);
      box(
        world,
        steel,
        x - s * 0.42,
        0.25,
        0.65 + side * 0.82,
        0.13,
        0.5,
        0.14,
      );
    }
    for (let i = 0; i < 7; i++)
      drum(
        world,
        edge,
        x - 0.47 + i * 0.156,
        0.48,
        0.65,
        0.125,
        1.55,
        0.125,
        Math.PI / 2,
      );
    carton(world, x, 0.55, 0.62, 0.64, 0.61, 0.81, 0xe4a159);
    for (const z of [-0.84, 2.12]) {
      drum(world, ink, 4.92 * s, 0.06, z, 0.33, 0.11, 0.33);
      drum(world, gold, 4.92 * s, 0.42, z, 0.14, 0.8, 0.14);
      for (const y of [0.3, 0.58])
        drum(world, ink, 4.92 * s, y, z, 0.148, 0.125, 0.148);
    }
  }
  // Motorized carrier with tires, wheel caps, lidar puck, bumper and side panels.
  shadow(bot, 0, 0, 3.25, 2.25);
  box(bot, 0x091421, 0, 0.265, 0, 1.92, 0.32, 1.24);
  box(bot, orange, 0, 0.515, 0, 1.98, 0.35, 1.29);
  box(bot, 0xffab36, 0, 0.715, 0, 1.86, 0.085, 1.23);
  box(bot, ink, 0, 0.781, 0, 1.38, 0.075, 1.04);
  for (const s of [-1, 1]) {
    box(bot, ink, s * 0.984, 0.315, 0, 0.11, 0.18, 1.33);
    box(bot, steel, s * 0.982, 0.56, 0, 0.035, 0.183, 0.84);
    for (const a of [-1, 1]) {
      drum(
        bot,
        0x0b1422,
        a * 0.63,
        0.227,
        s * 0.62,
        0.447,
        0.17,
        0.447,
        Math.PI / 2,
      );
      drum(
        bot,
        edge,
        a * 0.63,
        0.227,
        s * 0.716,
        0.267,
        0.04,
        0.267,
        Math.PI / 2,
      );
      drum(
        bot,
        ink,
        a * 0.63,
        0.227,
        s * 0.75,
        0.124,
        0.026,
        0.124,
        Math.PI / 2,
      );
      box(bot, white, a * 0.97, 0.57, s * 0.526, 0.08, 0.094, 0.15);
    }
    for (let i = 0; i < 6; i++)
      box(
        bot,
        ink,
        -0.19 + i * 0.072,
        0.493,
        s * 0.65,
        0.035,
        0.135,
        0.021,
        0,
        0,
        -0.29,
      );
  }
  box(bot, white, -0.17, 0.97, 0, 1.03, 0.32, 0.88);
  box(bot, 0xb8cdda, -0.17, 1.14, 0, 1.06, 0.086, 0.92);
  paint(bot, "AMR 07", -0.17, 0.98, 0.447, 1, 0.26, "#203344");
  paint(bot, "AMR 07", -0.17, 0.98, -0.447, 1, 0.26, "#203344");
  drum(bot, ink, 0.585, 0.88, 0, 0.39, 0.21, 0.39);
  drum(bot, steel, 0.585, 1.012, 0, 0.34, 0.075, 0.34);
  const lamp = new T.MeshBasicMaterial({ color: 0x61f4cd });
  mesh(
    bot,
    new T.CylinderGeometry(0.201, 0.201, 0.082, 24),
    lamp,
    0.585,
    0.92,
    0,
  );
  mesh(bot, new T.BoxGeometry(0.05, 0.09, 0.61), lamp, 1.02, 0.55, 0);
  for (const s of [-1, 1])
    mesh(
      bot,
      new T.BoxGeometry(0.21, 0.094, 0.023),
      lamp,
      0.68,
      0.544,
      s * 0.652,
    );
  // A planar footprint of the scan fan, separate from collision/drive logic.
  const fan = new T.Group();
  bot.add(fan);
  fan.position.set(1.04, 0.045, 0);
  const cone = new T.BufferGeometry();
  cone.setAttribute(
    "position",
    new T.Float32BufferAttribute([0, 0, 0, 2.1, 0, 0.82, 2.1, 0, -0.82], 3),
  );
  const beam = new T.MeshBasicMaterial({
    color: 0x39eacd,
    transparent: true,
    opacity: 0.23,
    side: T.DoubleSide,
    depthWrite: false,
  });
  mesh(fan, cone, beam, 0, 0, 0);
  for (const s of [-1, 1])
    mesh(
      fan,
      new T.BoxGeometry(2.25, 0.015, 0.02),
      lamp,
      1.05,
      0,
      s * 0.41,
    ).rotation.y = -s * 0.37;
  const arc = mesh(
    fan,
    new T.RingGeometry(1.96, 1.986, 36, 1, -0.374, 0.748),
    lamp,
    0,
    0.007,
    0,
  );
  arc.rotation.x = -Math.PI / 2;
  const halo = mesh(
    bot,
    new T.RingGeometry(1.37, 1.405, 80),
    lamp,
    0,
    0.038,
    0,
  );
  halo.rotation.x = -Math.PI / 2;
  for (const [g, geos] of groups)
    for (const [geo, list] of geos) {
      const m = new T.InstancedMesh(geo, mat, list.length);
      list.forEach(([matrix, col], i) => {
        m.setMatrixAt(i, matrix);
        m.setColorAt(i, col);
      });
      g.add(m);
    }
  let angle = 0.245,
    elev = 0.54,
    scale = 1,
    follow = false,
    drag = null,
    width = 1,
    height = 1;
  function draw() {
    const ratio = width / height,
      span = Math.max(11.6, ratio * 4.75) / scale;
    cam.left = -span / 2;
    cam.right = span / 2;
    cam.top = span / ratio / 2;
    cam.bottom = -cam.top;
    const cx = follow ? bot.position.x : 0,
      cz = follow ? 0.65 : 0.16;
    cam.position.set(
      cx + 18 * Math.cos(elev) * Math.sin(angle),
      0.84 + 18 * Math.sin(elev),
      cz + 18 * Math.cos(elev) * Math.cos(angle),
    );
    cam.lookAt(cx, 0.84, cz);
    cam.updateProjectionMatrix();
    renderer.render(scene, cam);
  }
  function view(name) {
    follow = name === "track";
    scale = follow ? 1.75 : 1;
    angle = follow ? -0.63 : name === "top" ? 0 : 0.245;
    elev = follow ? 0.42 : name === "top" ? 1.52 : 0.54;
    draw();
  }
  let lastKey;
  function frame(distance, mode) {
    if (lastKey === distance + mode) return;
    lastKey = distance + mode;
    // Straight aisle, half-turn at each end. Freeze the phase while stopped.
    let p = (distance + 2.35) % 16;
    const reverse = p >= 8;
    p = p % 8;
    bot.position.set((Math.min(7, p) - 3.5) * (reverse ? -1 : 1), 0, 0.65);
    bot.rotation.y = (reverse ? Math.PI : 0) + Math.PI * Math.max(0, p - 7);
    lamp.color.set(
      mode === "stop" ? 0xff4f54 : mode === "check" ? 0xffbe55 : 0x48ffce,
    );
    fan.visible = mode !== "stop";
    halo.visible = mode === "stop" || mode === "check";
    fan.scale.x = Math.max(
      0.16,
      Math.min(1, (3.94 - Math.min(7, p) + 3.5) / 2.1),
    );
    draw();
  }
  canvas.onpointerdown = (e) => {
    drag = [e.clientX, e.clientY, angle, elev];
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (drag) {
      angle = drag[2] - (e.clientX - drag[0]) * 0.008;
      elev = Math.max(
        0.14,
        Math.min(1.54, drag[3] + (e.clientY - drag[1]) * 0.006),
      );
      draw();
    }
  };
  canvas.onpointerup = canvas.onpointercancel = () => (drag = null);
  canvas.onwheel = (e) => {
    e.preventDefault();
    scale = Math.max(0.65, Math.min(2.4, scale * Math.exp(-e.deltaY * 0.001)));
    draw();
  };
  new ResizeObserver(() => {
    width = container.clientWidth;
    height = container.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(width, height);
    draw();
  }).observe(container);
  frame(0, "idle");
  return { frame, view };
}
