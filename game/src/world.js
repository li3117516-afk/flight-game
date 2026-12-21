// Ridgewind Courier — the Lantern Isles: one hand-shaped archipelago.
// Coordinates are metres: x east, z north, y up. Sea level is y = 0.
'use strict';
const World = (() => {
  // Deterministic pseudo-random so every flight crosses the same isles.
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  const rand = rng(20261220);

  // Island peaks: [x, z, radius, height]. The big ridge runs north-east;
  // the harbour island in the south-west holds the runway.
  const peaks = [
    [-1500, -1700, 1500, 150],   // harbour island (runway)
    [300, -500, 1700, 330],      // main island, west shoulder
    [1700, 500, 1600, 520],      // the great ridge
    [2900, 1700, 1400, 430],
    [-900, 900, 1250, 300],      // lighthouse island
    [900, 2600, 1500, 380],
    [-2600, 300, 1100, 230],
    [3800, -700, 1200, 260],
    [-300, -3000, 1300, 210],
    [2300, -2600, 1150, 240],
  ];

  function terrainHeight(x, z) {
    let h = -26; // sea floor
    for (const [px, pz, r, ph] of peaks) {
      const dx = x - px, dz = z - pz;
      const d2 = (dx * dx + dz * dz) / (r * r);
      if (d2 < 4) {
        const fall = Math.exp(-d2 * 1.55);
        const ridge = 1 + 0.16 * Math.sin(Math.atan2(dz, dx) * 5 + px * 0.001)
                        + 0.10 * Math.sin(x * 0.004 + z * 0.003);
        h = Math.max(h, ph * fall * ridge - 14);
      }
    }
    // Flatten the harbour shelf so the runway sits on honest ground.
    const rx = x - runway.x, rz = z - runway.z;
    const along = Math.abs(rz), across = Math.abs(rx);
    if (along < 760 && across < 460) {
      const t = Math.min(1, Math.max(0, (760 - along) / 300)) *
                Math.min(1, Math.max(0, (460 - across) / 240));
      h = h * (1 - t) + runway.y * t;
    }
    // Keep the Runway 36 approach funnel over water: no hill may
    // poke into the glide path south of the threshold.
    if (rz < -300 && rz > -2800 && across < 420) {
      const cap = runway.y - 6 + Math.max(0, (-rz - 900)) * 0.012;
      const t = Math.min(1, Math.max(0, (420 - across) / 220));
      if (h > cap) h = h * (1 - t) + cap * t;
    }
    return h;
  }

  // Harbour runway: heading 360 (due north), threshold at the south end.
  const runway = { x: -1500, z: -1750, y: 34, length: 880, width: 46, heading: 0 };

  // The mail route: eight rings climbing over the ridge and home again.
  const rings = [
    { x: -1500, y: 210, z: -700,  r: 62, name: 'Harbour Gate' },
    { x: -500,  y: 330, z: -100,  r: 58, name: 'Ferry Crossing' },
    { x: 700,   y: 470, z: 350,   r: 56, name: 'Pine Shoulder' },
    { x: 1750,  y: 640, z: 650,   r: 54, name: 'Ridge Crown' },
    { x: 2750,  y: 560, z: 1500,  r: 54, name: 'Cloud Saddle' },
    { x: 1500,  y: 500, z: 2350,  r: 56, name: 'Lantern Turn' },
    { x: -200,  y: 430, z: 1750,  r: 58, name: 'Lighthouse Beam' },
    { x: -1250, y: 300, z: 200,   r: 60, name: 'Homeward' },
  ];
  // Each ring faces the previous point on the route (start = runway).
  let prev = { x: runway.x, z: runway.z - 900 };
  for (const ring of rings) {
    ring.heading = Math.atan2(ring.x - prev.x, ring.z - prev.z);
    prev = ring;
  }

  // Harbour town + villages: little lit houses clustered on the shores.
  const houses = [];
  const villages = [
    [-1180, -2050, 46], [-1830, -1420, 30], [150, -1250, 34],
    [1150, -250, 26], [-1050, 650, 24], [2550, 1050, 22], [700, 2150, 20],
  ];
  for (const [vx, vz, n] of villages) {
    for (let i = 0; i < n; i++) {
      const x = vx + (rand() - 0.5) * 520, z = vz + (rand() - 0.5) * 520;
      const y = terrainHeight(x, z);
      if (y < 4 || y > 190) continue;
      if (Math.abs(x - runway.x) < 190 && Math.abs(z - runway.z) < 640) continue;
      houses.push({ x, z, y, w: 16 + rand() * 20, h: 11 + rand() * 15,
                    hue: rand(), roof: rand() });
    }
  }

  // Pine forest: positions only; the renderer draws billboard pines.
  const trees = [];
  for (let i = 0; i < 2600 && trees.length < 1150; i++) {
    const x = -3600 + rand() * 8200, z = -3800 + rand() * 7600;
    const y = terrainHeight(x, z);
    if (y < 6 || y > 400) continue;
    if (Math.abs(x - runway.x) < 150 && Math.abs(z - runway.z) < 560) continue;
    trees.push({ x, z, y, s: 0.75 + rand() * 0.9, tint: rand() });
  }

  // Boats bobbing in the straits, lighthouse on the west island.
  const boats = [];
  for (let i = 0; i < 26; i++) {
    const x = -3200 + rand() * 7600, z = -3400 + rand() * 6800;
    if (terrainHeight(x, z) > -4) continue;
    boats.push({ x, z, heading: rand() * Math.PI * 2, phase: rand() * 9 });
  }
  const lighthouse = { x: -900, z: 900 };
  lighthouse.y = terrainHeight(lighthouse.x, lighthouse.z);

  // Clouds drift with the ridge wind.
  const clouds = [];
  for (let i = 0; i < 90; i++) {
    clouds.push({ x: -4200 + rand() * 9600, y: 620 + rand() * 420,
                  z: -4200 + rand() * 8400, s: 130 + rand() * 260,
                  puffs: 4 + Math.floor(rand() * 4), seed: rand() * 99 });
  }

  return { peaks, terrainHeight, runway, rings, houses, trees, boats,
           lighthouse, clouds, rng };
})();
