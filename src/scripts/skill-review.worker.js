// Runs the scan off the main thread so a hostile skill cannot freeze the page.
import {scanSkill} from '../lib/skill-scan/index.js';

self.onmessage = async (e) => {
  try { self.postMessage({ok: true, report: await scanSkill(e.data.input, e.data.opts)}); }
  catch (err) { self.postMessage({ok: false, error: String((err && err.message) || err)}); }
};
