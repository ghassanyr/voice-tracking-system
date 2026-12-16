import type { AppSettings } from '@/settings/settings';

/** Writes some settings to settings.json through the server route and returns all settings. */
export async function saveSettings(change: Partial<AppSettings>): Promise<AppSettings> {
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(change),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}
