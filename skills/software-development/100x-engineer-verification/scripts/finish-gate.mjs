#!/usr/bin/env node
/**
 * finish-gate.mjs — Hard completion gate for .100x/ artifacts (zero external deps).
 * Verifies screenshot SHA-256 hashes, non-blank PNGs, ledger.tsv proofs, and decisions.tsv.
 *
 * Usage:
 *   node finish-gate.mjs [projectDir] [--require-shots] [--require-decisions]
 *   node finish-gate.mjs --self-test
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function sha256File(filePath) {
  const buf = fs.readFileSync(filePath);
  return { sha256: crypto.createHash('sha256').update(buf).digest('hex'), bytes: buf.length, isPng: buf.subarray(0, 8).equals(PNG_SIG) };
}

function parseTsv(filePath) {
  const lines = fs.readFileSync(filePath, 'utf8').trim().split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split('\t');
  return lines.slice(1).map((line, idx) => {
    const cols = line.split('\t');
    const row = { _line: idx + 2 };
    headers.forEach((h, i) => { row[h.trim()] = (cols[i] ?? '').trim(); });
    return row;
  });
}

export function runFinishGate(projectDir, { requireShots = false, requireDecisions = false } = {}) {
  const dir100x = path.join(path.resolve(projectDir), '.100x');
  const errors = [];
  const summary = { ledgerRows: 0, shotsVerified: 0, decisionsChecked: 0 };

  if (!fs.existsSync(dir100x)) {
    return { ok: false, errors: [`Missing .100x directory in ${projectDir}`], summary };
  }

  // 1. Formal verification ledger
  const ledgerPath = path.join(dir100x, 'ledger.tsv');
  if (!fs.existsSync(ledgerPath)) {
    errors.push('Missing .100x/ledger.tsv (formal verification proof required)');
  } else {
    const rows = parseTsv(ledgerPath);
    summary.ledgerRows = rows.length;
    if (rows.length === 0) errors.push('.100x/ledger.tsv has no verification entries');
    for (const r of rows) {
      const states = Number(r.states_explored);
      const exitCode = Number(r.exit_code);
      const ce = Number(r.counterexamples_found);
      if (!Number.isFinite(states) || states <= 0) errors.push(`ledger line ${r._line} (${r.block_name}): states_explored must be > 0`);
      if (exitCode !== 0) errors.push(`ledger line ${r._line} (${r.block_name}): exit_code is ${r.exit_code}, expected 0`);
      if (ce > 0) errors.push(`ledger line ${r._line} (${r.block_name}): ${ce} counterexamples unresolved`);
    }
  }

  // 2. Signed screenshots manifest
  const manifestPath = path.join(dir100x, 'shots', 'manifest.json');
  if (!fs.existsSync(manifestPath)) {
    if (requireShots) errors.push('Missing .100x/shots/manifest.json');
  } else {
    try {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      const shots = Array.isArray(manifest.viewports) ? manifest.viewports : [];
      if (shots.length === 0) errors.push('shots/manifest.json contains 0 viewports');
      for (const s of shots) {
        const imgPath = path.isAbsolute(s.file) ? s.file : path.join(dir100x, 'shots', s.file);
        if (!fs.existsSync(imgPath)) {
          errors.push(`Missing screenshot file: ${s.file}`);
          continue;
        }
        const info = sha256File(imgPath);
        if (!info.isPng) errors.push(`Not a valid PNG: ${s.file}`);
        if (info.bytes < 512) errors.push(`Suspiciously small/blank PNG (${info.bytes}B): ${s.file}`);
        if (s.sha256 && info.sha256 !== s.sha256) errors.push(`SHA-256 mismatch for ${s.file}`);
        if (s.checks && s.checks.passed === false) errors.push(`DOM audit failed on ${s.name || s.file}`);
        summary.shotsVerified++;
      }
    } catch (e) {
      errors.push(`Invalid shots/manifest.json: ${e.message}`);
    }
  }

  // 3. Review decisions log
  const decisionsPath = path.join(dir100x, 'decisions.tsv');
  if (!fs.existsSync(decisionsPath)) {
    if (requireDecisions) errors.push('Missing .100x/decisions.tsv');
  } else {
    const rows = parseTsv(decisionsPath);
    summary.decisionsChecked = rows.length;
    const allowed = new Set(['accept', 'reject', 'defer']);
    for (const r of rows) {
      if (!allowed.has(r.status)) errors.push(`decisions line ${r._line} (${r.finding_id}): invalid status '${r.status}'`);
      if (!r.rationale) errors.push(`decisions line ${r._line} (${r.finding_id}): rationale required`);
    }
  }

  return { ok: errors.length === 0, errors, summary };
}

function runSelfTest() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'finish-gate-test-'));
  try {
    const dir100x = path.join(tmp, '.100x');
    const shotsDir = path.join(dir100x, 'shots');
    fs.mkdirSync(shotsDir, { recursive: true });

    fs.writeFileSync(
      path.join(dir100x, 'ledger.tsv'),
      'timestamp\tblock_name\tstates_explored\ttransitions_checked\tinvariants_count\tcounterexamples_found\tcommand_run\texit_code\n' +
      '2026-12-01T00:00:00Z\tescrow\t5\t8\t2\t0\tnode property-checker.mjs\t0\n'
    );
    fs.writeFileSync(
      path.join(dir100x, 'decisions.tsv'),
      'timestamp\tfinding_id\tsource\tseverity\tstatus\trationale\tartifact_ref\n' +
      '2026-12-01T00:00:00Z\tF01\treview-r1\tmedium\taccept\tFixed overflow on 375px\tshots/mobile.png\n'
    );
    const fakePng = Buffer.concat([PNG_SIG, Buffer.alloc(1024, 0x42)]);
    const pngPath = path.join(shotsDir, 'mobile.png');
    fs.writeFileSync(pngPath, fakePng);
    const hash = crypto.createHash('sha256').update(fakePng).digest('hex');
    fs.writeFileSync(
      path.join(shotsDir, 'manifest.json'),
      JSON.stringify({ generated_at: new Date().toISOString(), url: 'http://localhost:3000', viewports: [{ name: 'mobile-390', file: 'mobile.png', width: 390, height: 844, sha256: hash, checks: { passed: true } }] }, null, 2)
    );

    const pass = runFinishGate(tmp, { requireShots: true, requireDecisions: true });
    if (!pass.ok) {
      console.error('FAIL: expected self-test pass', pass);
      process.exit(1);
    }

    // Tamper PNG to verify hash rejection
    fs.writeFileSync(pngPath, Buffer.concat([PNG_SIG, Buffer.alloc(1024, 0x99)]));
    const tampered = runFinishGate(tmp, { requireShots: true });
    if (tampered.ok) {
      console.error('FAIL: gate failed to reject tampered screenshot');
      process.exit(1);
    }

    console.log(JSON.stringify({ selfTest: 'PASSED', pass, tamperRejected: tampered.errors[0] }, null, 2));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

if (process.argv.includes('--self-test')) {
  runSelfTest();
} else if (process.argv[1] && path.basename(process.argv[1]) === 'finish-gate.mjs') {
  const args = process.argv.slice(2);
  const target = args.find((a) => !a.startsWith('--')) || '.';
  const res = runFinishGate(target, {
    requireShots: args.includes('--require-shots'),
    requireDecisions: args.includes('--require-decisions'),
  });
  console.log(JSON.stringify(res, null, 2));
  process.exit(res.ok ? 0 : 1);
}
