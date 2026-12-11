import type { SiteEntry } from './api';

export interface PropertyList {
  usable: SiteEntry[];
  hidden: { siteUrl: string; reason: string }[];
}

/**
 * Rules agreed for v1:
 *  - unverified properties and platform (sc-creator-profile:) properties are skipped
 *  - when a domain property exists, URL-prefix properties inside that domain are skipped
 */
export function dedupeProperties(entries: SiteEntry[]): PropertyList {
  const hidden: PropertyList['hidden'] = [];
  const candidates: SiteEntry[] = [];
  for (const e of entries) {
    if (e.permissionLevel === 'siteUnverifiedUser') hidden.push({ siteUrl: e.siteUrl, reason: 'unverified' });
    else if (e.siteUrl.startsWith('sc-creator-profile:')) hidden.push({ siteUrl: e.siteUrl, reason: 'platform property (later)' });
    else candidates.push(e);
  }
  const domains = candidates.filter((e) => e.siteUrl.startsWith('sc-domain:')).map((e) => e.siteUrl.slice(10));
  const covering = (e: SiteEntry): string | null => {
    if (e.siteUrl.startsWith('sc-domain:')) return null;
    let host: string;
    try {
      host = new URL(e.siteUrl).hostname;
    } catch {
      return null;
    }
    return domains.find((d) => host === d || host.endsWith('.' + d)) ?? null;
  };
  const usable: SiteEntry[] = [];
  for (const e of candidates) {
    const d = covering(e);
    if (d) hidden.push({ siteUrl: e.siteUrl, reason: 'covered by sc-domain:' + d });
    else usable.push(e);
  }
  usable.sort((a, b) => label(a.siteUrl).localeCompare(label(b.siteUrl)));
  return { usable, hidden };
}

export const label = (siteUrl: string) =>
  siteUrl.startsWith('sc-domain:') ? siteUrl.slice(10) + ' (domain)' : siteUrl.replace(/^https?:\/\//, '');
