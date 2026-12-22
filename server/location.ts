import { Request } from 'express';
import { SurveyLocation } from '../shared/survey.js';

function isPrivateOrLocalIp(ip: string): boolean {
  const cleaned = ip.replace(/^::ffff:/, '').trim();
  if (!cleaned) return true;
  if (cleaned === '127.0.0.1' || cleaned === '::1' || cleaned === 'localhost') return true;
  if (cleaned.startsWith('10.') || cleaned.startsWith('192.168.')) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(cleaned)) return true;
  if (cleaned.startsWith('fc') || cleaned.startsWith('fd') || cleaned.startsWith('fe80:')) return true;
  return false;
}

function extractTransientClientIp(req: Request): string | null {
  const forwarded = req.headers['x-forwarded-for'];
  const firstForwarded =
    typeof forwarded === 'string'
      ? forwarded.split(',')[0]?.trim()
      : Array.isArray(forwarded)
        ? forwarded[0]?.split(',')[0]?.trim()
        : undefined;

  const candidate = firstForwarded || req.ip || req.socket.remoteAddress || '';
  const normalized = candidate.replace(/^::ffff:/, '').trim();
  if (!normalized || isPrivateOrLocalIp(normalized)) {
    return null;
  }
  return normalized;
}

async function fetchJsonWithTimeout(url: string, headers: Record<string, string> = {}, timeoutMs = 5000): Promise<any> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers,
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

export async function reverseGeocodeCity(lat: number, lon: number): Promise<SurveyLocation> {
  // Coordinates are used transiently only to resolve city/state/country and never stored or logged.
  try {
    const bdcUrl = `https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${encodeURIComponent(
      lat
    )}&longitude=${encodeURIComponent(lon)}&localityLanguage=en`;
    const data = await fetchJsonWithTimeout(bdcUrl);
    const city = String(data?.city || data?.locality || '').trim();
    const state = String(data?.principalSubdivision || '').trim();
    const country = String(data?.countryName || '').trim();
    if (city || state || country) {
      return { city, state, country, source: 'GPS' };
    }
  } catch {
    // Fallback to OpenStreetMap Nominatim at city zoom level
  }

  try {
    const nomUrl = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${encodeURIComponent(
      lat
    )}&lon=${encodeURIComponent(lon)}&zoom=10&addressdetails=1`;
    const data = await fetchJsonWithTimeout(nomUrl, {
      'User-Agent': 'CeilingFanSurveyApp/1.0 (city-level-only)',
      'Accept-Language': 'en',
    });
    const addr = data?.address || {};
    const city = String(
      addr.city || addr.town || addr.village || addr.municipality || addr.state_district || addr.county || ''
    ).trim();
    const state = String(addr.state || '').trim();
    const country = String(addr.country || '').trim();
    if (city || state || country) {
      return { city, state, country, source: 'GPS' };
    }
  } catch {
    // Ignore errors so form submission is never blocked
  }

  return { city: '', state: '', country: '', source: null };
}

export async function detectCityFromIp(req: Request): Promise<SurveyLocation> {
  // Transiently inspect client IP only if public; never persist or log the IP address.
  const clientIp = extractTransientClientIp(req);

  // Provider 1: ipwho.is
  try {
    const url = clientIp ? `https://ipwho.is/${encodeURIComponent(clientIp)}` : 'https://ipwho.is/';
    const data = await fetchJsonWithTimeout(url);
    if (data && data.success !== false) {
      const city = String(data.city || '').trim();
      const state = String(data.region || '').trim();
      const country = String(data.country || '').trim();
      if (city || state || country) {
        return { city, state, country, source: 'IP' };
      }
    }
  } catch {
    // Try secondary provider
  }

  // Provider 2: ipapi.co
  try {
    const url = clientIp ? `https://ipapi.co/${encodeURIComponent(clientIp)}/json/` : 'https://ipapi.co/json/';
    const data = await fetchJsonWithTimeout(url, {
      'User-Agent': 'CeilingFanSurveyApp/1.0',
    });
    if (data && !data.error) {
      const city = String(data.city || '').trim();
      const state = String(data.region || '').trim();
      const country = String(data.country_name || data.country || '').trim();
      if (city || state || country) {
        return { city, state, country, source: 'IP' };
      }
    }
  } catch {
    // Try tertiary provider
  }

  // Provider 3: ipinfo.io
  try {
    const url = clientIp ? `https://ipinfo.io/${encodeURIComponent(clientIp)}/json` : 'https://ipinfo.io/json';
    const data = await fetchJsonWithTimeout(url);
    const city = String(data?.city || '').trim();
    const state = String(data?.region || '').trim();
    const country = String(data?.country || '').trim();
    if (city || state || country) {
      return { city, state, country, source: 'IP' };
    }
  } catch {
    // All IP providers unavailable
  }

  return { city: '', state: '', country: '', source: null };
}
