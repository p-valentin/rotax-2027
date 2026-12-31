// Client-side Gumroad license verification for RoTax 2027 Pro

export const LICENSE_CONFIG = {
  GUMROAD_PRODUCT_ID: 'jSSbgnela9gqmumFzKoGIQ==',
  GUMROAD_CHECKOUT_URL: 'https://valivali.gumroad.com/l/rotax-2027',
  BUNDLE_CHECKOUT_URL: 'https://valivali.gumroad.com/l/freelancer-ro-2027',
  STORAGE_KEY: 'rotax_2027_pro_v1',
  LOCAL_TEST_KEYS: ['DEMO-PRO-LOCAL'],
};

export function isProActive() {
  try {
    if (window.__ROTAX_OFFLINE_PRO__ === true) return true;
    const raw = localStorage.getItem(LICENSE_CONFIG.STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(parsed && parsed.active);
  } catch {
    return false;
  }
}

export async function verifyAndActivateLicense(licenseKey) {
  const key = String(licenseKey || '').trim();
  if (!key) return { ok: false, error: 'Introdu cheia de licență Gumroad.' };

  if (LICENSE_CONFIG.LOCAL_TEST_KEYS.includes(key.toUpperCase())) {
    localStorage.setItem(LICENSE_CONFIG.STORAGE_KEY, JSON.stringify({ active: true, key, demo: true }));
    return { ok: true, demo: true };
  }

  if (!LICENSE_CONFIG.GUMROAD_PRODUCT_ID) {
    return { ok: false, error: 'Verificarea online nu este configurată încă.' };
  }

  try {
    const body = new URLSearchParams({
      product_id: LICENSE_CONFIG.GUMROAD_PRODUCT_ID,
      license_key: key,
      increment_uses_count: 'true',
    });
    const res = await fetch('https://api.gumroad.com/v2/licenses/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
    const data = await res.json();
    if (data && data.success && !data.purchase?.refunded && !data.purchase?.chargebacked) {
      localStorage.setItem(
        LICENSE_CONFIG.STORAGE_KEY,
        JSON.stringify({ active: true, key, email: data.purchase?.email || '', verifiedAt: Date.now() })
      );
      return { ok: true };
    }
    return { ok: false, error: data?.message || 'Cheie invalidă sau rambursată.' };
  } catch {
    return { ok: false, error: 'Nu s-a putut contacta Gumroad (verifică conexiunea la internet).' };
  }
}
