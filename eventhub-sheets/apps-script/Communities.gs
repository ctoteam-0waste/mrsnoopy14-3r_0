/**
 * Communities: housing societies (later also college clubs, offices and NGOs) that
 * take part in events as a team. Spec: docs/eventhub-communities-architecture.md.
 *
 *   Community        a group that exists across events (Communities tab)
 *   Captain          created it, or was made captain. Approves members, enters events.
 *   Co-captain       helps the captain: approves and removes members, enters events.
 *   Member           joined with the invite code (and was approved, in "approval" mode)
 *   Entry            a community taking part in one event (CommunityEntries tab)
 *
 * Main rule: a person can belong to several communities, but each event registration
 * is locked to one community (Registrations › Community ID). Only an admin can move it.
 *
 * New communities start "pending". They can enter events and collect points, but only
 * "verified" communities appear on public pages and society leaderboards.
 */

// ------------------------------------------------------------------ reading

function communityFromRow_(r) {
  var status = plain_(r['Status']).trim().toLowerCase();
  return {
    id: plain_(r['Community ID']),
    slug: plain_(r['Slug']).trim().toLowerCase(),
    name: plain_(r['Name']),
    type: plain_(r['Type']).trim() || 'residential_society',
    city: plain_(r['City']),
    locality: plain_(r['Locality']),
    address: plain_(r['Address']),
    households: num_(r['Households'], 0),
    captainUserId: plain_(r['Captain user ID']),
    captainName: plain_(r['Captain name']),
    captainPhone: plain_(r['Captain phone']),
    joinMode: plain_(r['Join mode']).trim().toLowerCase() === 'code' ? 'code' : 'approval',
    joinCode: plain_(r['Join code']).trim().toUpperCase(),
    status: CONFIG.COMMUNITY_STATUSES.indexOf(status) === -1 ? 'pending' : status,
    verifiedBy: plain_(r['Verified by']),
    verifiedAt: iso_(r['Verified at']),
    verificationNote: plain_(r['Verification note']),
    logoUrl: plain_(r['Logo URL']),
    createdAt: iso_(r['Created at']),
    _row: r._row,
  };
}

/** Every community (private fields included: never return this list as it is). Cached. */
function allCommunities_() {
  var hit = cacheGetJson_('communities');
  if (hit) return hit;
  var list = readRows_(TABS.COMMUNITIES).map(communityFromRow_).filter(function (c) { return c.id && c.slug && c.name; });
  cachePutJson_('communities', list, CONFIG.EVENTS_CACHE_SECONDS);
  return list;
}

function communityById_(id) {
  var c = allCommunities_().filter(function (x) { return x.id === String(id || '').trim(); })[0];
  if (!c) throw httpError_(404, 'We could not find that society.');
  return c;
}

/** Verified community by slug for public pages. 404 for pending, rejected and suspended ones. */
function communityBySlug_(slug) {
  var s = String(slug || '').trim().toLowerCase();
  var c = allCommunities_().filter(function (x) { return x.slug === s; })[0];
  if (!c || c.status !== 'verified') throw httpError_(404, 'We could not find that society.');
  return c;
}

/** Active members per community ID. Cached. */
function memberCounts_() {
  var hit = cacheGetJson_('memcounts');
  if (hit) return hit;
  var ids = columnValues_(TABS.COMMUNITY_MEMBERS, 'Community ID');
  var statuses = columnValues_(TABS.COMMUNITY_MEMBERS, 'Status');
  var out = {};
  ids.forEach(function (id, i) {
    var k = plain_(id);
    if (k && plain_(statuses[i]) === 'active') out[k] = (out[k] || 0) + 1;
  });
  cachePutJson_('memcounts', out, CONFIG.EVENTS_CACHE_SECONDS);
  return out;
}

/** Active community entries, as { eventId, communityId, entryId }. Cached. */
function allEntries_() {
  var hit = cacheGetJson_('entries');
  if (hit) return hit;
  var list = readRows_(TABS.COMMUNITY_ENTRIES)
    .filter(function (r) { return plain_(r['Status']) === 'active'; })
    .map(function (r) { return { eventId: plain_(r['Event ID']), communityId: plain_(r['Community ID']), entryId: plain_(r['Entry ID']) }; });
  cachePutJson_('entries', list, CONFIG.EVENTS_CACHE_SECONDS);
  return list;
}

function entryOf_(eventId, communityId) {
  return allEntries_().filter(function (e) { return e.eventId === eventId && e.communityId === communityId; })[0] || null;
}

function membershipOf_(communityId, userId) {
  return rowsWhere_(TABS.COMMUNITY_MEMBERS, 'User ID', userId).filter(function (r) {
    return plain_(r['Community ID']) === communityId;
  })[0] || null;
}

function clearCommunityCaches_() {
  CacheService.getScriptCache().removeAll(['communities', 'memcounts', 'entries']);
  bumpPublicCache_();
}

// ------------------------------------------------------------------ views

/** Households as a range: the exact number the captain claimed stays with the team. */
function householdsRange_(n) {
  if (!n) return '';
  if (n < 50) return 'Under 50 homes';
  if (n < 200) return '50–200 homes';
  if (n < 500) return '200–500 homes';
  if (n < 1000) return '500–1,000 homes';
  return '1,000+ homes';
}

/** Safe for anyone: no address, phone, join code or member names. */
function publicCommunity_(c, counts) {
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    type: c.type,
    city: c.city,
    locality: c.locality,
    households: householdsRange_(c.households),
    logoUrl: c.logoUrl,
    verified: c.status === 'verified',
    members: (counts || memberCounts_())[c.id] || 0,
  };
}

/** For the captain and co-captains: adds the invite code, join mode, status and their own contact details. */
function captainCommunity_(c, counts) {
  var v = publicCommunity_(c, counts);
  v.status = c.status;
  v.joinMode = c.joinMode;
  v.joinCode = c.joinCode;
  v.inviteUrl = siteUrl_() + '/c/' + c.joinCode;
  v.address = c.address;
  v.householdsCount = c.households;
  v.captainPhone = c.captainPhone;
  // The team's note is shown to the captain only when it explains a refusal.
  v.statusNote = c.status === 'rejected' || c.status === 'suspended' ? c.verificationNote : '';
  return v;
}

function memberView_(r) {
  return {
    userId: plain_(r['User ID']),
    name: plain_(r['Name']),
    role: plain_(r['Role']) || 'member',
    status: plain_(r['Status']),
    unit: plain_(r['Unit']),
    joinedAt: iso_(r['Joined at']),
  };
}

// ------------------------------------------------------------------ helpers

function slugify_(s) {
  return String(s || '').toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '');
}

/** "DLF Park Place" and "dlf park-place" are the same society. */
function sameName_(a) {
  return String(a || '').toLowerCase().replace(/[^a-z0-9]/g, '');
}

function uniqueSlug_(base) {
  var taken = {};
  allCommunities_().forEach(function (c) { taken[c.slug] = true; });
  var slug = base || 'society';
  while (taken[slug]) slug = (base || 'society') + '-' + shortId_('', 4).toLowerCase();
  return slug;
}

function newJoinCode_() {
  var taken = {};
  allCommunities_().forEach(function (c) { taken[c.joinCode] = true; });
  var code;
  do { code = shortId_('', 6); } while (taken[code]);
  return code;
}

function requireAdult_(p) {
  // DPDP Act 2023: no child accounts in v1. Children's activities go through a parent's account.
  if (p.adult !== true) throw httpError_(400, 'Please confirm that you are 18 or older. Children can take part through a parent\'s account.');
}

/** The caller's active membership, which must be captain (or co-captain when allowCo). */
function requireCaptain_(c, user, allowCo) {
  var m = membershipOf_(c.id, user.id);
  var role = m ? plain_(m['Role']) : '';
  var ok = m && plain_(m['Status']) === 'active' && (role === 'captain' || (allowCo && role === 'co_captain'));
  if (!ok) throw httpError_(403, allowCo ? 'Only the society\'s captain or co-captains can do this.' : 'Only the society\'s captain can do this.');
  return m;
}

function requireUsable_(c) {
  if (c.status === 'rejected') throw httpError_(403, 'This society was not approved by the KarmaVerse team.');
  if (c.status === 'suspended') throw httpError_(403, 'This society is suspended. Contact the KarmaVerse team.');
}

function memberRowsOf_(communityId) {
  return rowsWhere_(TABS.COMMUNITY_MEMBERS, 'Community ID', communityId);
}

function setMember_(row, changes, by) {
  changes['Updated at'] = new Date();
  if (by) changes['Approved by'] = by;
  updateCells_(TABS.COMMUNITY_MEMBERS, row._row, changes);
  Object.keys(changes).forEach(function (k) { row[k] = changes[k]; });
}

// ------------------------------------------------------------------ public

/** GET communities.list ?event=<slug> &city= &type= &q= &page= : verified societies only. */
function apiCommunitiesList_(p) {
  var counts = memberCounts_();
  var ev = p.event ? eventBySlug_(p.event) : null;
  var city = String(p.city || '').trim().toLowerCase();
  var type = String(p.type || '').trim();
  var q = String(p.q || '').trim().toLowerCase().slice(0, 80);
  var entered = {};
  if (ev) allEntries_().forEach(function (e) { if (e.eventId === ev.id) entered[e.communityId] = true; });
  var list = allCommunities_().filter(function (c) {
    if (c.status !== 'verified') return false;
    if (ev && !entered[c.id]) return false;
    if (city && c.city.toLowerCase() !== city) return false;
    if (type && c.type !== type) return false;
    if (q && (c.name + ' ' + c.locality + ' ' + c.city).toLowerCase().indexOf(q) === -1) return false;
    return true;
  }).map(function (c) { return publicCommunity_(c, counts); });
  list.sort(function (a, b) { return b.members - a.members || (a.name < b.name ? -1 : 1); });
  var pageSize = 20;
  var page = Math.max(1, Math.floor(num_(p.page, 1)));
  return {
    communities: list.slice((page - 1) * pageSize, page * pageSize),
    total: list.length,
    page: page,
    pages: Math.max(1, Math.ceil(list.length / pageSize)),
    cities: uniqueCities_(),
  };
}

function uniqueCities_() {
  var seen = {};
  allCommunities_().forEach(function (c) { if (c.status === 'verified' && c.city) seen[c.city] = true; });
  return Object.keys(seen).sort();
}

/** A society's standing in each event it entered, from the last leaderboard rebuild. */
function communityEventStats_(communityId) {
  var out = {};
  rowsWhere_(TABS.LEADERBOARD, 'Community ID', communityId).forEach(function (r) {
    var evId = plain_(r['Event ID']);
    var o = out[evId] || (out[evId] = { rank: null, rankAverage: null, points: 0, average: 0, activeMembers: 0 });
    var scope = plain_(r['Scope']);
    if (scope === 'community') { o.rank = num_(r['Rank'], null); o.points = num_(r['Points'], 0); }
    else if (scope === 'community_avg') { o.rankAverage = num_(r['Rank'], null); o.average = num_(r['Points'], 0); }
    else if (scope === 'community_stats') { o.points = num_(r['Points'], 0); o.activeMembers = num_(r['Active members'], 0); }
  });
  return out;
}

function communityEvents_(c, now) {
  var stats = communityEventStats_(c.id);
  var events = allEvents_();
  var counts = registrationCounts_();
  return allEntries_().filter(function (e) { return e.communityId === c.id; }).map(function (e) {
    var ev = events.filter(function (x) { return x.id === e.eventId; })[0];
    if (!ev || !ev.published) return null;
    var s = stats[ev.id] || { rank: null, rankAverage: null, points: 0, average: 0, activeMembers: 0 };
    return {
      event: eventCard_(ev, counts, now),
      rank: s.rank,
      rankAverage: s.rankAverage,
      points: s.points,
      activeMembers: s.activeMembers,
      minMembersToRank: ev.minMembersToRank,
    };
  }).filter(Boolean).sort(function (a, b) { return new Date(b.event.startAt) - new Date(a.event.startAt); });
}

/** GET community.get ?slug= : public profile, member count and its events. */
function apiCommunityGet_(p) {
  var c = communityBySlug_(p.slug);
  var out = publicCommunity_(c);
  out.events = communityEvents_(c, new Date());
  out.url = siteUrl_() + '/communities/' + c.slug;
  return out;
}

// ------------------------------------------------------------------ logged in

/**
 * POST community.create { name, type, city, locality, address, households, phone, joinMode?, adult }
 * Lands as "pending" until the team verifies it. The creator becomes its captain.
 */
function apiCommunityCreate_(p, user) {
  requireAdult_(p);
  var type = String(p.type || 'residential_society').trim();
  if (CONFIG.COMMUNITY_TYPES.indexOf(type) === -1) throw httpError_(400, 'Choose what kind of community this is.');
  if (CONFIG.COMMUNITY_TYPES_OPEN.indexOf(type) === -1) throw httpError_(400, 'Right now only housing societies and RWAs can join. Other groups are coming soon.');
  var name = str_(p.name, 'Society name', 3, 80);
  var city = str_(p.city, 'City', 2, 60);
  var locality = str_(p.locality, 'Locality or sector', 2, 80);
  var address = str_(p.address, 'Address', 5, 200);
  var households = Math.floor(num_(p.households, 0));
  if (households < 1 || households > 20000) throw httpError_(400, 'Number of homes must be between 1 and 20,000.');
  var phone = normalisePhone_(p.phone);
  var joinMode = String(p.joinMode || 'approval') === 'code' ? 'code' : 'approval';
  var by = actorOf_(user);

  var c = withLock_(function () {
    var all = allCommunities_();
    var mine = all.filter(function (x) {
      return x.captainUserId === user.id && (x.status === 'pending' || x.status === 'verified');
    });
    if (mine.length >= CONFIG.COMMUNITIES_CREATED_MAX) {
      throw httpError_(409, 'You already lead ' + mine.length + ' societies. Ask the KarmaVerse team if you need another.');
    }
    var dup = all.filter(function (x) {
      return x.status !== 'rejected' && sameName_(x.name) === sameName_(name) && x.city.toLowerCase() === city.toLowerCase();
    })[0];
    if (dup) {
      throw httpError_(409, dup.name + (dup.locality ? ', ' + dup.locality : '') + ' is already on KarmaVerse. Ask its captain for the invite code to join it.');
    }
    var row = {
      'Created at': new Date(),
      'Community ID': shortId_('CM-', 8),
      'Slug': uniqueSlug_(slugify_(name + ' ' + locality)),
      'Name': name,
      'Type': type,
      'City': city,
      'Locality': locality,
      'Address': address,
      'Households': households,
      'Captain user ID': user.id,
      'Captain name': user.name || name,
      'Captain phone': phone,
      'Join mode': joinMode,
      'Join code': newJoinCode_(),
      'Status': 'pending',
      'Updated at': new Date(),
    };
    appendRow_(TABS.COMMUNITIES, row);
    appendRow_(TABS.COMMUNITY_MEMBERS, {
      'Joined at': new Date(),
      'Community ID': row['Community ID'],
      'User ID': user.id,
      'Name': user.name || 'Captain',
      'Role': 'captain',
      'Status': 'active',
      'Updated at': new Date(),
    });
    audit_(by, 'community.create', 'community', row['Community ID'], null, { name: name, city: city, locality: locality, type: type });
    clearCommunityCaches_();
    return communityById_(row['Community ID']);
  });
  return { community: captainCommunity_(c), role: 'captain', status: 'active' };
}

/**
 * POST community.join { code, unit?, adult }
 * "code" societies let members in at once; "approval" societies (the default) put
 * them on the captain's request list.
 */
function apiCommunityJoin_(p, user) {
  requireAdult_(p);
  var code = String(p.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length !== 6) throw httpError_(400, 'Invite codes have 6 letters and numbers.');
  var unit = str_(p.unit, 'Flat or tower', 0, 40);
  var by = actorOf_(user);
  return withLock_(function () {
    var c = allCommunities_().filter(function (x) { return x.joinCode === code; })[0];
    if (!c) throw httpError_(404, 'That invite code doesn\'t match any society. Check it with your captain.');
    requireUsable_(c);
    var view = publicCommunity_(c);
    var m = membershipOf_(c.id, user.id);
    var status;
    if (m) {
      var cur = plain_(m['Status']);
      if (cur === 'active' || cur === 'pending') return { community: view, status: cur, role: plain_(m['Role']), alreadyMember: true };
      // Someone the captain removed asks again: the captain decides, whatever the join mode.
      status = cur === 'removed' || c.joinMode === 'approval' ? 'pending' : 'active';
      setMember_(m, { 'Status': status, 'Role': 'member', 'Unit': unit, 'Name': user.name || plain_(m['Name']) });
    } else {
      if ((memberCounts_()[c.id] || 0) >= CONFIG.COMMUNITY_MEMBERS_MAX) throw httpError_(409, 'This society is full.');
      status = c.joinMode === 'code' ? 'active' : 'pending';
      appendRow_(TABS.COMMUNITY_MEMBERS, {
        'Joined at': new Date(),
        'Community ID': c.id,
        'User ID': user.id,
        'Name': user.name || 'Member',
        'Role': 'member',
        'Status': status,
        'Unit': unit,
        'Updated at': new Date(),
      });
    }
    audit_(by, 'community.join', 'community', c.id, null, { userId: user.id, status: status });
    clearCommunityCaches_();
    return { community: view, status: status, role: 'member', alreadyMember: false };
  });
}

/** POST community.leave { communityId }. A captain must hand over first. */
function apiCommunityLeave_(p, user) {
  var c = communityById_(p.communityId);
  return withLock_(function () {
    var m = membershipOf_(c.id, user.id);
    if (!m || ['active', 'pending'].indexOf(plain_(m['Status'])) === -1) throw httpError_(404, 'You are not a member of this society.');
    if (plain_(m['Role']) === 'captain') throw httpError_(409, 'Make another member captain before you leave.');
    setMember_(m, { 'Status': 'left', 'Role': 'member' });
    audit_(actorOf_(user), 'community.leave', 'community', c.id, null, { userId: user.id });
    clearCommunityCaches_();
    return { left: true };
  });
}

/** POST community.mine : every society the user belongs to or asked to join. */
function apiCommunityMine_(p, user) {
  var counts = memberCounts_();
  var now = new Date();
  var all = allCommunities_();
  var items = rowsWhere_(TABS.COMMUNITY_MEMBERS, 'User ID', user.id).filter(function (m) {
    return ['active', 'pending'].indexOf(plain_(m['Status'])) !== -1;
  }).map(function (m) {
    var c = all.filter(function (x) { return x.id === plain_(m['Community ID']); })[0];
    if (!c) return null;
    var role = plain_(m['Role']) || 'member';
    var leads = plain_(m['Status']) === 'active' && (role === 'captain' || role === 'co_captain');
    var item = {
      community: leads ? captainCommunity_(c, counts) : publicCommunity_(c, counts),
      role: role,
      status: plain_(m['Status']),
      events: plain_(m['Status']) === 'active' ? communityEvents_(c, now) : [],
    };
    if (!leads) item.community.status = c.status; // members see "awaiting verification" too
    if (leads) {
      item.pendingRequests = memberRowsOf_(c.id).filter(function (r) { return plain_(r['Status']) === 'pending'; }).length;
    }
    return item;
  }).filter(Boolean);
  return { communities: items, typesOpen: CONFIG.COMMUNITY_TYPES_OPEN };
}

// ------------------------------------------------------------------ captain

/** POST community.members { communityId } : requests first, then the team, then members. */
function apiCommunityMembers_(p, user) {
  var c = communityById_(p.communityId);
  requireCaptain_(c, user, true);
  var order = { captain: 0, co_captain: 1, member: 2 };
  var rows = memberRowsOf_(c.id).filter(function (r) { return ['active', 'pending'].indexOf(plain_(r['Status'])) !== -1; }).map(memberView_);
  rows.sort(function (a, b) {
    return (a.status === 'pending' ? 0 : 1) - (b.status === 'pending' ? 0 : 1) ||
      (order[a.role] || 2) - (order[b.role] || 2) || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1);
  });
  return { community: captainCommunity_(c), members: rows };
}

/**
 * POST community.member.update { communityId, userId, op }
 *   approve | remove      captain or co-captain (co-captains only for plain members)
 *   promote | demote      captain: member <-> co-captain
 *   make_captain          captain hands over; they become a co-captain
 */
function apiCommunityMemberUpdate_(p, user) {
  var c = communityById_(p.communityId);
  requireUsable_(c);
  var op = String(p.op || '');
  if (['approve', 'remove', 'promote', 'demote', 'make_captain'].indexOf(op) === -1) throw httpError_(400, 'Unknown change.');
  var targetId = String(p.userId || '').trim();
  var by = actorOf_(user);
  return withLock_(function () {
    var me = requireCaptain_(c, user, op === 'approve' || op === 'remove');
    var myRole = plain_(me['Role']);
    var t = membershipOf_(c.id, targetId);
    if (!t) throw httpError_(404, 'That person is not in this society.');
    var tRole = plain_(t['Role']) || 'member';
    var tStatus = plain_(t['Status']);
    if (targetId === user.id) throw httpError_(400, 'You cannot change your own place in the society here.');
    if (myRole === 'co_captain' && tRole !== 'member') throw httpError_(403, 'Only the captain can change another captain or co-captain.');
    var before = { role: tRole, status: tStatus };

    if (op === 'approve') {
      if (tStatus !== 'pending') throw httpError_(409, 'There is no request from this person.');
      if ((memberCounts_()[c.id] || 0) >= CONFIG.COMMUNITY_MEMBERS_MAX) throw httpError_(409, 'This society is full.');
      setMember_(t, { 'Status': 'active' }, by);
    } else if (op === 'remove') {
      if (tRole === 'captain') throw httpError_(403, 'The captain cannot be removed.');
      if (['active', 'pending'].indexOf(tStatus) === -1) throw httpError_(409, 'This person is not in the society.');
      setMember_(t, { 'Status': 'removed', 'Role': 'member' });
    } else {
      if (tStatus !== 'active') throw httpError_(409, 'Approve this person first.');
      if (op === 'promote') {
        if (tRole !== 'member') throw httpError_(409, 'This person is already a co-captain.');
        setMember_(t, { 'Role': 'co_captain' });
      } else if (op === 'demote') {
        if (tRole !== 'co_captain') throw httpError_(409, 'This person is not a co-captain.');
        setMember_(t, { 'Role': 'member' });
      } else {
        setMember_(t, { 'Role': 'captain' });
        setMember_(me, { 'Role': 'co_captain' });
        // The new captain adds their own phone with community.update.
        updateCells_(TABS.COMMUNITIES, c._row, {
          'Captain user ID': targetId, 'Captain name': plain_(t['Name']), 'Captain phone': '', 'Updated at': new Date(),
        });
      }
    }
    audit_(by, 'community.member.' + op, 'community', c.id, before, { userId: targetId, role: plain_(t['Role']), status: plain_(t['Status']) });
    clearCommunityCaches_();
    return { member: memberView_(t) };
  });
}

/**
 * POST community.update { communityId, joinMode?, regenerateCode?, households?, phone?,
 *   name?, locality?, address? }  Captain only. Name, locality and address change only
 * before verification; after that, the team changes them.
 */
function apiCommunityUpdate_(p, user) {
  var c = communityById_(p.communityId);
  requireUsable_(c);
  var changes = {};
  if (p.joinMode !== undefined) changes['Join mode'] = String(p.joinMode) === 'code' ? 'code' : 'approval';
  if (p.households !== undefined) {
    var h = Math.floor(num_(p.households, 0));
    if (h < 1 || h > 20000) throw httpError_(400, 'Number of homes must be between 1 and 20,000.');
    changes['Households'] = h;
  }
  if (p.phone !== undefined) changes['Captain phone'] = normalisePhone_(p.phone);
  ['name', 'locality', 'address'].forEach(function (k) {
    if (p[k] === undefined) return;
    if (c.status !== 'pending') throw httpError_(409, 'Your society is verified. Ask the KarmaVerse team to change its name or address.');
    var spec = { name: ['Name', 'Society name', 3, 80], locality: ['Locality', 'Locality or sector', 2, 80], address: ['Address', 'Address', 5, 200] }[k];
    changes[spec[0]] = str_(p[k], spec[1], spec[2], spec[3]);
  });
  var by = actorOf_(user);
  var out = withLock_(function () {
    requireCaptain_(c, user, false);
    if (p.regenerateCode === true) changes['Join code'] = newJoinCode_();
    if (!Object.keys(changes).length) throw httpError_(400, 'Nothing to change.');
    changes['Updated at'] = new Date();
    updateCells_(TABS.COMMUNITIES, c._row, changes);
    audit_(by, 'community.update', 'community', c.id, null, Object.keys(changes).filter(function (k) { return k !== 'Updated at'; }));
    clearCommunityCaches_();
    return communityById_(c.id);
  });
  return { community: captainCommunity_(out) };
}

/** POST community.enroll { communityId, slug } : enters the society in an event. */
function apiCommunityEnroll_(p, user) {
  var c = communityById_(p.communityId);
  requireUsable_(c);
  var ev = eventBySlug_(p.slug);
  if (!takesCommunities_(ev)) throw httpError_(409, 'This event is for individuals, so societies don\'t enter it.');
  if (ev.communityTypes.length && ev.communityTypes.indexOf(c.type) === -1) throw httpError_(409, 'This event is not open to this kind of community.');
  var state = registrationState_(ev, registrationCounts_()[ev.id] || 0, new Date());
  if (state === 'closed') throw httpError_(409, 'Registration for this event has closed.');
  var by = actorOf_(user);
  return withLock_(function () {
    requireCaptain_(c, user, true);
    var existing = entryOf_(ev.id, c.id);
    if (existing) return { entryId: existing.entryId, alreadyEntered: true };
    var id = shortId_('CE-', 8);
    appendRow_(TABS.COMMUNITY_ENTRIES, {
      'Enrolled at': new Date(), 'Entry ID': id, 'Event ID': ev.id, 'Community ID': c.id, 'Status': 'active', 'Enrolled by': by,
    });
    audit_(by, 'community.enroll', 'community', c.id, null, { eventId: ev.id, entryId: id });
    clearCommunityCaches_();
    return { entryId: id, alreadyEntered: false };
  });
}

// ------------------------------------------------------------------ registration

/**
 * The community a registration is locked to. Throws when the person may not register
 * with it. Called under the registration lock.
 */
function registrationCommunity_(ev, user, communityId) {
  if (!takesCommunities_(ev)) throw httpError_(400, 'This event is for individuals, so you register on your own.');
  var c = communityById_(communityId);
  requireUsable_(c);
  var m = membershipOf_(c.id, user.id);
  if (!m || plain_(m['Status']) !== 'active') throw httpError_(403, 'You are not an approved member of ' + c.name + ' yet.');
  if (!entryOf_(ev.id, c.id)) throw httpError_(409, c.name + ' hasn\'t entered this event yet. Ask your captain to enter it from the society page.');
  return c;
}

/** The user's societies for the register form: entered ones can be chosen. */
function myCommunitiesForEvent_(ev, user) {
  if (!takesCommunities_(ev)) return [];
  var all = allCommunities_();
  return rowsWhere_(TABS.COMMUNITY_MEMBERS, 'User ID', user.id).filter(function (m) {
    return plain_(m['Status']) === 'active';
  }).map(function (m) {
    var c = all.filter(function (x) { return x.id === plain_(m['Community ID']); })[0];
    if (!c || c.status === 'rejected' || c.status === 'suspended') return null;
    if (ev.communityTypes.length && ev.communityTypes.indexOf(c.type) === -1) return null;
    var role = plain_(m['Role']);
    return {
      id: c.id, slug: c.slug, name: c.name, locality: c.locality, verified: c.status === 'verified',
      entered: !!entryOf_(ev.id, c.id), canEnter: role === 'captain' || role === 'co_captain',
    };
  }).filter(Boolean);
}

/** { id, slug, name, verified } of the community a registration belongs to, or null. */
function registrationCommunityView_(reg) {
  var id = plain_(reg['Community ID']);
  if (!id) return null;
  var c = allCommunities_().filter(function (x) { return x.id === id; })[0];
  return c ? { id: c.id, slug: c.slug, name: c.name, verified: c.status === 'verified' } : null;
}

/**
 * The participant's society in this event, with its standing from the last rebuild:
 * rank (null until it has enough active members) and how many more it needs.
 */
function registrationCommunityProgress_(ev, reg) {
  var v = registrationCommunityView_(reg);
  if (!v) return null;
  var s = communityEventStats_(v.id)[ev.id] || { rank: null, rankAverage: null, points: 0, activeMembers: 0 };
  v.rank = s.rank;
  v.rankAverage = s.rankAverage;
  v.points = s.points;
  v.activeMembers = s.activeMembers;
  v.minMembersToRank = ev.minMembersToRank;
  v.membersNeeded = Math.max(0, ev.minMembersToRank - s.activeMembers);
  return v;
}

// ------------------------------------------------------------------ admin

function adminCommunityView_(c, counts, pending, entries) {
  var v = captainCommunity_(c, counts);
  v.captainUserId = c.captainUserId;
  v.captainName = c.captainName;
  v.verifiedBy = c.verifiedBy;
  v.verifiedAt = c.verifiedAt;
  v.verificationNote = c.verificationNote;
  v.createdAt = c.createdAt;
  v.pendingRequests = pending[c.id] || 0;
  v.events = entries[c.id] || 0;
  return v;
}

/** POST admin.communities { status?, q? } : every community with its private details. */
function apiAdminCommunities_(p, user) {
  requireRole_(user, 'admin');
  var counts = memberCounts_();
  var status = String(p.status || '').trim();
  var q = String(p.q || '').trim().toLowerCase();
  var pending = {};
  readRows_(TABS.COMMUNITY_MEMBERS).forEach(function (r) {
    if (plain_(r['Status']) === 'pending') pending[plain_(r['Community ID'])] = (pending[plain_(r['Community ID'])] || 0) + 1;
  });
  var entries = {};
  allEntries_().forEach(function (e) { entries[e.communityId] = (entries[e.communityId] || 0) + 1; });
  var order = { pending: 0, verified: 1, suspended: 2, rejected: 3 };
  var list = allCommunities_().filter(function (c) {
    if (status && c.status !== status) return false;
    if (q && (c.name + ' ' + c.locality + ' ' + c.city + ' ' + c.captainName).toLowerCase().indexOf(q) === -1) return false;
    return true;
  }).map(function (c) { return adminCommunityView_(c, counts, pending, entries); });
  list.sort(function (a, b) { return order[a.status] - order[b.status] || (b.createdAt < a.createdAt ? -1 : 1); });
  var totals = {};
  allCommunities_().forEach(function (c) { totals[c.status] = (totals[c.status] || 0) + 1; });
  return { communities: list, totals: totals };
}

/**
 * POST admin.community.update { communityId, op: verify|reject|suspend|reopen, note }
 * A note is required to reject or suspend; the captain sees it.
 */
function apiAdminCommunityUpdate_(p, user) {
  requireRole_(user, 'admin');
  var op = String(p.op || '');
  var to = { verify: 'verified', reject: 'rejected', suspend: 'suspended', reopen: 'pending' }[op];
  if (!to) throw httpError_(400, 'Choose verify, reject, suspend or reopen.');
  var note = str_(p.note, 'Note', op === 'reject' || op === 'suspend' ? 3 : 0, CONFIG.REASON_MAX);
  var by = actorOf_(user);
  var c = communityById_(p.communityId);
  var out = withLock_(function () {
    var changes = { 'Status': to, 'Updated at': new Date() };
    if (note || op !== 'verify') changes['Verification note'] = note;
    if (op === 'verify') { changes['Verified by'] = by; changes['Verified at'] = new Date(); }
    updateCells_(TABS.COMMUNITIES, c._row, changes);
    audit_(by, 'community.' + op, 'community', c.id, { status: c.status }, { status: to }, note);
    clearCommunityCaches_();
    CacheService.getScriptCache().put('lb:dirty', '1', 3600); // verified societies join the boards
    return communityById_(c.id);
  });
  return { community: adminCommunityView_(out, memberCounts_(), {}, {}) };
}

/**
 * POST admin.community.member.move { slug, userId, communityId, reason }
 * Moves one registration to another society in the same event ("" = none). Points go
 * with the person. Always audited with the reason.
 */
function apiAdminCommunityMemberMove_(p, user) {
  requireRole_(user, 'admin');
  var ev = eventBySlug_(p.slug, true);
  var reason = str_(p.reason, 'Reason', 3, CONFIG.REASON_MAX);
  var to = String(p.communityId || '').trim();
  var by = actorOf_(user);
  return withLock_(function () {
    var reg = registrationOf_(ev.id, String(p.userId || ''));
    if (!reg) throw httpError_(404, 'That person is not registered for this event.');
    if (to) {
      var c = communityById_(to);
      if (!entryOf_(ev.id, c.id)) throw httpError_(409, c.name + ' has not entered this event.');
    }
    var from = plain_(reg['Community ID']);
    updateCells_(TABS.REGISTRATIONS, reg._row, { 'Community ID': to });
    audit_(by, 'community.member.move', 'registration', plain_(reg['Registration ID']), { communityId: from }, { communityId: to }, reason);
    CacheService.getScriptCache().put('lb:dirty', '1', 3600);
    bumpPublicCache_();
    return { userId: plain_(reg['User ID']), from: from, to: to };
  });
}
