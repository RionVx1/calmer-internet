import {clamp, sevRank} from './util.js';

export const BASE = {critical: 0.9, high: 0.55, medium: 0.2, low: 0.06, info: 0};
export const riskOf = (f) => clamp(BASE[f.sev] * f.conf * (1 + Math.min(0.25, 0.03 * ((f.count || 1) - 1))), 0, 0.95);

export const LEVELS = [
  {level: 'blocked', min: 70, label: 'Do not install', recommendation: 'Strong indicators of malicious behaviour. Do not install or run this skill.'},
  {level: 'high', min: 35, label: 'High risk', recommendation: 'Serious findings. Install only after a manual line-by-line review and only if you trust the author.'},
  {level: 'review', min: 15, label: 'Review before installing', recommendation: 'Some behaviours need a human decision. Read the flagged lines before installing.'},
  {level: 'low', min: 0, label: 'No known-bad patterns found', recommendation: 'No high-risk patterns were detected. This is a static check, not a guarantee — keep the source trusted and pinned.'},
];

/** Noisy-OR: independent signals compound, one weak signal never saturates. */
export function scoreFindings(findings) {
  let strong = 1, soft = 1;
  for (const f of findings) {
    f.risk = riskOf(f);
    if (!f.damped && sevRank(f.sev) >= 3) strong *= 1 - f.risk; else soft *= 1 - f.risk;
  }
  // "Soft" evidence — low/medium findings and matches that look like documentation or quoted examples —
  // can add up to a "review" but never to a "high"/"blocked" verdict on its own.
  const softP = Math.min(1 - soft, 0.3);
  return Math.round(100 * (1 - strong * (1 - softP)));
}

export function verdictFor(score, coverage) {
  let v = LEVELS.find((l) => score >= l.min);
  let inconclusive = false;
  if (!coverage.complete && v.level === 'low') { v = LEVELS.find((l) => l.level === 'review'); inconclusive = true; }
  return {level: v.level, label: inconclusive ? 'Inconclusive — not everything could be scanned' : v.label, score, inconclusive, recommendation: inconclusive ? 'Some files were skipped, truncated or could not be read, so a clean result would be misleading. See Coverage.' : v.recommendation};
}
export {sevRank};
