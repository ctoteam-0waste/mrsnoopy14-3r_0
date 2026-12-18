import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getToken } from '../utils/tokenStore';

// EventHub runs on a Google Sheets + Apps Script backend (eventhub-sheets/). Its web
// app URL is set per build in EXPO_PUBLIC_EVENTHUB_API. Without it, every screen shows
// a clear "not connected" state instead of fake data.
export const EVENTHUB_API = (process.env.EXPO_PUBLIC_EVENTHUB_API || '').trim();
export const eventHubConfigured = () =>
  /^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(EVENTHUB_API) ||
  // Local dev server (eventhub-sheets/scripts/dev-server.mjs), development builds only.
  (__DEV__ && /^http:\/\/localhost:\d+\/exec$/.test(EVENTHUB_API));

export class EventHubError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export const isLoginError = (e: unknown) => e instanceof EventHubError && e.status === 401;

async function parse(res: Response) {
  let json: any;
  try {
    json = await res.json();
  } catch {
    throw new EventHubError('EventHub sent an unexpected reply. Please try again.', 502);
  }
  if (!json || json.ok !== true) throw new EventHubError(json?.message || 'Something went wrong. Please try again.', json?.status || 500);
  return json.data;
}

function ensureConfigured() {
  if (!eventHubConfigured()) throw new EventHubError('EventHub is not connected yet. Please check back soon.', 503);
}

async function request(init: () => Promise<Response>) {
  ensureConfigured();
  let res: Response;
  try {
    res = await init();
  } catch {
    throw new EventHubError("Couldn't reach EventHub. Check your connection and try again.", 0);
  }
  return parse(res);
}

function ehUrl(action: string, params: Record<string, string | number | undefined>) {
  const q = new URLSearchParams({ action });
  Object.entries(params).forEach(([k, v]) => { if (v !== undefined && v !== '') q.set(k, String(v)); });
  return `${EVENTHUB_API}?${q.toString()}`;
}

// ── speed ────────────────────────────────────────────────────────────────────
// Apps Script takes ~2 s to answer, and on the web the app itself takes a few seconds
// to load. Two things hide that wait:
// 1. The page starts the request for the screen it opens on before the app loads
//    (scripts/eventhub-prefetch.js writes that into the HTML); ehGet picks it up.
// 2. Public answers are kept on the device (localStorage on the web, AsyncStorage in
//    the apps), so a returning visitor sees the last data at once while fresh data
//    loads (screens read it with ehCached).
//
// AsyncStorage can only be read asynchronously, so in the apps the saved answers are
// copied into memory when this file loads; ehCached reads that copy. Screens wait for
// ehCacheReady() before their first read so a cold start still finds them.

const CACHE_PREFIX = 'eh:get:';
const CACHE_MAX_AGE_MS = 6 * 60 * 60 * 1000;
const IS_WEB = Platform.OS === 'web';

function webStore(): Storage | null {
  try {
    return IS_WEB && typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}

const appCache = new Map<string, string>();
const fresh = (raw: string) => {
  try { return Date.now() - Number(JSON.parse(raw).at) < CACHE_MAX_AGE_MS; } catch { return false; }
};
const appCacheLoaded: Promise<void> = IS_WEB ? Promise.resolve() : (async () => {
  try {
    const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(CACHE_PREFIX));
    const stale: string[] = [];
    for (const [k, v] of await AsyncStorage.multiGet(keys)) {
      if (v && fresh(v)) { if (!appCache.has(k)) appCache.set(k, v); } else stale.push(k);
    }
    if (stale.length) AsyncStorage.multiRemove(stale).catch(() => {});
  } catch { /* storage unavailable: run without a cache */ }
})();

/** Resolves once saved answers can be read with ehCached (immediately on the web). */
export const ehCacheReady = () => appCacheLoaded;

function readSaved(key: string): string | null {
  return IS_WEB ? webStore()?.getItem(key) ?? null : appCache.get(key) ?? null;
}

function remember(url: string, data: unknown) {
  const key = CACHE_PREFIX + url;
  try {
    const raw = JSON.stringify({ at: Date.now(), data });
    if (IS_WEB) { webStore()?.setItem(key, raw); return; }
    appCache.set(key, raw);
    AsyncStorage.setItem(key, raw).catch(() => {});
  } catch { /* full or blocked */ }
}

/** The last answer this device saw for a public read (up to 6 hours old), or null. */
export function ehCached<T = any>(action: string, params: Record<string, string | number | undefined> = {}): T | null {
  if (!eventHubConfigured()) return null;
  try {
    const raw = readSaved(CACHE_PREFIX + ehUrl(action, params));
    if (!raw) return null;
    const v = JSON.parse(raw);
    return v && Date.now() - Number(v.at) < CACHE_MAX_AGE_MS ? (v.data as T) : null;
  } catch {
    return null;
  }
}

function takePrefetch(url: string): Promise<any> | null {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return null;
  const box = (window as any).__ehPrefetch;
  const p = box && box[url];
  if (!p) return null;
  delete box[url];
  return p;
}

/** Public read (no login). */
export async function ehGet<T = any>(action: string, params: Record<string, string | number | undefined> = {}): Promise<T> {
  ensureConfigured();
  const url = ehUrl(action, params);
  const early = takePrefetch(url);
  if (early) {
    const json = await early.catch(() => null);
    if (json && json.ok === true) { remember(url, json.data); return json.data; }
    if (json && json.ok === false) throw new EventHubError(json.message || 'Something went wrong. Please try again.', json.status || 500);
    // The early request failed (network): ask again below.
  }
  const data = await request(() => fetch(url, { method: 'GET' }));
  remember(url, data);
  return data;
}

/**
 * Logged-in call. The login token goes in the POST body (text/plain avoids a CORS
 * preflight Apps Script can't answer) and never in a URL.
 */
export async function ehPost<T = any>(action: string, body: Record<string, any> = {}): Promise<T> {
  const token = await getToken().catch(() => null);
  if (!token || token === 'undefined' || token === 'null') throw new EventHubError('Please log in to continue.', 401);
  return request(() => fetch(EVENTHUB_API, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...body, action, token }),
  }));
}

export async function hasLogin() {
  const t = await getToken().catch(() => null);
  return !!t && t !== 'undefined' && t !== 'null';
}

// ── types ────────────────────────────────────────────────────────────────────

export type EventStatus = 'upcoming' | 'live' | 'completed';
export type RegistrationState = 'open' | 'not_yet' | 'closed' | 'full';
export type Accepts = 'text' | 'image' | 'link';

export type EventCard = {
  id: string; slug: string; title: string; category: string; summary: string; bannerUrl: string; featured: boolean;
  startAt: string; endAt: string; durationDays: number; regClosesAt: string; participants: number;
  status: EventStatus; registration: RegistrationState; fee: string; published?: boolean;
  /** Who takes part: individuals, housing societies, or both. Missing on old cached answers. */
  participationMode?: ParticipationMode;
};

export type ParticipationMode = 'individual' | 'community' | 'both';
export const takesSocieties = (e?: { participationMode?: ParticipationMode } | null) =>
  e?.participationMode === 'community' || e?.participationMode === 'both';

export type PublicTask = {
  id: string; day: number; title: string; instructions: string; accepts: Accepts[]; points: number; qualityMax: number;
  bonus: number; bonusRule: string; opensAt: string; closesAt: string; state: 'locked' | 'open' | 'closed';
};

export type EventDetail = EventCard & {
  overview: string; objectives: string[]; eligibility: string[]; rules: string[]; rewards: string[];
  faq: { q: string; a: string }[]; audience: string; regOpensAt: string | null; maxParticipants: number;
  lateSubmissions: boolean; pickupBonus: number; certificatesEnabled: boolean; maxScore: number; tasks: PublicTask[]; url: string;
  communityTypes?: string[]; minMembersToRank?: number; requireCommunity?: boolean;
};

export type MySubmission = {
  id: string; submittedAt: string; status: 'pending' | 'approved' | 'rejected'; text: string; link: string;
  hasImage: boolean; reason: string; points: number; attempt: number;
};

export type MyTask = PublicTask & { submission: MySubmission | null; canSubmit: boolean };

export type Points = { total: number; tasks: number; quality: number; bonus: number; adjustments: number };

export type CertificateState = { enabled: boolean; eligible: boolean; requirement: string; issued: boolean; certificateId: string; verifyUrl: string };

/** A society the user can register with (register form). */
export type RegisterSociety = { id: string; slug: string; name: string; locality: string; verified: boolean; entered: boolean; canEnter: boolean };

/** The user's society in one event, with its standing from the last leaderboard refresh. */
export type MySocietyInEvent = {
  id: string; slug: string; name: string; verified: boolean; rank: number | null; rankAverage: number | null;
  points: number; activeMembers: number; minMembersToRank: number; membersNeeded: number;
};

export type MyEvent =
  | { registered: false; profile: { name: string; email: string; phone: string; city: string }; communities?: RegisterSociety[] }
  | {
      registered: boolean; event: EventCard; registration: { id: string; registeredAt: string; name: string; college: string; city: string; status: string; referralCode: string; communityId?: string };
      community?: MySocietyInEvent | null;
      tasks: MyTask[]; points: Points; maxScore: number; approvedTasks: number; pendingTasks: number; totalTasks: number;
      rank: number | null; pickupBonus: { available: boolean; verified: boolean; points: number }; certificate: CertificateState;
    };

export type DashboardItem = {
  event: EventCard; registration: { registeredAt: string; college: string }; points: number; maxScore: number;
  approvedTasks: number; pendingTasks: number; totalTasks: number; rank: number | null;
  openTasks: { id: string; day: number; title: string; closesAt: string }[];
  pendingSubmissions: { day: number; title: string; submittedAt: string }[];
  rejectedSubmissions: { day: number; title: string; reason: string; canResubmit: boolean }[];
  certificate: CertificateState;
};

export type Dashboard = {
  totals: { events: number; points: number; approvedTasks: number; pendingSubmissions: number; certificates: number; overallRank: number | null };
  active: DashboardItem[]; history: DashboardItem[];
};

export type LeaderboardRow = {
  rank: number; name: string; points: number; city: string;
  college?: string; // people
  slug?: string; locality?: string; activeMembers?: number; // societies
};

export type LeaderboardScope = 'event' | 'day' | 'overall' | 'community' | 'community_avg';

export type LeaderboardPage = {
  event: { slug: string; title: string; days: number[]; participationMode?: ParticipationMode; minMembersToRank?: number } | null;
  scope: string; page: number; pageSize: number; total: number; pages: number; rows: LeaderboardRow[]; updatedAt: string;
};

// ── communities (housing societies) ──────────────────────────────────────────

export type CommunityStatus = 'pending' | 'verified' | 'rejected' | 'suspended';
export type MemberRole = 'captain' | 'co_captain' | 'member';

/** What anyone can see. */
export type Community = {
  id: string; slug: string; name: string; type: string; city: string; locality: string; households: string;
  logoUrl: string; verified: boolean; members: number; status?: CommunityStatus;
};

/** What the captain and co-captains see: adds the invite and their own details. */
export type CaptainCommunity = Community & {
  status: CommunityStatus; joinMode: 'approval' | 'code'; joinCode: string; inviteUrl: string; address: string;
  householdsCount: number; captainPhone: string; statusNote: string;
};

export type CommunityEvent = {
  event: EventCard; rank: number | null; rankAverage: number | null; points: number; activeMembers: number; minMembersToRank: number;
};

export type CommunityPage = Community & { events: CommunityEvent[]; url: string };

export type MyCommunity = {
  community: Community | CaptainCommunity; role: MemberRole; status: 'active' | 'pending'; events: CommunityEvent[]; pendingRequests?: number;
};

export type CommunityMember = { userId: string; name: string; role: MemberRole; status: 'active' | 'pending'; unit: string; joinedAt: string };

export type NewCommunity = {
  name: string; city: string; locality: string; address: string; households: number; phone: string; joinMode: 'approval' | 'code'; adult: boolean; type?: string;
};

export const isLeader = (m?: { role: MemberRole; status: string } | null) => !!m && m.status === 'active' && (m.role === 'captain' || m.role === 'co_captain');

export const COMMUNITY_TYPE_LABEL: Record<string, string> = {
  residential_society: 'Housing society', college_society: 'College club', workplace: 'Workplace', ngo: 'NGO', other: 'Community',
};

export const communityApi = {
  list: (p: { event?: string; city?: string; q?: string; page?: number } = {}) =>
    ehGet<{ communities: Community[]; total: number; page: number; pages: number; cities: string[] }>('communities.list', p),
  cachedList: () => ehCached<{ communities: Community[]; total: number; page: number; pages: number; cities: string[] }>('communities.list'),
  get: (slug: string) => ehGet<CommunityPage>('community.get', { slug }),
  cachedGet: (slug: string) => ehCached<CommunityPage>('community.get', { slug }),
  mine: () => ehPost<{ communities: MyCommunity[]; typesOpen: string[] }>('community.mine'),
  create: (c: NewCommunity) => ehPost<{ community: CaptainCommunity; role: MemberRole; status: 'active' }>('community.create', c),
  join: (code: string, unit: string) =>
    ehPost<{ community: Community; status: 'active' | 'pending'; role: MemberRole; alreadyMember: boolean }>('community.join', { code, unit, adult: true }),
  leave: (communityId: string) => ehPost<{ left: true }>('community.leave', { communityId }),
  members: (communityId: string) => ehPost<{ community: CaptainCommunity; members: CommunityMember[] }>('community.members', { communityId }),
  updateMember: (communityId: string, userId: string, op: 'approve' | 'remove' | 'promote' | 'demote' | 'make_captain') =>
    ehPost<{ member: CommunityMember }>('community.member.update', { communityId, userId, op }),
  update: (communityId: string, changes: { joinMode?: 'approval' | 'code'; regenerateCode?: boolean; households?: number; phone?: string; name?: string; locality?: string; address?: string }) =>
    ehPost<{ community: CaptainCommunity }>('community.update', { communityId, ...changes }),
  enroll: (communityId: string, slug: string) => ehPost<{ entryId: string; alreadyEntered: boolean }>('community.enroll', { communityId, slug }),
};

// ── API ──────────────────────────────────────────────────────────────────────

export const eventHub = {
  list: () => ehGet<{ events: EventCard[]; categories: string[] }>('events.list'),
  cachedList: () => ehCached<{ events: EventCard[]; categories: string[] }>('events.list'),
  get: (slug: string) => ehGet<EventDetail>('events.get', { slug }),
  cachedGet: (slug: string) => ehCached<EventDetail>('events.get', { slug }),
  leaderboard: (slug: string, scope: LeaderboardScope, day?: number, page = 1) =>
    ehGet<LeaderboardPage>('leaderboard.get', { slug: scope === 'overall' ? 'overall' : slug, scope: scope === 'overall' ? 'event' : scope, day, page, pageSize: 20 }),
  verify: (id: string) => ehGet<{ certificateId: string; valid: boolean; revoked: boolean; name: string; eventTitle: string; eventSlug: string; completion: string; issuedAt: string }>('certificate.verify', { id }),
  me: (slug: string) => ehPost<MyEvent>('me.event', { slug }),
  dashboard: () => ehPost<Dashboard>('me.dashboard'),
  register: (slug: string, form: { name: string; email: string; phone: string; college: string; city: string; referralCode?: string; consent: boolean; source?: string; communityId?: string }) =>
    ehPost<{ alreadyRegistered: boolean; emailQueued?: boolean; registration: { id: string } }>('register', { slug, ...form }),
  submit: (slug: string, taskId: string, data: { text?: string; link?: string; imageBase64?: string }) =>
    ehPost<{ submission: MySubmission; pickupBonus?: { verified: boolean; points: number; message?: string } }>('submission.create', { slug, taskId, ...data }),
  verifyPickup: (slug: string) => ehPost<{ verified: boolean; points: number; message?: string; already?: boolean }>('pickup.verify', { slug }),
  certificate: (slug: string) => ehPost<{ certificateId: string; verifyUrl: string; fileName: string; pdfBase64: string }>('certificate.download', { slug }),
};

// ── admin ────────────────────────────────────────────────────────────────────
// Every admin action is checked on the server against the Admins tab of the sheet;
// hiding a button here is only a convenience.

export type AdminEvent = {
  id: string; slug: string; title: string; category: string; published: boolean; featured: boolean; summary: string; bannerUrl: string;
  overview: string; objectives: string[]; eligibility: string[]; rules: string[]; rewards: string[]; faq: { q: string; a: string }[];
  audience: string; fee: string; startAt: string; endAt: string; regOpensAt: string | null; regClosesAt: string | null;
  maxParticipants: number; lateSubmissions: boolean; pickupBonus: number; certificatesEnabled: boolean; certificateRule: string;
  participationMode?: ParticipationMode; communityTypes?: string[]; minMembersToRank?: number; requireCommunity?: boolean;
};

export type AdminCommunity = CaptainCommunity & {
  captainUserId: string; captainName: string; verifiedBy: string; verifiedAt: string | null; verificationNote: string;
  createdAt: string | null; pendingRequests: number; events: number;
};

export type AdminTask = {
  id?: string; eventId: string; day: number; title: string; instructions: string; accepts: Accepts[]; points: number; qualityMax: number;
  autoApprove: boolean; allowResubmit: boolean; opensAt: string | null; closesAt: string | null; bonusRule: string; active: boolean;
};

export type QueueItem = {
  id: string; submittedAt: string; day: number; taskTitle: string; qualityMax: number; points: number; name: string; college: string;
  text: string; link: string; linkType: string; fileUrl: string; thumbnail: string; status: string; quality: number | null; reason: string; attempt: number;
};

export type Participant = {
  registrationId: string; userId: string; registeredAt: string; name: string; email: string; phone: string; college: string; city: string;
  referredByCode: string; status: string; certificateOverride: string; points: number;
};

export type Analytics = {
  event: { id: string; title: string; status: EventStatus };
  totals: { registrations: number; activeParticipants: number; submissions: number; pending: number; approved: number; rejected: number;
    approvalRate: number | null; completionRate: number | null; completedAllTasks: number; metCertificateRule: number; referredRegistrations: number };
  dailyRegistrations: { date: string; count: number }[];
  taskCompletion: { day: number; title: string; submitted: number; approved: number; rejected: number; pending: number }[];
  colleges: { college: string; registrations: number; active: number }[];
  referrals: { referrer: string; code: string; registrations: number; active: number }[];
};

export const eventHubAdmin = {
  communities: (status = '', q = '') => ehPost<{ communities: AdminCommunity[]; totals: Partial<Record<CommunityStatus, number>> }>('admin.communities', { status, q }),
  updateCommunity: (communityId: string, op: 'verify' | 'reject' | 'suspend' | 'reopen', note: string) =>
    ehPost<{ community: AdminCommunity }>('admin.community.update', { communityId, op, note }),
  moveRegistration: (slug: string, userId: string, communityId: string, reason: string) =>
    ehPost<{ userId: string; from: string; to: string }>('admin.community.member.move', { slug, userId, communityId, reason }),
  me: () => ehPost<{ role: 'reviewer' | 'admin' | 'owner'; name: string; email: string }>('admin.me'),
  events: () => ehPost<{ events: (EventCard & { published: boolean })[]; categories: string[] }>('admin.events'),
  event: (eventId: string) => ehPost<{ event: AdminEvent; tasks: AdminTask[]; maxScore: number }>('admin.event.get', { eventId }),
  saveEvent: (event: Partial<AdminEvent>) => ehPost<{ event: AdminEvent; tasks: AdminTask[]; maxScore: number }>('admin.event.save', { event }),
  publish: (eventId: string, published: boolean) => ehPost('admin.event.publish', { eventId, published }),
  saveTask: (task: AdminTask) => ehPost<{ taskId: string; tasks: AdminTask[]; maxScore: number }>('admin.task.save', { task }),
  saveCategories: (categories: string[]) => ehPost<{ categories: string[] }>('admin.categories.save', { categories }),
  uploadBanner: (imageBase64: string) => ehPost<{ url: string }>('admin.banner.upload', { imageBase64 }),
  queue: (eventId: string, status: string, day: number, page: number) => ehPost<{ total: number; page: number; pages: number; rows: QueueItem[] }>('admin.queue', { eventId, status, day: day || undefined, page }),
  review: (submissionId: string, decision: 'approved' | 'rejected' | 'pending', quality?: number, reason?: string) => ehPost('admin.review', { submissionId, decision, quality, reason }),
  bulkApprove: (submissionIds: string[]) => ehPost<{ approved: number; failed: { id: string; message: string }[] }>('admin.review.bulk', { submissionIds }),
  participants: (eventId: string, q: string, page: number) => ehPost<{ total: number; page: number; pages: number; rows: Participant[] }>('admin.participants', { eventId, q, page }),
  updateParticipant: (eventId: string, userId: string, changes: { status?: string; certificateOverride?: string }) => ehPost<Participant>('admin.participant.update', { eventId, userId, ...changes }),
  exportCsv: (eventId: string, kind: 'registrations' | 'submissions') => ehPost<{ fileName: string; csv: string; rows: number }>('admin.export', { eventId, kind }),
  adjust: (eventId: string, userId: string, points: number, reason: string) => ehPost<{ total: number }>('admin.points.adjust', { eventId, userId, points, reason }),
  ledger: (eventId: string, userId: string) => ehPost<{ total: number; rows: { at: string; source: string; points: number; day: number | string; reason: string; by: string }[] }>('admin.ledger', { eventId, userId }),
  rebuildLeaderboard: () => ehPost<{ scopes: number }>('admin.leaderboard.rebuild'),
  issueCertificates: (eventId: string) => ehPost<{ issued: number; notEligible: number; remaining: number; alreadyIssued: number }>('admin.certificates.issue', { eventId }),
  revokeCertificate: (certificateId: string, reason: string) => ehPost('admin.certificate.revoke', { certificateId, reason }),
  analytics: (eventId: string) => ehPost<Analytics>('admin.analytics', { eventId }),
  audit: () => ehPost<{ at: string; by: string; action: string; entity: string; entityId: string; note: string }[]>('admin.audit'),
};

// ── files (web) ──────────────────────────────────────────────────────────────

/** Opens the browser's file picker for one image. Resolves null if cancelled. */
export function pickImageFile(): Promise<File | null> {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'image/jpeg,image/png,image/webp';
    input.onchange = () => resolve(input.files && input.files[0] ? input.files[0] : null);
    input.click();
  });
}

/**
 * Shrinks a photo in the browser to at most 1600px on its longest side and re-encodes
 * it as JPEG (about 0.3–0.6 MB), so uploads are quick and Drive storage stays small.
 * Returns base64 without the data: prefix, plus a preview URL.
 */
export async function compressImage(file: File, maxSide = 1600): Promise<{ base64: string; previewUrl: string; bytes: number }> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new EventHubError('Choose a JPG, PNG or WEBP photo.', 400);
  if (file.size > 25 * 1024 * 1024) throw new EventHubError('That photo is too large. Choose one under 25 MB.', 400);
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new window.Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new EventHubError('That file could not be opened as a photo.', 400));
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new EventHubError('Your browser could not prepare the photo.', 400);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    let quality = 0.82;
    let dataUrl = canvas.toDataURL('image/jpeg', quality);
    while (dataUrl.length * 0.75 > 1.5 * 1024 * 1024 && quality > 0.5) {
      quality -= 0.12;
      dataUrl = canvas.toDataURL('image/jpeg', quality);
    }
    const base64 = dataUrl.split(',')[1] || '';
    return { base64, previewUrl: dataUrl, bytes: Math.round(base64.length * 0.75) };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Saves a file the backend returned as base64 (certificate PDFs, CSV exports). Web only. */
export function downloadBase64(fileName: string, mime: string, base64: string): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return downloadBlob(fileName, new Blob([bytes], { type: mime }));
}

export function downloadText(fileName: string, mime: string, text: string): boolean {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  return downloadBlob(fileName, new Blob([text], { type: mime }));
}

function downloadBlob(fileName: string, blob: Blob) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

// ── formatting ───────────────────────────────────────────────────────────────

const IST: Intl.DateTimeFormatOptions = { timeZone: 'Asia/Kolkata' };

export function fmtDate(iso?: string | null, withTime = false) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', { ...IST, day: 'numeric', month: 'short', year: 'numeric', ...(withTime ? { hour: 'numeric', minute: '2-digit' } : {}) });
}

export function fmtRange(start: string, end: string) {
  const a = new Date(start);
  const b = new Date(end);
  const sameYear = a.getFullYear() === b.getFullYear();
  const left = a.toLocaleDateString('en-IN', { ...IST, day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) });
  return `${left} – ${fmtDate(end)}`;
}

export const STATUS_LABEL: Record<EventStatus, string> = { live: 'Live now', upcoming: 'Upcoming', completed: 'Completed' };
