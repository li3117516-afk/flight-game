// Ridgewind Courier （云脊航线） — hand-in program (Node 22, standard
// library only). The game itself is the static site under game/:
// index.html plus three plain scripts, fully offline, no build step.
// This program copies game/ and screenshots/ next to itself into
// /output and writes /output/dossier.json with the vendored make.fun
// library, exactly as the competition kit prescribes.
//
// Play it by opening game/index.html in a desktop browser. Outside
// the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError } from './vendor/makefun-game.ts';
import type { DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) {
  cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });
}

// The caps the scorer enforces: dossier text capped at 160 KiB, at
// most 4 screenshots of 256 KiB each, game/ within 993 entries and
// 48 MiB, no game path over 1000 bytes. Passing them here makes an
// over-limit entry fail locally instead of at the gate.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`Ridgewind Courier dossier written to ${join(out, 'dossier.json')} (${dossier.length} bytes)`);
  console.log('game/ and screenshots/ copied; open game/index.html, press Take off, thread the gold rings');
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
