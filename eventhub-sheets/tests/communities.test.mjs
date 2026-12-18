// Communities (housing societies taking part as teams). Same fakes and real .gs files
// as eventhub.test.mjs.
import { test, describe, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { loadScript } from './load.mjs';

const DAY = 24 * 60 * 60 * 1000;
const SLUG = 'green-impact-challenge';
const EVENT_ID = 'E-GIC2026A';
const PLEDGE = 'I pledge to segregate waste, carry a bottle and avoid plastic.';

let seq = 0;
const makeUser = (over = {}) => {
  seq += 1;
  const id = 'c' + String(seq).padStart(23, '0');
  return { _id: id, name: `Resident${seq} Sharma`, email: `r${seq}@home.test`, phone: '9876543210', referralCode: `RES${seq}-KARMA-X7K2QD`, ...over };
};

let s, profiles, tokens;
const login = (u) => { const t = `tok_${u._id}`; profiles[t] = u; tokens[u._id] = t; return t; };
const as = (u, action, extra = {}) => s.post({ action, token: tokens[u._id] || login(u), ...extra });
const ev = (field, value) => s.setCell('Events', (r) => r['Event ID'] === EVENT_ID, field, value);
const makeAdmin = (u, role = 'admin') => s.appendRaw('Admins', { Email: u.email, 'User ID': '', Role: role, Active: true });

const society = (over = {}) => ({
  name: 'DLF Park Place', type: 'residential_society', city: 'Gurugram', locality: 'Sector 54',
  address: 'Golf Course Road, Sector 54, Gurugram', households: 420, phone: '98100 12345', adult: true, ...over,
});
const create = (u, over) => as(u, 'community.create', society(over));
const join = (u, code, over = {}) => as(u, 'community.join', { code, adult: true, ...over });
const register = (u, over = {}) => as(u, 'register', {
  slug: SLUG, name: u.name, email: u.email, phone: '98765 43210', college: 'DLF Park Place', city: 'Gurugram', consent: true, ...over,
});
const verify = (admin, id) => as(admin, 'admin.community.update', { communityId: id, op: 'verify', note: 'Called the captain' });
const enroll = (u, id) => as(u, 'community.enroll', { communityId: id, slug: SLUG });

beforeEach(() => {
  profiles = {}; tokens = {};
  s = loadScript({ profiles, bookings: {} });
  s.ctx.setupEventHub();
  ev('Starts at', new Date(Date.now() - 2.5 * DAY));
  ev('Ends at', new Date(Date.now() + 4.5 * DAY));
  ev('Registration opens', new Date(Date.now() - 10 * DAY));
  ev('Registration closes', new Date(Date.now() + 2 * DAY));
  ev('Published', true);
  ev('Participation mode', 'both');
  ev('Min members to rank', 2);
});

/** A verified society with a captain, entered in the event. */
const verifiedSociety = (over = {}, joinMode = 'code') => {
  const admin = makeUser({ email: 'team@0waste.co.in' });
  makeAdmin(admin);
  const captain = makeUser();
  const c = create(captain, { joinMode, ...over }).data.community;
  verify(admin, c.id);
  enroll(captain, c.id);
  return { admin, captain, c };
};

// ===========================================================================
describe('setup', () => {
  test('adds the community tabs and columns without touching existing rows', () => {
    const hdr = (tab) => s.g.sheets.get(tab).data[0];
    assert.ok(hdr('Communities').includes('Join code'));
    assert.ok(hdr('CommunityMembers').includes('Role'));
    assert.ok(hdr('CommunityEntries').includes('Entry ID'));
    assert.ok(hdr('Events').includes('Participation mode'));
    assert.ok(hdr('Registrations').includes('Community ID'));
    assert.ok(hdr('Leaderboard').includes('Community ID'));
    s.ctx.setupEventHub();
    assert.equal(s.rows('EVENTS').length, 2);
  });

  test('events without a participation mode stay individual-only', () => {
    ev('Participation mode', '');
    const d = s.get({ action: 'events.get', slug: SLUG }).data;
    assert.equal(d.participationMode, 'individual');
    assert.equal(d.requireCommunity, false);
    const u = makeUser();
    const c = create(u).data.community;
    assert.equal(enroll(u, c.id).status, 409);
  });
});

// ===========================================================================
describe('creating a society', () => {
  test('needs a login, an 18+ confirmation and valid details', () => {
    const u = makeUser();
    assert.equal(s.post({ action: 'community.create', ...society() }).status, 401);
    assert.equal(create(u, { adult: false }).status, 400);
    assert.equal(create(u, { name: 'ab' }).status, 400);
    assert.equal(create(u, { households: 0 }).status, 400);
    assert.equal(create(u, { phone: '12345' }).status, 400);
    assert.equal(s.rows('COMMUNITIES').length, 0);
  });

  test('only housing societies at launch', () => {
    const r = create(makeUser(), { type: 'college_society' });
    assert.equal(r.status, 400);
    assert.match(r.message, /housing societies/);
  });

  test('lands as pending with the creator as captain, and is hidden from the public', () => {
    const u = makeUser();
    const r = create(u);
    assert.equal(r.ok, true, r.message);
    const c = r.data.community;
    assert.equal(c.status, 'pending');
    assert.equal(r.data.role, 'captain');
    assert.match(c.joinCode, /^[A-Z2-9]{6}$/);
    assert.equal(c.inviteUrl, `https://karmaverse.earth/c/${c.joinCode}`);
    assert.equal(c.captainPhone, '+919810012345');
    assert.equal(c.slug, 'dlf-park-place-sector-54');
    const members = s.rows('COMMUNITY_MEMBERS');
    assert.equal(members.length, 1);
    assert.equal(members[0].Role, 'captain');
    assert.equal(s.get({ action: 'community.get', slug: c.slug }).status, 404);
    assert.equal(s.get({ action: 'communities.list' }).data.total, 0);
    assert.ok(s.rows('AUDIT').some((a) => a.Action === 'community.create'));
  });

  test('a society already on KarmaVerse cannot be created twice', () => {
    create(makeUser());
    const r = create(makeUser(), { name: 'dlf park-place' });
    assert.equal(r.status, 409);
    assert.match(r.message, /invite code/);
  });

  test('one person can lead at most two societies', () => {
    const u = makeUser();
    assert.equal(create(u, { name: 'Society One' }).ok, true);
    assert.equal(create(u, { name: 'Society Two' }).ok, true);
    assert.equal(create(u, { name: 'Society Three' }).status, 409);
  });

  test('typed names can never become spreadsheet formulas', () => {
    create(makeUser(), { name: '=HYPERLINK("http://evil")', address: '+91 Evil Lane, Sector 1' });
    assert.deepEqual(s.g.formulaWrites, []);
  });
});

// ===========================================================================
describe('joining', () => {
  test('a "code" society lets members in at once; a bad code is refused', () => {
    const { c } = verifiedSociety();
    const m = makeUser();
    assert.equal(join(m, 'ZZZZZZ').status, 404);
    assert.equal(join(m, c.joinCode, { adult: false }).status, 400);
    const r = join(m, c.joinCode.toLowerCase(), { unit: 'Tower B-1204' });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.data.status, 'active');
    assert.equal(join(m, c.joinCode).data.alreadyMember, true);
    assert.equal(s.rows('COMMUNITY_MEMBERS').length, 2);
  });

  test('an "approval" society waits for the captain; co-captains can approve members', () => {
    const { captain, c } = verifiedSociety({}, 'approval');
    const helper = makeUser();
    const m = makeUser();
    assert.equal(join(helper, c.joinCode).data.status, 'pending');
    assert.equal(join(m, c.joinCode).data.status, 'pending');
    // a pending member can't act for the society
    assert.equal(as(m, 'community.members', { communityId: c.id }).status, 403);
    const list = as(captain, 'community.members', { communityId: c.id }).data.members;
    assert.deepEqual(list.map((x) => x.status), ['pending', 'pending', 'active']);
    assert.equal(as(captain, 'community.member.update', { communityId: c.id, userId: helper._id, op: 'approve' }).ok, true);
    assert.equal(as(captain, 'community.member.update', { communityId: c.id, userId: helper._id, op: 'promote' }).ok, true);
    const ok = as(helper, 'community.member.update', { communityId: c.id, userId: m._id, op: 'approve' });
    assert.equal(ok.ok, true, ok.message);
    // co-captains can't change the captain or promote people
    assert.equal(as(helper, 'community.member.update', { communityId: c.id, userId: captain._id, op: 'remove' }).status, 403);
    assert.equal(as(helper, 'community.member.update', { communityId: c.id, userId: m._id, op: 'promote' }).status, 403);
    assert.equal(s.get({ action: 'community.get', slug: c.slug }).data.members, 3);
  });

  test('someone the captain removed must be approved again, even in a "code" society', () => {
    const { captain, c } = verifiedSociety();
    const m = makeUser();
    join(m, c.joinCode);
    assert.equal(as(captain, 'community.member.update', { communityId: c.id, userId: m._id, op: 'remove' }).ok, true);
    assert.equal(join(m, c.joinCode).data.status, 'pending');
  });

  test('a captain must hand over before leaving', () => {
    const { captain, c } = verifiedSociety();
    const m = makeUser();
    join(m, c.joinCode);
    assert.equal(as(captain, 'community.leave', { communityId: c.id }).status, 409);
    assert.equal(as(captain, 'community.member.update', { communityId: c.id, userId: m._id, op: 'make_captain' }).ok, true);
    assert.equal(as(captain, 'community.leave', { communityId: c.id }).ok, true);
    const row = s.rows('COMMUNITIES')[0];
    assert.equal(row['Captain user ID'], m._id);
    assert.equal(as(m, 'community.mine').data.communities[0].role, 'captain');
  });

  test('a new invite code stops the old one working', () => {
    const { captain, c } = verifiedSociety();
    const r = as(captain, 'community.update', { communityId: c.id, regenerateCode: true });
    assert.equal(r.ok, true, r.message);
    assert.notEqual(r.data.community.joinCode, c.joinCode);
    assert.equal(join(makeUser(), c.joinCode).status, 404);
    assert.equal(join(makeUser(), r.data.community.joinCode).ok, true);
  });

  test('name and address can change only before verification', () => {
    const { captain, c } = verifiedSociety();
    assert.equal(as(captain, 'community.update', { communityId: c.id, name: 'New Name' }).status, 409);
    const u = makeUser();
    const p = create(u, { name: 'Pending Society' }).data.community;
    assert.equal(as(u, 'community.update', { communityId: p.id, name: 'Pending Society Renamed' }).ok, true);
  });
});

// ===========================================================================
describe('public pages', () => {
  test('show verified societies without private details', () => {
    const { c } = verifiedSociety();
    const list = s.get({ action: 'communities.list' }).data;
    assert.equal(list.total, 1);
    assert.deepEqual(list.cities, ['Gurugram']);
    const pub = list.communities[0];
    for (const k of ['address', 'captainPhone', 'joinCode', 'householdsCount', 'inviteUrl']) assert.equal(pub[k], undefined, k);
    assert.equal(pub.households, '200–500 homes');
    const page = s.get({ action: 'community.get', slug: c.slug }).data;
    assert.equal(page.events.length, 1);
    assert.equal(page.events[0].event.slug, SLUG);
    assert.equal(s.get({ action: 'communities.list', event: SLUG }).data.total, 1);
    assert.equal(s.get({ action: 'communities.list', city: 'delhi' }).data.total, 0);
  });

  test('rejected and suspended societies disappear, and the captain sees why', () => {
    const { admin, captain, c } = verifiedSociety();
    assert.equal(as(admin, 'admin.community.update', { communityId: c.id, op: 'suspend' }).status, 400); // note needed
    assert.equal(as(admin, 'admin.community.update', { communityId: c.id, op: 'suspend', note: 'Duplicate of another society' }).ok, true);
    assert.equal(s.get({ action: 'community.get', slug: c.slug }).status, 404);
    const mine = as(captain, 'community.mine').data.communities[0];
    assert.equal(mine.community.status, 'suspended');
    assert.equal(mine.community.statusNote, 'Duplicate of another society');
    assert.equal(join(makeUser(), c.joinCode).status, 403);
  });
});

// ===========================================================================
describe('entering events and registering', () => {
  test('only the captain or co-captains enter the society', () => {
    const { c } = verifiedSociety();
    const m = makeUser();
    join(m, c.joinCode);
    assert.equal(enroll(m, c.id).status, 403);
    assert.equal(s.rows('COMMUNITY_ENTRIES').length, 1);
  });

  test('a registration is locked to a society the person belongs to and that entered', () => {
    const { captain, c } = verifiedSociety();
    const outsider = makeUser();
    assert.equal(register(outsider, { communityId: c.id }).status, 403);

    const u = makeUser();
    const other = create(makeUser(), { name: 'Not Entered Society' }).data.community;
    join(u, other.joinCode); // "approval" by default: still pending
    assert.equal(register(u, { communityId: other.id }).status, 403);

    join(u, c.joinCode);
    const before = as(u, 'me.event', { slug: SLUG }).data;
    assert.equal(before.registered, false);
    assert.deepEqual(before.communities.map((x) => [x.name, x.entered]), [['DLF Park Place', true]]);

    const r = register(u, { communityId: c.id });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.data.registration.communityId, c.id);
    // a repeat can't switch societies
    assert.equal(register(u, { communityId: '' }).data.alreadyRegistered, true);
    assert.equal(s.rows('REGISTRATIONS')[0]['Community ID'], c.id);
    assert.equal(as(u, 'me.event', { slug: SLUG }).data.community.name, 'DLF Park Place');
    assert.ok(captain);
  });

  test('"Require community" refuses registration without a society', () => {
    ev('Participation mode', 'community');
    ev('Require community', true);
    const r = register(makeUser());
    assert.equal(r.status, 400);
    assert.match(r.message, /society/);
  });

  test('individual events refuse a society', () => {
    const { c } = verifiedSociety();
    const u = makeUser();
    join(u, c.joinCode);
    ev('Participation mode', 'individual');
    assert.equal(register(u, { communityId: c.id }).status, 400);
  });
});

// ===========================================================================
describe('society leaderboards', () => {
  test('total and average boards, minimum active members, verified societies only', () => {
    // Big society: 3 active members. Small society: 2 active members. Min to rank: 2.
    const big = verifiedSociety({ name: 'Big Towers' });
    const small = verifiedSociety({ name: 'Small Homes', locality: 'Sector 10' });
    const pending = create(makeUser(), { name: 'Unverified Greens', joinMode: 'code' }).data.community;
    const pendingCaptain = s.rows('COMMUNITIES').find((r) => r['Community ID'] === pending.id)['Captain user ID'];
    enroll({ _id: pendingCaptain }, pending.id);

    const addMembers = (c, n, points = true) => Array.from({ length: n }, () => {
      const u = makeUser();
      join(u, c.joinCode);
      assert.equal(register(u, { communityId: c.id }).ok, true);
      if (points) as(u, 'submission.create', { slug: SLUG, taskId: 'T-GIC1D', text: PLEDGE });
      return u;
    });
    const bigMembers = addMembers(big.c, 3);
    addMembers(small.c, 2);
    addMembers(pending, 3);
    addMembers(big.c, 2, false); // registered but no points: not active

    s.ctx.rebuildLeaderboards();
    const total = s.get({ action: 'leaderboard.get', slug: SLUG, scope: 'community' }).data;
    assert.equal(total.scope, 'community');
    assert.deepEqual(total.rows.map((r) => [r.name, r.points, r.activeMembers]), [['Big Towers', 30, 3], ['Small Homes', 20, 2]]);
    assert.deepEqual(Object.keys(total.rows[0]).sort(), ['activeMembers', 'city', 'locality', 'name', 'points', 'rank', 'slug']);
    const avg = s.get({ action: 'leaderboard.get', slug: SLUG, scope: 'community_avg' }).data;
    assert.deepEqual(avg.rows.map((r) => [r.name, r.points]), [['Big Towers', 10], ['Small Homes', 10]]);

    // A member's progress shows the society's rank.
    const mine = as(bigMembers[0], 'me.event', { slug: SLUG }).data.community;
    assert.equal(mine.rank, 1);
    assert.equal(mine.points, 30);
    assert.equal(mine.membersNeeded, 0);

    // The individual board is unchanged by societies.
    const people = s.get({ action: 'leaderboard.get', slug: SLUG }).data;
    assert.equal(people.total, 8);
  });

  test('a society below the minimum is not ranked, and members see how many more it needs', () => {
    ev('Min members to rank', 5);
    const { c } = verifiedSociety();
    const u = makeUser();
    join(u, c.joinCode);
    register(u, { communityId: c.id });
    as(u, 'submission.create', { slug: SLUG, taskId: 'T-GIC1D', text: PLEDGE });
    s.ctx.rebuildLeaderboards();
    assert.equal(s.get({ action: 'leaderboard.get', slug: SLUG, scope: 'community' }).data.total, 0);
    const mine = as(u, 'me.event', { slug: SLUG }).data.community;
    assert.equal(mine.rank, null);
    assert.equal(mine.activeMembers, 1);
    assert.equal(mine.membersNeeded, 4);
  });

  test('individual-only events ignore the society scopes', () => {
    ev('Participation mode', 'individual');
    assert.equal(s.get({ action: 'leaderboard.get', slug: SLUG, scope: 'community' }).data.scope, 'event');
  });
});

// ===========================================================================
describe('team actions', () => {
  test('only admins see and verify societies, with private details', () => {
    const reviewer = makeUser({ email: 'reviewer@0waste.co.in' });
    makeAdmin(reviewer, 'reviewer');
    const u = makeUser();
    const c = create(u).data.community;
    assert.equal(as(reviewer, 'admin.communities').status, 403);
    assert.equal(as(u, 'admin.community.update', { communityId: c.id, op: 'verify' }).status, 403);
    const admin = makeUser({ email: 'admin@0waste.co.in' });
    makeAdmin(admin);
    const list = as(admin, 'admin.communities', { status: 'pending' }).data;
    assert.equal(list.communities.length, 1);
    assert.equal(list.communities[0].address, 'Golf Course Road, Sector 54, Gurugram');
    assert.equal(list.totals.pending, 1);
    const v = verify(admin, c.id);
    assert.equal(v.data.community.status, 'verified');
    assert.ok(s.rows('AUDIT').some((a) => a.Action === 'community.verify'));
  });

  test('moving a registration between societies needs a reason and is audited', () => {
    const { admin, c } = verifiedSociety();
    const other = verifiedSociety({ name: 'Other Society' }).c;
    const u = makeUser();
    join(u, c.joinCode);
    register(u, { communityId: c.id });
    assert.equal(as(admin, 'admin.community.member.move', { slug: SLUG, userId: u._id, communityId: other.id }).status, 400);
    const r = as(admin, 'admin.community.member.move', { slug: SLUG, userId: u._id, communityId: other.id, reason: 'Moved house' });
    assert.equal(r.ok, true, r.message);
    assert.equal(s.rows('REGISTRATIONS')[0]['Community ID'], other.id);
    assert.ok(s.rows('AUDIT').some((a) => a.Action === 'community.member.move' && a.Note === 'Moved house'));
  });

  test('event settings for societies are saved from the admin form', () => {
    const admin = makeUser({ email: 'admin@0waste.co.in' });
    makeAdmin(admin);
    const got = as(admin, 'admin.event.get', { eventId: EVENT_ID }).data.event;
    const r = as(admin, 'admin.event.save', { event: { ...got, participationMode: 'community', communityTypes: ['residential_society'], minMembersToRank: 10, requireCommunity: true } });
    assert.equal(r.ok, true, r.message);
    const d = s.get({ action: 'events.get', slug: SLUG }).data;
    assert.equal(d.participationMode, 'community');
    assert.deepEqual(d.communityTypes, ['residential_society']);
    assert.equal(d.minMembersToRank, 10);
    assert.equal(d.requireCommunity, true);
    assert.equal(as(admin, 'admin.event.save', { event: { ...got, participationMode: 'teams' } }).status, 400);
  });
});
