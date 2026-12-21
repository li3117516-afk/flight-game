// Ridgewind Courier — a mail-plane flight game over the Lantern Isles.
// Chase + cockpit views, a real little flight model (throttle, lift,
// stall, ridge wind), eight sky-rings and a harbour-runway landing.
'use strict';
(() => {
  const canvas = document.getElementById('sky');
  const ctx = canvas.getContext('2d');
  const $ = id => document.getElementById(id);
  let W = 1280, H = 720;
  function resize() {
    W = window.innerWidth; H = window.innerHeight;
    canvas.width = W; canvas.height = H;
  }
  window.addEventListener('resize', resize); resize();

  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const wrapAngle = a => Math.atan2(Math.sin(a), Math.cos(a));
  const DEG = 180 / Math.PI;

  // ---------- flight state ----------
  const plane = {};
  const game = {};
  function reset() {
    const r = World.runway;
    Object.assign(plane, {
      x: r.x, y: r.y + 3, z: r.z - 330, heading: 0, pitch: 0, roll: 0,
      speed: 0, throttle: 0, vy: 0, onGround: true, prop: 0,
    });
    Object.assign(game, {
      mode: 'ready', ring: 0, score: 0, combo: 0, time: 0, fuel: 100,
      camera: 'chase', paused: false, stallWarned: 0, ringSide: null,
      message: '', messageUntil: 0, best: loadBest(), shake: 0,
    });
    updateMission();
  }
  function loadBest() {
    try { return JSON.parse(localStorage.getItem('ridgewind-best') || 'null'); }
    catch { return null; }
  }
  function saveBest() {
    try { localStorage.setItem('ridgewind-best', JSON.stringify(game.best)); } catch {}
  }

  // ---------- input ----------
  const keys = {};
  const mouse = { x: 0.5, y: 0.5, active: false, seen: -99 };
  let clock = 0;
  window.addEventListener('keydown', e => {
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
    keys[e.code] = true;
    if (e.code === 'KeyC') toggleCamera();
    if (e.code === 'KeyM') toast(AudioFX.toggleMute() ? 'Sound off' : 'Sound on');
    if (e.code === 'KeyP' && game.mode === 'flying') game.paused = !game.paused;
    if (e.code === 'KeyR') { reset(); startFlight(); }
    if (e.code === 'Enter' && game.mode === 'ready') startFlight();
  });
  window.addEventListener('keyup', e => { keys[e.code] = false; });
  window.addEventListener('mousemove', e => {
    mouse.x = e.clientX / W; mouse.y = e.clientY / H;
    mouse.active = true; mouse.seen = clock;
  });
  canvas.addEventListener('mousedown', () => { AudioFX.ensure(); });

  function toggleCamera() {
    game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
    toast(game.camera === 'cockpit' ? 'Cockpit view' : 'Chase view');
  }
  function toast(text, seconds = 2.2) {
    const el = $('toast'); el.textContent = text; el.style.opacity = 1;
    game.messageUntil = clock + seconds;
  }
  function banner(title, text) {
    $('bannerTitle').textContent = title;
    $('bannerText').textContent = text;
    $('banner').style.display = 'block';
  }
  function updateMission() {
    const el = $('missionText');
    if (game.ring < World.rings.length) {
      const ring = World.rings[game.ring];
      el.innerHTML = `Ring <b>${game.ring + 1} / ${World.rings.length}</b> — ` +
        `<b>${ring.name}</b>. Follow the gold beacon, thread the ring, ` +
        `then bring the mail home to the harbour runway.`;
    } else {
      el.innerHTML = `All rings threaded! Line up on <b>Runway 36</b> ` +
        `(heading 360°), sink gently, and grease the landing.`;
    }
  }

  function startFlight() {
    AudioFX.ensure(); AudioFX.click();
    $('start').style.display = 'none';
    $('banner').style.display = 'none';
    if (game.mode !== 'flying') { game.mode = 'flying'; }
    toast('Full throttle — Shift to spool up, ↑ to climb', 3.4);
  }
  $('takeoff').addEventListener('click', startFlight);

  // ---------- flight model ----------
  function step(dt) {
    if (game.mode !== 'flying' || game.paused) return;
    game.time += dt;
    const left = keys.ArrowLeft || keys.KeyA, right = keys.ArrowRight || keys.KeyD;
    const up = keys.ArrowUp || keys.KeyW, down = keys.ArrowDown || keys.KeyS;
    const mouseFresh = mouse.active && clock - mouse.seen < 6;

    // Bank: keys win; otherwise the mouse position leans the plane.
    let rollTarget = 0;
    if (left) rollTarget = -0.95;
    else if (right) rollTarget = 0.95;
    else if (mouseFresh) rollTarget = clamp((mouse.x - 0.5) * 2.4, -1, 1);
    plane.roll = lerp(plane.roll, rollTarget, 1 - Math.exp(-dt * 3.2));

    // Pitch: gentle arcade elevator with speed-dependent authority.
    let pitchInput = 0;
    if (up) pitchInput = 1; else if (down) pitchInput = -1;
    else if (mouseFresh) pitchInput = clamp((0.5 - mouse.y) * 2.0, -1, 1);
    const authority = clamp(plane.speed / 42, 0.25, 1);
    if (!plane.onGround || plane.speed > 30) {
      plane.pitch = clamp(plane.pitch + pitchInput * dt * 0.62 * authority, -0.62, 0.58);
    }
    if (!up && !down && !mouseFresh) plane.pitch = lerp(plane.pitch, 0.02, dt * 0.5);

    // Throttle and airspeed: thrust, drag, gravity along the flight path.
    if (keys.ShiftLeft || keys.ShiftRight) plane.throttle = clamp(plane.throttle + dt * 0.55, 0, 1);
    if (keys.ControlLeft || keys.ControlRight) plane.throttle = clamp(plane.throttle - dt * 0.7, 0, 1);
    const brake = keys.Space ? 9 : 0;
    const accel = plane.throttle * 15.5 - plane.speed * 0.115
                - Math.sin(plane.pitch) * 11.5 - brake;
    plane.speed = clamp(plane.speed + accel * dt, 0, 118);
    plane.prop += dt * (4 + plane.throttle * 55);

    // Turn from bank; ridge wind pushes sideways, stronger up high.
    if (!plane.onGround) {
      plane.heading = wrapAngle(plane.heading +
        Math.tan(plane.roll) * 9.8 / Math.max(plane.speed, 24) * dt * 1.55);
    }
    const windFade = clamp(plane.y / 320, 0.25, 1); // calm in the harbour bowl
    const windX = (3.2 + Math.sin(clock * 0.23) * 2.4 + plane.y * 0.004) * windFade;
    const windZ = Math.cos(clock * 0.17) * 1.8 * windFade;

    // Lift and stall: below ~26 m/s the wing gives up.
    const stalling = !plane.onGround && plane.speed < 26;
    let vy = Math.sin(plane.pitch) * plane.speed;
    if (stalling) {
      vy -= (26 - plane.speed) * 0.85;
      plane.pitch = lerp(plane.pitch, -0.34, dt * 1.6);
      if (clock - game.stallWarned > 1.1) { AudioFX.stall(); game.stallWarned = clock; }
    }
    plane.vy = vy;

    plane.x += (Math.sin(plane.heading) * Math.cos(plane.pitch) * plane.speed + windX) * dt;
    plane.z += (Math.cos(plane.heading) * Math.cos(plane.pitch) * plane.speed + windZ) * dt;
    plane.y += vy * dt;
    plane.y = Math.min(plane.y, 1500);
    game.fuel = Math.max(0, game.fuel - plane.throttle * dt * 0.55);
    if (game.fuel === 0) plane.throttle = 0;
    game.shake = stalling ? 2.6 : Math.max(0, game.shake - dt * 6);

    checkRings();
    checkGround(dt);
    AudioFX.flight(plane.throttle, plane.speed, game.mode === 'flying');
  }

  function checkRings() {
    if (game.ring >= World.rings.length || plane.onGround) return;
    const ring = World.rings[game.ring];
    const nx = Math.sin(ring.heading), nz = Math.cos(ring.heading);
    const side = (plane.x - ring.x) * nx + (plane.z - ring.z) * nz;
    if (game.ringSide !== null && Math.sign(side) !== Math.sign(game.ringSide)
        && Math.abs(side) < 90) {
      const dx = plane.x - ring.x, dy = plane.y - ring.y, dz = plane.z - ring.z;
      const radial = Math.sqrt(Math.max(0, dx*dx + dy*dy + dz*dz - side*side));
      if (radial < ring.r) {
        game.combo++;
        const centred = Math.round((1 - radial / ring.r) * 250);
        const gained = 400 + centred + (game.combo - 1) * 75;
        game.score += gained;
        AudioFX.ring(game.combo);
        toast(`✦ ${ring.name}  +${gained}${game.combo > 1 ? `  · combo ×${game.combo}` : ''}`, 2.6);
        game.ring++; game.ringSide = null; updateMission();
        if (game.ring >= World.rings.length) toast('Route complete — land on Runway 36!', 3.6);
        return;
      } else if (radial < ring.r * 2.3) {
        game.combo = 0; AudioFX.miss();
        toast('So close — circle back through the gold ring', 2.6);
      }
    }
    game.ringSide = side;
  }

  function onRunway() {
    const r = World.runway;
    return Math.abs(plane.x - r.x) < r.width / 2 + 7 &&
           plane.z > r.z - r.length / 2 - 30 && plane.z < r.z + r.length / 2 + 30;
  }

  function checkGround(dt) {
    const ground = World.terrainHeight(plane.x, plane.z);
    const floorY = Math.max(ground, 0) + 3;
    if (plane.onGround) {
      plane.y = floorY;
      if (plane.speed > 33 && plane.pitch > 0.10) {
        plane.onGround = false;
        toast('Airborne! Follow the gold beacon to Harbour Gate', 3);
      }
      return;
    }
    if (plane.y > floorY) return;
    plane.y = floorY;
    const headingErr = Math.abs(wrapAngle(plane.heading));
    if (onRunway() && headingErr < 0.35 && plane.speed < 62) {
      const softness = clamp(1 - Math.abs(plane.vy) / 9, 0, 1);
      if (game.ring >= World.rings.length) return finishLanding(softness);
      plane.onGround = true; plane.pitch = 0;
      toast('Touch-and-go! Throttle up and climb away', 2.8);
      AudioFX.touchdown(softness > 0.6);
    } else if (ground < 0) {
      crash('You ditched in the strait. The mail is soggy, the pilot is fine.');
    } else if (onRunway()) {
      crash('That arrival bent the undercarriage. Line up slower, heading 360°.');
    } else {
      crash('The ridge always wins. Climb earlier and mind the stall.');
    }
  }

  function finishLanding(softness) {
    game.mode = 'landed';
    const landing = Math.round(300 + softness * 700);
    const timeBonus = Math.max(0, Math.round(900 - game.time * 2.2));
    game.score += landing + timeBonus;
    AudioFX.touchdown(softness > 0.6); AudioFX.fanfare();
    const mins = Math.floor(game.time / 60), secs = Math.floor(game.time % 60);
    if (!game.best || game.score > game.best.score) {
      game.best = { score: game.score, time: Math.round(game.time) }; saveBest();
    }
    banner(softness > 0.75 ? '🛬 Greased it!' : '🛬 Down safely',
      `Landing +${landing} · time bonus +${timeBonus} · total ${game.score} ` +
      `in ${mins}:${String(secs).padStart(2, '0')}. Press R to fly the route again.`);
    plane.throttle = 0;
  }

  function crash(why) {
    if (game.mode !== 'flying') return;
    game.mode = 'crashed'; game.shake = 9;
    AudioFX.crash(); AudioFX.flight(0, 0, false);
    banner('💥 Down in the isles', `${why} Press R to try the route again.`);
  }

  // ---------- 3D projection ----------
  let cam = null;
  function buildCamera() {
    const f = {
      x: Math.sin(plane.heading) * Math.cos(plane.pitch),
      y: Math.sin(plane.pitch),
      z: Math.cos(plane.heading) * Math.cos(plane.pitch),
    };
    // Camera trails the plane; in cockpit it sits at the pilot's eyes.
    const back = game.camera === 'cockpit' ? -2 : 42;
    const upOff = game.camera === 'cockpit' ? 2.4 : 13;
    const pos = {
      x: plane.x - f.x * back, y: plane.y - f.y * back + upOff,
      z: plane.z - f.z * back,
    };
    let right = { x: f.z, y: 0, z: -f.x };
    const rl = Math.hypot(right.x, right.z) || 1;
    right.x /= rl; right.z /= rl;
    let up = { // up = forward × right, so the horizon sits the right way up
      x: f.y * right.z - f.z * right.y,
      y: f.z * right.x - f.x * right.z,
      z: f.x * right.y - f.y * right.x,
    };
    // Roll the horizon a little with the bank (more in cockpit).
    const rollAmt = plane.roll * (game.camera === 'cockpit' ? 0.85 : 0.38);
    const cos = Math.cos(rollAmt), sin = Math.sin(rollAmt);
    const r2 = { x: right.x * cos + up.x * sin, y: right.y * cos + up.y * sin,
                 z: right.z * cos + up.z * sin };
    const u2 = { x: up.x * cos - right.x * sin, y: up.y * cos - right.y * sin,
                 z: up.z * cos - right.z * sin };
    cam = { pos, f, right: r2, up: u2, focal: H * 0.92 };
  }
  function project(x, y, z) {
    const dx = x - cam.pos.x, dy = y - cam.pos.y, dz = z - cam.pos.z;
    const cz = dx * cam.f.x + dy * cam.f.y + dz * cam.f.z;
    if (cz < 4) return null;
    const cx = dx * cam.right.x + dy * cam.right.y + dz * cam.right.z;
    const cy = dx * cam.up.x + dy * cam.up.y + dz * cam.up.z;
    return { x: W / 2 + cx / cz * cam.focal, y: H / 2 - cy / cz * cam.focal,
             z: cz, s: cam.focal / cz };
  }
  function poly(points, fill) {
    ctx.beginPath();
    points.forEach((p, i) => i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
    ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
  }

  // ---------- scenery ----------
  function drawSky() {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#1d4e89'); g.addColorStop(0.42, '#5f9fd6');
    g.addColorStop(0.62, '#f6c177'); g.addColorStop(0.72, '#f2a56b');
    g.addColorStop(1, '#27567e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    // Low sun in the west, with a soft halo.
    const sun = project(plane.x - 9000, 1150, plane.z + 2600);
    if (sun) {
      const halo = ctx.createRadialGradient(sun.x, sun.y, 4, sun.x, sun.y, 260);
      halo.addColorStop(0, 'rgba(255,236,180,0.95)');
      halo.addColorStop(0.18, 'rgba(255,205,120,0.55)');
      halo.addColorStop(1, 'rgba(255,190,110,0)');
      ctx.fillStyle = halo; ctx.fillRect(sun.x - 270, sun.y - 270, 540, 540);
      ctx.beginPath(); ctx.arc(sun.x, sun.y, 34, 0, 7);
      ctx.fillStyle = '#fff3c4'; ctx.fill();
    }
  }

  function terrainColour(h, slope, shade) {
    if (h < 0) { // sea, deepening away from shore
      const t = clamp(-h / 26, 0, 1);
      return `rgb(${Math.round(lerp(64, 22, t))},${Math.round(lerp(150, 84, t))},` +
             `${Math.round(lerp(176, 128, t))})`;
    }
    let r, g, b;
    if (h < 9) { r = 226; g = 198; b = 140; }            // sand
    else if (h < 150) { r = 86; g = 158; b = 84; }       // meadow
    else if (h < 300) { r = 52; g = 116; b = 70; }       // pine slopes
    else if (h < 440) { r = 112; g = 104; b = 96; }      // rock
    else { r = 238; g = 242; b = 246; }                  // snow crown
    if (slope > 0.55 && h > 60) { r = 128; g = 116; b = 104; }
    const s = 0.72 + shade * 0.42;
    return `rgb(${Math.min(255, r * s)|0},${Math.min(255, g * s)|0},${Math.min(255, b * s)|0})`;
  }

  function drawTerrain() {
    const step = 190, range = 6800;
    const x0 = Math.floor((plane.x - range) / step) * step;
    const z0 = Math.floor((plane.z - range) / step) * step;
    const quads = [];
    for (let x = x0; x < plane.x + range; x += step) {
      for (let z = z0; z < plane.z + range; z += step) {
        const cx = x + step / 2, cz = z + step / 2;
        const dist = Math.hypot(cx - plane.x, cz - plane.z);
        if (dist > range) continue;
        const h00 = World.terrainHeight(x, z), h10 = World.terrainHeight(x + step, z);
        const h11 = World.terrainHeight(x + step, z + step), h01 = World.terrainHeight(x, z + step);
        const pts = [project(x, Math.max(h00, -2), z), project(x + step, Math.max(h10, -2), z),
                     project(x + step, Math.max(h11, -2), z + step), project(x, Math.max(h01, -2), z + step)];
        if (pts.some(p => !p)) continue;
        const hAvg = (h00 + h10 + h11 + h01) / 4;
        const slope = Math.max(Math.abs(h10 - h00), Math.abs(h01 - h00)) / step;
        const shade = clamp(0.5 + (h00 - h11) / 160, 0, 1);
        quads.push({ pts, depth: pts[0].z + pts[2].z,
                     colour: terrainColour(hAvg, slope, shade),
                     fog: clamp(dist / range, 0, 1) });
      }
    }
    quads.sort((a, b) => b.depth - a.depth);
    for (const q of quads) {
      poly(q.pts, q.colour);
      if (q.fog > 0.45) { // golden haze on the far isles
        ctx.globalAlpha = (q.fog - 0.45) * 0.55;
        poly(q.pts, '#f4c48d'); ctx.globalAlpha = 1;
      }
    }
  }

  function drawRunway() {
    const r = World.runway, hw = r.width / 2, hl = r.length / 2;
    const corners = [[r.x - hw, r.z - hl], [r.x + hw, r.z - hl],
                     [r.x + hw, r.z + hl], [r.x - hw, r.z + hl]]
      .map(([x, z]) => project(x, r.y + 4.5, z));
    if (corners.some(p => !p)) return;
    poly(corners, '#333a42');
    // Threshold stripes, centreline dashes, edge lights.
    ctx.fillStyle = '#f4f7fa';
    for (let i = -3; i <= 3; i++) {
      const a = project(r.x + i * 6, r.y + 5, r.z - hl + 14);
      const b = project(r.x + i * 6 + 3, r.y + 5, r.z - hl + 58);
      if (a && b) ctx.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y),
                               Math.max(1.5, Math.abs(b.x - a.x)), Math.max(1.5, Math.abs(b.y - a.y)));
    }
    for (let d = -hl + 90; d < hl - 40; d += 64) {
      const a = project(r.x, r.y + 5, r.z + d), b = project(r.x, r.y + 5, r.z + d + 34);
      if (a && b) {
        ctx.strokeStyle = 'rgba(244,247,250,0.92)';
        ctx.lineWidth = Math.max(1, a.s * 1.1);
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      }
    }
    for (let d = -hl; d <= hl; d += 76) {
      for (const side of [-1, 1]) {
        const p = project(r.x + side * (hw + 4), r.y + 3, r.z + d);
        if (!p) continue;
        ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.2, p.s * 0.9), 0, 7);
        ctx.fillStyle = '#ffe9a8'; ctx.fill();
      }
    }
    // Big white 36 at the threshold.
    const num = project(r.x, r.y + 5.5, r.z - hl + 120);
    if (num && num.z < 2600) {
      ctx.fillStyle = 'rgba(244,247,250,0.95)';
      ctx.font = `700 ${Math.max(9, num.s * 26)}px sans-serif`;
      ctx.textAlign = 'center'; ctx.fillText('36', num.x, num.y);
    }
  }

  function drawObjects() {
    const items = [];
    const near = (x, z, d) => Math.hypot(x - plane.x, z - plane.z) < d;
    for (const t of World.trees) if (near(t.x, t.z, 3400)) items.push({ kind: 'tree', ...t });
    for (const h of World.houses) if (near(h.x, h.z, 4200)) items.push({ kind: 'house', ...h });
    for (const b of World.boats) if (near(b.x, b.z, 4600)) items.push({ kind: 'boat', ...b });
    items.push({ kind: 'lighthouse', ...World.lighthouse });
    const drawn = [];
    for (const it of items) {
      const p = project(it.x, it.y || 0, it.z);
      if (p && p.x > -80 && p.x < W + 80 && p.y > -120 && p.y < H + 80)
        drawn.push({ it, p });
    }
    drawn.sort((a, b) => b.p.z - a.p.z);
    for (const { it, p } of drawn) {
      if (it.kind === 'tree') {
        const hgt = 26 * it.s * p.s, wid = 11 * it.s * p.s;
        if (hgt < 2) continue;
        ctx.fillStyle = it.tint > 0.5 ? '#1f5c38' : '#2a7046';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - hgt); ctx.lineTo(p.x - wid, p.y);
        ctx.lineTo(p.x + wid, p.y); ctx.closePath(); ctx.fill();
        ctx.fillStyle = '#5a4030';
        ctx.fillRect(p.x - Math.max(0.6, p.s), p.y - hgt * 0.12,
                     Math.max(1.2, p.s * 2), hgt * 0.12);
      } else if (it.kind === 'house') {
        const w = it.w * p.s, h = it.h * p.s;
        if (w < 2) continue;
        const walls = ['#f3e2c7', '#e8b4a0', '#cfe0ea', '#f6d8a8', '#e6cfe0'][Math.floor(it.hue * 5)];
        ctx.fillStyle = walls; ctx.fillRect(p.x - w / 2, p.y - h, w, h);
        ctx.fillStyle = it.roof > 0.5 ? '#a84a3a' : '#5d6d7e';
        ctx.beginPath();
        ctx.moveTo(p.x - w * 0.62, p.y - h); ctx.lineTo(p.x, p.y - h * 1.55);
        ctx.lineTo(p.x + w * 0.62, p.y - h); ctx.closePath(); ctx.fill();
        if (w > 14) { // lit windows
          ctx.fillStyle = '#ffd98a';
          ctx.fillRect(p.x - w * 0.28, p.y - h * 0.62, w * 0.16, h * 0.24);
          ctx.fillRect(p.x + w * 0.12, p.y - h * 0.62, w * 0.16, h * 0.24);
        }
      } else if (it.kind === 'boat') {
        const w = 30 * p.s; if (w < 3) continue;
        const bob = Math.sin(clock * 1.3 + it.phase) * 1.6 * p.s;
        ctx.fillStyle = '#7a4a34';
        ctx.beginPath();
        ctx.moveTo(p.x - w / 2, p.y + bob); ctx.lineTo(p.x + w / 2, p.y + bob);
        ctx.lineTo(p.x + w * 0.32, p.y + w * 0.22 + bob);
        ctx.lineTo(p.x - w * 0.32, p.y + w * 0.22 + bob); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = '#4a3428'; ctx.lineWidth = Math.max(1, p.s * 1.4);
        ctx.beginPath(); ctx.moveTo(p.x, p.y + bob); ctx.lineTo(p.x, p.y - w * 0.95 + bob); ctx.stroke();
        ctx.fillStyle = 'rgba(250,246,235,0.95)';
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - w * 0.95 + bob); ctx.lineTo(p.x, p.y - w * 0.1 + bob);
        ctx.lineTo(p.x + w * 0.42, p.y - w * 0.1 + bob); ctx.closePath(); ctx.fill();
      } else if (it.kind === 'lighthouse') {
        const h = 74 * p.s, w = 13 * p.s; if (h < 4) continue;
        for (let i = 0; i < 5; i++) {
          ctx.fillStyle = i % 2 ? '#c33d31' : '#f6f1e7';
          ctx.fillRect(p.x - w / 2 + i * w * 0.045, p.y - h * (i + 1) / 5,
                       w - i * w * 0.09, h / 5);
        }
        ctx.fillStyle = '#2c3540'; ctx.fillRect(p.x - w * 0.42, p.y - h * 1.14, w * 0.84, h * 0.14);
        const lampY = p.y - h * 1.07;
        const glow = ctx.createRadialGradient(p.x, lampY, 1, p.x, lampY, w * 3.4);
        glow.addColorStop(0, 'rgba(255,240,180,0.9)');
        glow.addColorStop(1, 'rgba(255,240,180,0)');
        ctx.fillStyle = glow; ctx.fillRect(p.x - w * 3.4, lampY - w * 3.4, w * 6.8, w * 6.8);
        // Rotating beam.
        const ang = clock * 0.55;
        ctx.fillStyle = 'rgba(255,244,190,0.16)';
        ctx.beginPath(); ctx.moveTo(p.x, lampY);
        ctx.lineTo(p.x + Math.cos(ang) * w * 26, lampY + Math.sin(ang) * w * 4 - w * 1.6);
        ctx.lineTo(p.x + Math.cos(ang) * w * 26, lampY + Math.sin(ang) * w * 4 + w * 1.6);
        ctx.closePath(); ctx.fill();
      }
    }
  }

  function drawClouds() {
    const drawn = [];
    for (const c of World.clouds) {
      const x = c.x + ((clock * 7) % 9600);
      const wrapped = x > 5400 ? x - 9600 : x;
      const p = project(wrapped, c.y, c.z);
      if (p && p.z > 260) drawn.push({ c, p });
    }
    drawn.sort((a, b) => b.p.z - a.p.z);
    for (const { c, p } of drawn) {
      const w = c.s * p.s; if (w < 8) continue;
      for (let i = 0; i < c.puffs; i++) {
        const off = (i / (c.puffs - 1) - 0.5) * w * 1.25;
        const r = w * (0.30 - Math.abs(i / (c.puffs - 1) - 0.5) * 0.22);
        const grad = ctx.createRadialGradient(p.x + off, p.y - r * 0.35, r * 0.1,
                                              p.x + off, p.y, r);
        grad.addColorStop(0, 'rgba(255,250,244,0.88)');
        grad.addColorStop(0.72, 'rgba(248,214,196,0.55)');
        grad.addColorStop(1, 'rgba(248,214,196,0)');
        ctx.fillStyle = grad;
        ctx.beginPath(); ctx.ellipse(p.x + off, p.y, r * 1.35, r * 0.62, 0, 0, 7); ctx.fill();
      }
    }
  }

  function drawRings() {
    World.rings.forEach((ring, i) => {
      const state = i < game.ring ? 'done' : i === game.ring ? 'next' : 'later';
      const nx = Math.sin(ring.heading), nz = Math.cos(ring.heading);
      const rx = nz, rz = -nx; // ring's local right
      const pts = [];
      for (let a = 0; a <= 40; a++) {
        const t = a / 40 * Math.PI * 2;
        const p = project(ring.x + rx * Math.cos(t) * ring.r,
                          ring.y + Math.sin(t) * ring.r,
                          ring.z + rz * Math.cos(t) * ring.r);
        if (!p) return;
        pts.push(p);
      }
      const centre = project(ring.x, ring.y, ring.z);
      if (!centre) return;
      const pulse = state === 'next' ? 1 + Math.sin(clock * 4.2) * 0.10 : 1;
      ctx.beginPath();
      pts.forEach((p, j) => j ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y));
      ctx.closePath();
      ctx.fillStyle = state === 'next' ? 'rgba(255,209,102,0.13)'
                    : state === 'done' ? 'rgba(110,240,170,0.07)' : 'rgba(120,220,255,0.06)';
      ctx.fill();
      ctx.lineWidth = Math.max(2, centre.s * 4.4 * pulse);
      ctx.strokeStyle = state === 'next' ? '#ffd166'
                      : state === 'done' ? 'rgba(110,240,170,0.75)' : 'rgba(130,225,255,0.65)';
      ctx.shadowColor = ctx.strokeStyle; ctx.shadowBlur = state === 'next' ? 18 : 6;
      ctx.stroke(); ctx.shadowBlur = 0;
      // Beacon pillar so the next ring reads from across the strait.
      if (state === 'next') {
        const top = project(ring.x, ring.y + 900, ring.z);
        const base = project(ring.x, Math.max(World.terrainHeight(ring.x, ring.z), 0), ring.z);
        if (top && base) {
          const beam = ctx.createLinearGradient(0, top.y, 0, base.y);
          beam.addColorStop(0, 'rgba(255,209,102,0)');
          beam.addColorStop(0.55, 'rgba(255,209,102,0.30)');
          beam.addColorStop(1, 'rgba(255,209,102,0.05)');
          ctx.fillStyle = beam;
          const bw = Math.max(3, centre.s * 9);
          ctx.fillRect(centre.x - bw / 2, top.y, bw, base.y - top.y);
        }
        // Chevrons marching through the ring.
        ctx.fillStyle = '#fff3c4';
        ctx.font = `700 ${clamp(centre.s * 30, 13, 34)}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('▼', centre.x, centre.y - ring.r * centre.s - 16 - Math.sin(clock * 4.2) * 5);
      }
    });
  }

  function drawBirds() {
    ctx.strokeStyle = 'rgba(30,45,66,0.75)'; ctx.lineWidth = 2;
    for (let flock = 0; flock < 3; flock++) {
      const bx = plane.x + Math.sin(clock * 0.05 + flock * 2.2) * 1500;
      const bz = plane.z + Math.cos(clock * 0.04 + flock * 1.7) * 1500;
      for (let i = 0; i < 7; i++) {
        const p = project(bx + (i % 4) * 26 - 40, 430 + flock * 60 + Math.sin(i) * 8,
                          bz + Math.floor(i / 4) * 30);
        if (!p || p.z > 2400) continue;
        const w = clamp(p.s * 9, 2, 15), flap = Math.sin(clock * 9 + i * 1.4) * w * 0.45;
        ctx.beginPath();
        ctx.moveTo(p.x - w, p.y - flap); ctx.quadraticCurveTo(p.x, p.y + w * 0.3, p.x + w, p.y - flap);
        ctx.stroke();
      }
    }
  }

  // ---------- the aeroplane ----------
  function drawPlaneChase() {
    const cx = W / 2, cy = H * 0.70 + plane.pitch * H * 0.10;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(plane.roll * 0.72);
    const s = Math.min(W, H) / 720;
    ctx.scale(s, s);
    // Soft shadow blob is skipped in chase view; wing first, then body.
    const wingGrad = ctx.createLinearGradient(-260, 0, 260, 0);
    wingGrad.addColorStop(0, '#c73e33'); wingGrad.addColorStop(0.5, '#f2e7d3');
    wingGrad.addColorStop(1, '#c73e33');
    ctx.fillStyle = wingGrad;
    ctx.beginPath(); // main wing, slight dihedral
    ctx.moveTo(-268, -6); ctx.quadraticCurveTo(-120, -34, -34, -26);
    ctx.lineTo(34, -26); ctx.quadraticCurveTo(120, -34, 268, -6);
    ctx.lineTo(252, 22); ctx.quadraticCurveTo(110, 2, 30, 8);
    ctx.lineTo(-30, 8); ctx.quadraticCurveTo(-110, 2, -252, 22);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffd166'; // wingtip stripes
    ctx.fillRect(-268, -8, 34, 26); ctx.fillRect(234, -8, 34, 26);
    // Tailplane + fin (nearest the camera).
    ctx.fillStyle = '#c73e33';
    ctx.beginPath();
    ctx.moveTo(-104, 92); ctx.lineTo(104, 92); ctx.lineTo(88, 116); ctx.lineTo(-88, 116);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); // vertical fin
    ctx.moveTo(-7, 118); ctx.quadraticCurveTo(-4, 34, 6, 20);
    ctx.quadraticCurveTo(16, 40, 13, 118); ctx.closePath();
    ctx.fillStyle = '#e8b23a'; ctx.fill();
    // Fuselage tapering to the nose.
    const body = ctx.createLinearGradient(-40, 0, 40, 0);
    body.addColorStop(0, '#d9c9a8'); body.addColorStop(0.45, '#fff6e0');
    body.addColorStop(1, '#c9b48c');
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-17, 118); ctx.quadraticCurveTo(-40, 30, -30, -38);
    ctx.quadraticCurveTo(-24, -104, 0, -128);
    ctx.quadraticCurveTo(24, -104, 30, -38);
    ctx.quadraticCurveTo(40, 30, 17, 118);
    ctx.quadraticCurveTo(0, 128, -17, 118); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#c73e33'; // cheatline
    ctx.fillRect(-31, -16, 62, 9);
    // Canopy glass with sky reflection.
    const glass = ctx.createLinearGradient(0, -78, 0, -18);
    glass.addColorStop(0, '#bfe6ff'); glass.addColorStop(1, '#2d5f86');
    ctx.fillStyle = glass;
    ctx.beginPath(); ctx.ellipse(0, -46, 19, 34, 0, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.beginPath(); ctx.ellipse(-7, -60, 6, 15, -0.4, 0, 7); ctx.fill();
    // Mail sacks strapped behind the canopy.
    ctx.fillStyle = '#8a6b46';
    ctx.beginPath(); ctx.ellipse(-13, 6, 12, 17, 0.3, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(13, 8, 12, 17, -0.3, 0, 7); ctx.fill();
    // Propeller blur disc at the nose.
    ctx.save(); ctx.translate(0, -126);
    ctx.fillStyle = 'rgba(40,48,58,0.20)';
    ctx.beginPath(); ctx.ellipse(0, 0, 74, 13, 0, 0, 7); ctx.fill();
    ctx.rotate(Math.sin(plane.prop) * 0.12);
    ctx.fillStyle = 'rgba(52,40,30,0.85)';
    ctx.beginPath(); ctx.ellipse(-52, 0, 30, 6.5, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(52, 0, 30, 6.5, 0, 0, 7); ctx.fill();
    ctx.fillStyle = '#e8b23a';
    ctx.beginPath(); ctx.arc(0, 0, 9, 0, 7); ctx.fill();
    ctx.restore();
    ctx.restore();
  }

  function gauge(x, y, r, label, value, min, max, unit) {
    ctx.beginPath(); ctx.arc(x, y, r, 0, 7);
    ctx.fillStyle = '#101c28'; ctx.fill();
    ctx.lineWidth = 3; ctx.strokeStyle = '#8fb8d8'; ctx.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
      ctx.strokeStyle = '#d9ecff'; ctx.lineWidth = i % 5 ? 1.4 : 2.6;
      ctx.beginPath();
      ctx.moveTo(x + Math.cos(a) * r * 0.78, y + Math.sin(a) * r * 0.78);
      ctx.lineTo(x + Math.cos(a) * r * 0.92, y + Math.sin(a) * r * 0.92);
      ctx.stroke();
    }
    const t = clamp((value - min) / (max - min), 0, 1);
    const a = Math.PI * 0.75 + t * Math.PI * 1.5;
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4;
    ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(a) * r * 0.82, y + Math.sin(a) * r * 0.82); ctx.stroke();
    ctx.beginPath(); ctx.arc(x, y, r * 0.10, 0, 7); ctx.fillStyle = '#ffd166'; ctx.fill();
    ctx.fillStyle = '#cfe9ff'; ctx.textAlign = 'center';
    ctx.font = `650 ${Math.max(10, r * 0.30)}px sans-serif`;
    ctx.fillText(label, x, y + r * 0.52);
    ctx.font = `700 ${Math.max(11, r * 0.34)}px sans-serif`; ctx.fillStyle = '#fff';
    ctx.fillText(`${Math.round(value)}${unit}`, x, y - r * 0.30);
  }

  function drawCockpit() {
    const horizonY = H * 0.86;
    // Nose + spinning prop ahead of the windscreen.
    ctx.fillStyle = '#c73e33';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 92, horizonY); ctx.quadraticCurveTo(W / 2, H * 0.60, W / 2 + 92, horizonY);
    ctx.closePath(); ctx.fill();
    ctx.save(); ctx.translate(W / 2, H * 0.635);
    ctx.fillStyle = 'rgba(40,48,58,0.16)';
    ctx.beginPath(); ctx.ellipse(0, 0, 190, 26, 0, 0, 7); ctx.fill();
    ctx.rotate(Math.sin(plane.prop) * 0.10);
    ctx.fillStyle = 'rgba(52,40,30,0.8)';
    ctx.beginPath(); ctx.ellipse(-128, 0, 72, 11, 0, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.ellipse(128, 0, 72, 11, 0, 0, 7); ctx.fill();
    ctx.restore();
    // Dashboard with lit instruments.
    const dash = ctx.createLinearGradient(0, horizonY - 30, 0, H);
    dash.addColorStop(0, '#24384c'); dash.addColorStop(1, '#0d1826');
    ctx.fillStyle = dash;
    ctx.beginPath();
    ctx.moveTo(0, H); ctx.lineTo(0, horizonY + 26);
    ctx.quadraticCurveTo(W / 2, horizonY - 64, W, horizonY + 26);
    ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(150,220,255,0.4)'; ctx.lineWidth = 2; ctx.stroke();
    const gy = H - Math.min(96, H * 0.135), gr = Math.min(58, H * 0.082);
    const headingDeg = ((plane.heading * DEG) % 360 + 360) % 360;
    gauge(W / 2 - gr * 4.4, gy, gr, 'KNOTS', plane.speed * 1.944, 0, 220, '');
    gauge(W / 2 - gr * 2.2, gy, gr, 'ALT FT', plane.y * 3.281, 0, 5000, '');
    // Artificial horizon.
    ctx.save();
    ctx.beginPath(); ctx.arc(W / 2, gy, gr, 0, 7); ctx.clip();
    ctx.translate(W / 2, gy); ctx.rotate(-plane.roll);
    ctx.fillStyle = '#5f9fd6'; ctx.fillRect(-gr, -gr + plane.pitch * gr * 1.4, gr * 2, gr * 2);
    ctx.fillStyle = '#8a6b46'; ctx.fillRect(-gr, plane.pitch * gr * 1.4, gr * 2, gr * 2);
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-gr, plane.pitch * gr * 1.4);
    ctx.lineTo(gr, plane.pitch * gr * 1.4); ctx.stroke();
    ctx.restore();
    ctx.beginPath(); ctx.arc(W / 2, gy, gr, 0, 7);
    ctx.strokeStyle = '#8fb8d8'; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = '#ffd166'; ctx.lineWidth = 3.4;
    ctx.beginPath();
    ctx.moveTo(W / 2 - gr * 0.55, gy); ctx.lineTo(W / 2 - gr * 0.18, gy);
    ctx.lineTo(W / 2, gy + gr * 0.14); ctx.lineTo(W / 2 + gr * 0.18, gy);
    ctx.lineTo(W / 2 + gr * 0.55, gy); ctx.stroke();
    gauge(W / 2 + gr * 2.2, gy, gr, 'HEADING', headingDeg, 0, 360, '°');
    gauge(W / 2 + gr * 4.4, gy, gr, 'CLIMB', plane.vy * 197, -2000, 2000, '');
    // Windscreen pillars.
    ctx.strokeStyle = 'rgba(16,30,44,0.9)'; ctx.lineWidth = 15;
    ctx.beginPath(); ctx.moveTo(W * 0.06, H); ctx.lineTo(W * 0.20, H * 0.34); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(W * 0.94, H); ctx.lineTo(W * 0.80, H * 0.34); ctx.stroke();
  }

  // ---------- HUD ----------
  function tape(x, y, w, h, value, step, label, format) {
    ctx.fillStyle = 'rgba(5,22,38,0.66)';
    ctx.strokeStyle = 'rgba(150,220,255,0.4)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, 12); ctx.clip();
    ctx.textAlign = 'center'; ctx.font = '600 13px sans-serif';
    const pxPerUnit = h / (step * 6);
    const base = Math.round(value / step) * step;
    for (let v = base - step * 4; v <= base + step * 4; v += step) {
      const yy = y + h / 2 - (v - value) * pxPerUnit;
      if (yy < y + 8 || yy > y + h - 8) continue;
      ctx.fillStyle = 'rgba(210,238,255,0.85)';
      ctx.fillRect(x + w - 16, yy, 10, 1.6);
      ctx.fillText(format(v), x + w / 2 - 6, yy + 4.5);
    }
    ctx.restore();
    // Current-value window.
    ctx.fillStyle = '#ffd166';
    ctx.beginPath(); ctx.roundRect(x + 5, y + h / 2 - 17, w - 10, 34, 8); ctx.fill();
    ctx.fillStyle = '#10233a'; ctx.font = '800 19px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(format(Math.round(value)), x + w / 2, y + h / 2 + 7);
    ctx.fillStyle = '#bfe2ff'; ctx.font = '700 11.5px sans-serif';
    ctx.fillText(label, x + w / 2, y - 8);
  }

  function drawHUD() {
    const knots = plane.speed * 1.944;
    const altFt = plane.y * 3.281;
    const headingDeg = ((plane.heading * DEG) % 360 + 360) % 360;
    tape(22, H / 2 - 130, 86, 260, knots, 20, 'SPEED · KT', v => `${v}`);
    tape(W - 108, H / 2 - 130, 86, 260, altFt, 200, 'ALTITUDE · FT', v => `${v}`);

    // Compass tape across the top.
    const cw = 430, cx = W / 2 - cw / 2, cy = 18;
    ctx.fillStyle = 'rgba(5,22,38,0.66)';
    ctx.strokeStyle = 'rgba(150,220,255,0.4)';
    ctx.beginPath(); ctx.roundRect(cx, cy, cw, 44, 12); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.roundRect(cx, cy, cw, 44, 12); ctx.clip();
    ctx.textAlign = 'center'; ctx.font = '700 15px sans-serif';
    const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
    for (let d = -90; d <= 90; d += 15) {
      const deg = ((Math.round(headingDeg / 15) * 15 + d) % 360 + 360) % 360;
      const xx = W / 2 + (d - (headingDeg - Math.round(headingDeg / 15) * 15)) * 3.4;
      ctx.fillStyle = names[deg] ? '#ffd166' : 'rgba(210,238,255,0.8)';
      ctx.fillText(names[deg] || String(deg).padStart(3, '0'), xx, cy + 29);
      ctx.fillRect(xx - 0.8, cy + 34, 1.6, 7);
    }
    ctx.restore();
    ctx.fillStyle = '#ff5d4d';
    ctx.beginPath();
    ctx.moveTo(W / 2 - 8, cy - 2); ctx.lineTo(W / 2 + 8, cy - 2); ctx.lineTo(W / 2, cy + 9);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '800 16px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${String(Math.round(headingDeg)).padStart(3, '0')}°`, W / 2, cy + 64);

    // Score / time / rings, bottom-left above the throttle.
    const mins = Math.floor(game.time / 60), secs = Math.floor(game.time % 60);
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(5,22,38,0.66)';
    ctx.strokeStyle = 'rgba(150,220,255,0.35)';
    ctx.beginPath(); ctx.roundRect(22, H - 148, 252, 58, 12); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffd166'; ctx.font = '800 24px sans-serif';
    ctx.fillText(`${game.score}`, 38, H - 112);
    ctx.fillStyle = '#cfe9ff'; ctx.font = '600 14.5px sans-serif';
    ctx.fillText(`points · ${mins}:${String(secs).padStart(2, '0')} · rings ${Math.min(game.ring, 8)}/8` +
                 (game.best ? ` · best ${game.best.score}` : ''), 38, H - 92 + 0);
    // Throttle + fuel bars.
    bar(22, H - 76, 252, 'THROTTLE', plane.throttle, '#ffb84d');
    bar(22, H - 44, 252, 'FUEL', game.fuel / 100, game.fuel < 22 ? '#ff5d4d' : '#7ef0c9');

    drawMinimap();
    drawTargetArrow(headingDeg);

    // Warnings.
    const warnings = [];
    if (!plane.onGround && plane.speed < 26 && game.mode === 'flying') warnings.push('⚠ STALL — nose down, add power');
    const agl = plane.y - Math.max(World.terrainHeight(plane.x, plane.z), 0);
    if (!plane.onGround && agl < 55 && plane.vy < -4 && game.mode === 'flying')
      warnings.push('⚠ TERRAIN — pull up');
    if (game.fuel < 22 && game.mode === 'flying') warnings.push('⚠ LOW FUEL');
    warnings.forEach((text, i) => {
      ctx.font = '800 21px sans-serif'; ctx.textAlign = 'center';
      const w = ctx.measureText(text).width + 36;
      ctx.fillStyle = 'rgba(120,18,12,0.82)';
      ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, 104 + i * 40, w, 34, 9); ctx.fill();
      ctx.fillStyle = '#ffe9e4'; ctx.fillText(text, W / 2, 128 + i * 40);
    });
    if (game.paused) {
      ctx.fillStyle = 'rgba(4,16,28,0.55)'; ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = '#fff'; ctx.font = '800 44px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('Paused — P to resume', W / 2, H / 2);
    }
    if (clock > game.messageUntil) $('toast').style.opacity = 0;
  }

  function bar(x, y, w, label, t, colour) {
    ctx.fillStyle = 'rgba(5,22,38,0.66)';
    ctx.beginPath(); ctx.roundRect(x, y, w, 24, 8); ctx.fill();
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.roundRect(x + 3, y + 3, Math.max(0, (w - 6) * clamp(t, 0, 1)), 18, 6); ctx.fill();
    ctx.fillStyle = '#10233a'; ctx.font = '800 12.5px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText(`${label} ${Math.round(t * 100)}%`, x + 12, y + 17);
  }

  function drawTargetArrow(headingDeg) {
    const target = game.ring < World.rings.length
      ? World.rings[game.ring] : { x: World.runway.x, y: World.runway.y, z: World.runway.z, name: 'Runway 36' };
    const dx = target.x - plane.x, dz = target.z - plane.z;
    const dist = Math.hypot(dx, dz);
    const bearing = Math.atan2(dx, dz);
    const rel = wrapAngle(bearing - plane.heading);
    const cx = W / 2, cy = 128;
    ctx.save(); ctx.translate(cx, cy); ctx.rotate(rel);
    ctx.fillStyle = '#ffd166';
    ctx.beginPath();
    ctx.moveTo(0, -17); ctx.lineTo(11, 10); ctx.lineTo(0, 4); ctx.lineTo(-11, 10);
    ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.fillStyle = '#fff7d6'; ctx.font = '700 15.5px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(`${target.name} · ${(dist / 1000).toFixed(1)} km · ` +
                 `${target.y > plane.y ? 'climb' : 'descend'} ${Math.abs(Math.round((target.y - plane.y) * 3.281))} ft`,
                 cx, cy + 36);
  }

  function drawMinimap() {
    const size = 196, x = W - size - 22, y = H - size - 22;
    ctx.fillStyle = 'rgba(10,42,66,0.78)';
    ctx.strokeStyle = 'rgba(150,220,255,0.45)'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.roundRect(x, y, size, size, 14); ctx.fill(); ctx.stroke();
    ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, size, size, 14); ctx.clip();
    const map = (wx, wz) => [x + (wx + 4200) / 9200 * size, y + size - (wz + 4200) / 8600 * size];
    for (const [px, pz, r] of World.peaks) {
      const [mx, my] = map(px, pz);
      ctx.beginPath(); ctx.arc(mx, my, r / 9200 * size, 0, 7);
      ctx.fillStyle = 'rgba(96,168,96,0.85)'; ctx.fill();
    }
    // Route line + rings.
    ctx.strokeStyle = 'rgba(255,209,102,0.75)'; ctx.lineWidth = 1.8;
    ctx.setLineDash([5, 4]); ctx.beginPath();
    let [sx, sy] = map(World.runway.x, World.runway.z); ctx.moveTo(sx, sy);
    for (const ring of World.rings) { const [mx, my] = map(ring.x, ring.z); ctx.lineTo(mx, my); }
    ctx.lineTo(sx, sy); ctx.stroke(); ctx.setLineDash([]);
    World.rings.forEach((ring, i) => {
      const [mx, my] = map(ring.x, ring.z);
      ctx.beginPath(); ctx.arc(mx, my, i === game.ring ? 6 : 4, 0, 7);
      ctx.fillStyle = i < game.ring ? '#6ef0aa' : i === game.ring ? '#ffd166' : '#8adfff';
      ctx.fill();
    });
    const [rx, ry] = map(World.runway.x, World.runway.z);
    ctx.fillStyle = '#fff'; ctx.fillRect(rx - 2, ry - 9, 4, 18);
    // Plane marker, rotated to heading.
    const [px, py] = map(plane.x, plane.z);
    ctx.save(); ctx.translate(px, py); ctx.rotate(plane.heading);
    ctx.fillStyle = '#ff5d4d';
    ctx.beginPath();
    ctx.moveTo(0, -10); ctx.lineTo(7, 8); ctx.lineTo(0, 4); ctx.lineTo(-7, 8);
    ctx.closePath(); ctx.fill(); ctx.restore();
    ctx.restore();
    ctx.fillStyle = '#bfe2ff'; ctx.font = '700 11.5px sans-serif'; ctx.textAlign = 'left';
    ctx.fillText('LANTERN ISLES', x + 12, y + 20);
    ctx.fillStyle = '#ffd166'; ctx.textAlign = 'right';
    ctx.fillText('N ↑', x + size - 12, y + 20);
  }

  // ---------- main loop ----------
  let last = performance.now();
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, 0.05);
    last = now; clock += dt;
    step(dt);
    buildCamera();
    ctx.save();
    if (game.shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * game.shake * 2,
                    (Math.random() - 0.5) * game.shake * 2);
    }
    drawSky();
    drawTerrain();
    drawRunway();
    drawObjects();
    drawRings();
    drawBirds();
    drawClouds();
    if (game.camera === 'cockpit') drawCockpit(); else drawPlaneChase();
    ctx.restore();
    drawHUD();
    requestAnimationFrame(frame);
  }
  reset();
  requestAnimationFrame(frame);

  // Small handle for automated play-testing and screenshots.
  window.__ridgewind = {
    snapshot: () => ({
      mode: game.mode, ring: game.ring, score: game.score,
      speed: Math.round(plane.speed), altitude: Math.round(plane.y),
      heading: Math.round(((plane.heading * DEG) % 360 + 360) % 360),
      throttle: +plane.throttle.toFixed(2), camera: game.camera,
      x: Math.round(plane.x), z: Math.round(plane.z), onGround: plane.onGround,
      pitch: +plane.pitch.toFixed(3), vy: +plane.vy.toFixed(1),
    }),
    start: startFlight,
    setCamera: c => { game.camera = c; },
    // Place the plane on final approach / at a ring for a screenshot.
    place: (x, y, z, headingDeg, speed) => {
      plane.x = x; plane.y = y; plane.z = z;
      plane.heading = headingDeg / DEG; plane.speed = speed;
      plane.throttle = 0.72; plane.pitch = 0.03; plane.roll = 0;
      plane.onGround = false; game.ringSide = null;
    },
    setRing: n => { game.ring = n; game.ringSide = null; updateMission(); },
    setScore: n => { game.score = n; },
  };
})();
