import type { LicenseStatus } from '../types';

const LICENSE_STORAGE_KEY = 'stardust_pro_license_code';
const TRIAL_START_KEY = 'stardust_pro_trial_start';
const SALT = 'STARDUST-PRO-2026-EXHIBITION-KEY';

function computeSignature(payload: string): string {
  let hash = 2166136261;
  const input = `${payload}:${SALT}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return ((hash >>> 0) % 1679616).toString(36).toUpperCase().padStart(4, '0');
}

/**
 * Generate an offline time-limited B2B rental license code.
 * Format: SDX-<CLIENT>-<YYYYMMDD>-<4CHAR_SIG>
 */
export function generateLicenseCode(clientName: string, validDays: number): string {
  const safeClient = (clientName || 'VIP')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 8) || 'VIP';

  const exp = new Date(Date.now() + Math.max(1, validDays) * 86400_000);
  const yyyy = exp.getFullYear();
  const mm = String(exp.getMonth() + 1).padStart(2, '0');
  const dd = String(exp.getDate()).padStart(2, '0');
  const dateStr = `${yyyy}${mm}${dd}`;
  const payload = `SDX-${safeClient}-${dateStr}`;
  const sig = computeSignature(payload);
  return `${payload}-${sig}`;
}

export function verifyLicenseCode(rawCode: string): LicenseStatus {
  const code = rawCode.trim().toUpperCase();
  const parts = code.split('-');
  if (parts.length !== 4 || parts[0] !== 'SDX' || parts[2].length !== 8) {
    return {
      valid: false,
      isTrial: false,
      clientName: '未授权',
      expiresAt: '-',
      daysRemaining: 0,
      code,
    };
  }

  const [prefix, clientName, dateStr, sig] = parts;
  const expected = computeSignature(`${prefix}-${clientName}-${dateStr}`);
  if (sig !== expected) {
    return {
      valid: false,
      isTrial: false,
      clientName: '校验失败',
      expiresAt: '-',
      daysRemaining: 0,
      code,
    };
  }

  const year = Number(dateStr.slice(0, 4));
  const month = Number(dateStr.slice(4, 6)) - 1;
  const day = Number(dateStr.slice(6, 8));
  const expDate = new Date(year, month, day, 23, 59, 59);
  const diffMs = expDate.getTime() - Date.now();
  const daysRemaining = Math.max(0, Math.ceil(diffMs / 86400_000));

  return {
    valid: diffMs > 0,
    isTrial: false,
    clientName,
    expiresAt: `${dateStr.slice(0, 4)}-${dateStr.slice(4, 6)}-${dateStr.slice(6, 8)}`,
    daysRemaining,
    code,
  };
}

export function getActiveLicenseStatus(): LicenseStatus {
  try {
    const saved = localStorage.getItem(LICENSE_STORAGE_KEY);
    if (saved) {
      return verifyLicenseCode(saved);
    }

    // Built-in 30-day commercial evaluation trial on first launch
    let trialStart = Number(localStorage.getItem(TRIAL_START_KEY));
    if (!trialStart || Number.isNaN(trialStart)) {
      trialStart = Date.now();
      localStorage.setItem(TRIAL_START_KEY, String(trialStart));
    }
    const trialEnd = trialStart + 30 * 86400_000;
    const diffMs = trialEnd - Date.now();
    const exp = new Date(trialEnd);
    const expiresAt = `${exp.getFullYear()}-${String(exp.getMonth() + 1).padStart(2, '0')}-${String(exp.getDate()).padStart(2, '0')}`;

    return {
      valid: diffMs > 0,
      isTrial: true,
      clientName: '商用体验版 (30天)',
      expiresAt,
      daysRemaining: Math.max(0, Math.ceil(diffMs / 86400_000)),
      code: '',
    };
  } catch {
    return {
      valid: true,
      isTrial: true,
      clientName: '商用体验版',
      expiresAt: '2027-12-31',
      daysRemaining: 30,
      code: '',
    };
  }
}

export function activateLicenseCode(code: string): LicenseStatus {
  const status = verifyLicenseCode(code);
  if (status.valid) {
    try {
      localStorage.setItem(LICENSE_STORAGE_KEY, status.code);
    } catch {
      // ignore
    }
  }
  return status;
}

export function clearSavedLicense(): void {
  try {
    localStorage.removeItem(LICENSE_STORAGE_KEY);
  } catch {
    // ignore
  }
}
