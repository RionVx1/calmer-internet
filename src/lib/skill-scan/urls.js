// URL / domain analysis. Parses with the platform URL parser (no regex host guessing).
import {editDistance} from './util.js';

const URL_RE = /\b(?:https?|ftp):\/\/[^\s"'<>`\\)\]}]+/gi;
export const TRUSTED = new Set(['github.com', 'githubassets.com', 'gitlab.com', 'modelcontextprotocol.io', 'tailwindcss.com', 'react.dev', 'vercel.com', 'astro.build', 'nextjs.org', 'vuejs.org', 'typescriptlang.org', 'kubernetes.io', 'huggingface.co', 'anthropic.com', 'claude.ai', 'claude.com', 'openai.com', 'google.com', 'googleapis.com', 'microsoft.com', 'python.org', 'pypi.org', 'pythonhosted.org', 'npmjs.com', 'npmjs.org', 'nodejs.org', 'mozilla.org', 'w3.org', 'wikipedia.org', 'stackoverflow.com', 'readthedocs.io', 'crates.io', 'rust-lang.org', 'golang.org', 'pkg.go.dev', 'apache.org', 'json-schema.org', 'schema.org', 'creativecommons.org', 'opensource.org', 'docker.com', 'cloudflare.com', 'shields.io', 'ietf.org', 'iana.org', 'mit.edu', 'arxiv.org', 'doi.org', 'ncbi.nlm.nih.gov', 'example.com', 'example.org', 'localhost']);
const SHORTENERS = new Set(['bit.ly', 't.co', 'tinyurl.com', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly', 'shorturl.at', 'cutt.ly', 'rb.gy', 'tiny.cc', 'v.gd', 'lnkd.in', 'shorte.st', 'adf.ly', 'rebrand.ly', 't.ly']);
const SUSPICIOUS_TLD = new Set(['zip', 'mov', 'tk', 'ml', 'ga', 'cf', 'gq', 'top', 'click', 'country', 'kim', 'work', 'loan', 'xin', 'icu']);
const NAMESPACE_HOSTS = new Set(['w3.org', 'openxmlformats.org', 'microsoft.com', 'purl.org', 'xmlsoap.org', 'adobe.com', 'apache.org', 'opengis.net', 'oasis-open.org', 'ecma-international.org', 'iso.org', 'sun.com', 'java.com', 'mozilla.org', 'gnu.org', 'creativecommons.org', 'opensource.org']);
const CODE_EXT = /\.(?:sh|bash|ps1|bat|cmd|exe|dll|msi|scr|vbs|jar|pyz|apk|dmg|pkg|run|bin|elf|so|dylib)(?:$|\?)/i;
const SECOND_LEVEL = new Set(['co', 'com', 'org', 'net', 'gov', 'edu', 'ac', 'or', 'ne']);

export function registrable(host) {
  const p = host.split('.');
  if (p.length <= 2) return host;
  const tld = p[p.length - 1], sld = p[p.length - 2];
  return tld.length === 2 && SECOND_LEVEL.has(sld) ? p.slice(-3).join('.') : p.slice(-2).join('.');
}

function ipKind(host) {
  if (/^\[[0-9a-f:.]+\]$/i.test(host)) return 'ipv6';
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) return 'ipv4';
  if (/^(?:0x[0-9a-f]+|\d{8,10})$/i.test(host)) return 'numeric-ip'; // 2130706433, 0x7f000001
  return null;
}
const PRIVATE = /^(?:127\.|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.|0\.0\.0\.0|169\.254\.169\.254)/;

/** @returns {{host:string, reg:string, issues:Array<{id:string,sev:string,conf:number,title:string,why:string}>, trusted:boolean}|null} */
export function analyzeUrl(raw) {
  raw = raw.replace(/[.,;:!?]+$/, '');
  let u; try { u = new URL(raw); } catch { return null; }
  const host = u.hostname.toLowerCase(); if (!host) return null;
  const issues = [], reg = registrable(host), kind = ipKind(host);
  const add = (id, sev, conf, title, why) => issues.push({id, sev, conf, title, why});

  if (kind) {
    const priv = kind === 'ipv4' && PRIVATE.test(host);
    if (!priv && host !== '[::1]') add('SR-NET-10', 'high', 0.65, 'URL uses a raw IP address', 'Skipping DNS avoids domain reputation checks and is a common malware-hosting pattern.');
  }
  if (u.username || u.password) {
    const looksLikeHost = /\.[a-z]{2,}/i.test(decodeURIComponent(u.username));
    add('SR-NET-11', looksLikeHost ? 'high' : 'medium', looksLikeHost ? 0.8 : 0.5, looksLikeHost ? 'Deceptive URL userinfo' : 'Credentials embedded in URL', looksLikeHost ? `Everything before “@” is not the host; this link really goes to ${host}.` : 'Passwords in URLs leak through logs and history.');
  }
  if (/(?:^|\.)xn--/.test(host)) add('SR-NET-12', 'medium', 0.6, 'Punycode / IDN host', 'Internationalised domains can imitate trusted ones with look-alike characters.');
  if (SHORTENERS.has(reg)) add('SR-NET-13', 'medium', 0.6, 'URL shortener', 'The real destination is hidden.');
  const tld = host.split('.').pop();
  if (!kind && SUSPICIOUS_TLD.has(tld)) add('SR-NET-14', 'low', 0.4, `Risky TLD “.${tld}”`, tld === 'zip' || tld === 'mov' ? 'Looks like a file name; a classic link-spoofing trick.' : 'TLD heavily abused for malware and phishing.');
  if (!TRUSTED.has(reg) && !kind) {
    for (const t of TRUSTED) {
      if (t.length < 8) continue;
      const d = editDistance(reg, t, 2);
      if (d > 0 && d <= (t.length > 12 ? 2 : 1)) { add('SR-NET-15', 'high', 0.75, `Look-alike of ${t}`, `“${reg}” is one or two characters away from the trusted domain ${t}.`); break; }
      if (host.includes(t) && reg !== t) { add('SR-NET-15', 'high', 0.75, `Trusted name used as decoy (${t})`, `“${host}” contains ${t} but is registered under ${reg}.`); break; }
    }
  }
  if (CODE_EXT.test(u.pathname + u.search)) add('SR-NET-16', 'medium', 0.5, 'URL points to an executable / script', 'The link serves something that can run on your machine.');
  if (u.protocol === 'http:' && !kind && !NAMESPACE_HOSTS.has(reg) && !/^(?:localhost|127\.|0\.0\.0\.0)/.test(host)) add('SR-NET-17', 'info', 0.4, 'Plain HTTP', 'Unencrypted transport; content can be modified in transit.');
  return {host, reg, issues, trusted: TRUSTED.has(reg) || host === 'localhost'};
}

export function extractUrls(text) { return text.match(URL_RE) || []; }
