"use strict";

// Scrubs credentials, private keys and bearer tokens from local material
// before any digest or git diff is handed to an external model service.
// Kept notes and local transcripts on disk are never modified.

const PEM_BLOCK = /-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z0-9 ]*PRIVATE KEY-----/g;

const KNOWN_TOKENS = [
  /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
  /\bsk-(?:proj-|live-|test-)?[A-Za-z0-9_-]{20,}\b/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{16,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[0-9A-Za-z_-]{35}\b/g,
  /\bhf_[A-Za-z0-9]{24,}\b/g,
  /\bnpm_[A-Za-z0-9]{24,}\b/g,
  /\beyJ[A-Za-z0-9_-]{16,}\.eyJ[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}\b/g,
];

const AUTH_HEADER = /(\bAuthorization\s*[:=]\s*(?:Bearer|Basic|Token)\s+)([^\s"'`,;]+)/gi;
const BEARER_INLINE = /(\bBearer\s+)(?!\[REDACTED)([A-Za-z0-9._~+/-]{24,}=*)/g;
const URL_CREDENTIALS = /\b((?:https?|postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqp)s?:\/\/[^:/\s"'@]+:)([^@\s"']{4,})(@)/gi;
const ENV_SECRET = /\b([A-Z0-9_]*(?:API_KEY|SECRET_KEY|ACCESS_TOKEN|AUTH_TOKEN|PRIVATE_KEY|CLIENT_SECRET|PASSWORD|PASSWD)[A-Z0-9_]*)(\s*[:=]\s*["']?)(?!YOUR_|<|\$\{|\$[A-Z_]|\[REDACTED|\*{3,}|true\b|false\b|null\b|undefined\b)([^\s"'`,;]{8,})(["']?)/gi;

function redactSecrets(text) {
  let out = String(text || "");
  if (!out) return out;
  out = out.replace(PEM_BLOCK, "[REDACTED:PRIVATE_KEY]");
  for (const pattern of KNOWN_TOKENS) out = out.replace(pattern, "[REDACTED:TOKEN]");
  out = out.replace(AUTH_HEADER, "$1[REDACTED:TOKEN]");
  out = out.replace(BEARER_INLINE, "$1[REDACTED:TOKEN]");
  out = out.replace(URL_CREDENTIALS, "$1[REDACTED]$3");
  out = out.replace(ENV_SECRET, "$1$2[REDACTED]$4");
  return out;
}

module.exports = { redactSecrets };
