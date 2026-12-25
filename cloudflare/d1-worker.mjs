// Staging API for the Docker-free migration. Production remains on the PHP API
// until authentication and every write route have passed parity tests.
const reply = (status, value) => Response.json(value, {status, headers: {'Cache-Control': 'no-store'}});
const fail = (status, message) => reply(status, {error: message});
class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const bytes = length => crypto.getRandomValues(new Uint8Array(length));
const hex = data => Array.from(data, byte => byte.toString(16).padStart(2, '0')).join('');
const fromHex = value => Uint8Array.from(value.match(/.{2}/g) || [], pair => parseInt(pair, 16));
const date = () => new Date().toISOString().slice(0, 10);
const id = prefix => `${prefix}-${Math.floor(Date.now() / 1000)}-${hex(bytes(3))}`;
const validPhone = value => /^(010|011|012|015)\d{8}$/.test(value);
const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 160;
const web = request => request.headers.get('X-Ballagh-Web') === '1';
function webGuard(request) {
  const origin = request.headers.get('Origin');
  if (!web(request) || (origin && origin !== new URL(request.url).origin) ||
    ['cross-site', 'same-site'].includes(request.headers.get('Sec-Fetch-Site'))) {
    throw new ApiError(403, 'Open Ballagh directly to continue.');
  }
}
async function jsonBody(request) {
  try {
    const value = await request.json();
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
  } catch { /* Fall through to validation response. */ }
  throw new ApiError(400, 'Invalid JSON');
}
async function pepperedPassword(password, env) {
  if (!/^[a-f0-9]{64}$/.test(env.BALLAGH_PASSWORD_PEPPER || '')) {
    throw new ApiError(503, 'Password storage is not configured.');
  }
  const pepper = await crypto.subtle.importKey('raw', fromHex(env.BALLAGH_PASSWORD_PEPPER),
    {name: 'HMAC', hash: 'SHA-256'}, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', pepper, new TextEncoder().encode(password)));
}
async function passwordHash(password, env) {
  const salt = bytes(16);
  const key = await crypto.subtle.importKey('raw', await pepperedPassword(password, env),
    'PBKDF2', false, ['deriveBits']);
  const output = await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000}, key, 256);
  return `hmac-pbkdf2-sha256$100000$${hex(salt)}$${hex(new Uint8Array(output))}`;
}
async function verifyPassword(password, stored, env) {
  const parts = String(stored).split('$');
  if (parts.length !== 4 || parts[0] !== 'hmac-pbkdf2-sha256' || parts[1] !== '100000' ||
    !/^[a-f0-9]{32}$/.test(parts[2]) || !/^[a-f0-9]{64}$/.test(parts[3])) return false;
  const key = await crypto.subtle.importKey('raw', await pepperedPassword(password, env),
    'PBKDF2', false, ['deriveBits']);
  const actual = new Uint8Array(await crypto.subtle.deriveBits({name: 'PBKDF2', hash: 'SHA-256',
    salt: fromHex(parts[2]), iterations: 100000}, key, 256));
  const expected = fromHex(parts[3]);
  let difference = 0;
  for (let index = 0; index < expected.length; index++) difference |= expected[index] ^ actual[index];
  return difference === 0;
}
async function legacyPassword(request, env, user, password) {
  if (!/^\$2[aby]\$/.test(user.password_hash) || !env.LEGACY_API_ORIGIN) return false;
  const endpoint = new URL('/api/auth/login', env.LEGACY_API_ORIGIN);
  if (endpoint.protocol !== 'https:') return false;
  const response = await fetch(endpoint, {method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email: user.email, password}), signal: AbortSignal.timeout(8000)});
  if (!response.ok) return false;
  const result = await response.json();
  if (result.user?.id !== user.id || !result.token) return false;
  await env.BALLAGH_DB.prepare('UPDATE users SET password_hash=? WHERE id=?')
    .bind(await passwordHash(password, env), user.id).run();
  return true;
}
function cookie(value, maxAge) {
  return `__Host-ballagh-session=${value}; Path=/; Secure; HttpOnly; SameSite=Lax${maxAge ? `; Max-Age=${maxAge}` : ''}`;
}
function towAddress(value) {
  const address = typeof value === 'string' ? value.trim() : '';
  if (!address || [...address].length > 160) throw new ApiError(422, 'Enter an address of up to 160 characters.');
  return address;
}
function towPoint(value) {
  if (!value || typeof value !== 'object') throw new ApiError(422, 'Choose pickup and destination on the map.');
  return {lat: Math.round(numeric(value.lat, -90, 90) * 1e6) / 1e6,
    lng: Math.round(numeric(value.lng, -180, 180) * 1e6) / 1e6};
}
async function towSignature(value, env) {
  if (!/^[a-f0-9]{64}$/.test(env.BALLAGH_TOW_QUOTE_SECRET || '')) {
    throw new ApiError(503, 'Tow quoting is not configured.');
  }
  const key = await crypto.subtle.importKey('raw', fromHex(env.BALLAGH_TOW_QUOTE_SECRET),
    {name:'HMAC',hash:'SHA-256'},false,['sign']);
  return hex(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(`ballagh-tow-v1:${value}`))));
}
async function verifiedTow(token, user, env) {
  if (typeof token !== 'string' || token.length >= 4096) throw new ApiError(422, 'Request a current tow quote first.');
  const [encoded, signature, extra] = token.split('.');
  if (!encoded || !signature || extra || !/^[a-f0-9]{64}$/.test(signature) ||
    signature !== await towSignature(encoded, env)) throw new ApiError(422, 'Request a current tow quote first.');
  let quote;
  try { quote = JSON.parse(atob(encoded)); } catch { throw new ApiError(422, 'Request a current tow quote first.'); }
  if (quote.userId !== user.id || quote.expiresAt <= Math.floor(Date.now() / 1000)) {
    throw new ApiError(409, 'Request a current tow quote first.');
  }
  delete quote.userId;
  delete quote.expiresAt;
  return quote;
}
async function provider(url, errorMessage) {
  try {
    const result = await fetch(url, {headers: {'User-Agent':'Ballagh/1.0 roadside booking'},
      signal: AbortSignal.timeout(6000)});
    if (!result.ok) throw new Error('Provider status');
    return await result.json();
  } catch { throw new ApiError(502, errorMessage); }
}
async function towRoute(request, env, path) {
  const data = await jsonBody(request);
  if (path === '/api/tow/search') {
    const query = towAddress(data.query);
    const url = new URL('https://photon.komoot.io/api');
    url.search = new URLSearchParams({q:query,limit:'5',countrycode:'EG'});
    const response = await provider(url, 'Address search is unavailable. Select a point on the map.');
    const places = (response.features || []).flatMap(feature => {
      const [lng,lat] = feature.geometry?.coordinates || [];
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return [];
      const props = feature.properties || {};
      const label = [...new Set(['name','street','district','city','state'].map(key => props[key])
        .filter(value => typeof value === 'string' && value))].join(', ');
      return label ? [{label,lat,lng}] : [];
    });
    return reply(200, {places});
  }
  if (path === '/api/tow/reverse') {
    const point = towPoint(data);
    const url = new URL('https://photon.komoot.io/reverse');
    url.search = new URLSearchParams({lat:String(Math.round(point.lat*1e4)/1e4),
      lon:String(Math.round(point.lng*1e4)/1e4),limit:'1'});
    const response = await provider(url, 'Address lookup unavailable. You can keep this map selection.');
    const props = response.features?.[0]?.properties || {};
    const address = [...new Set(['street','name','district','city','state'].map(key => props[key])
      .filter(value => typeof value === 'string' && value))].join(', ');
    return reply(200, {address});
  }
  if (path === '/api/tow/quote') {
    const user = await requireUser(request, env);
    const pickup = towPoint(data.pickup);
    const destination = towPoint(data.destination);
    if (pickup.lat === destination.lat && pickup.lng === destination.lng) {
      return fail(422, 'Pickup and destination must be different.');
    }
    const wait = numeric(data.waitHours ?? 0, 0, 24);
    const points = `${pickup.lng.toFixed(6)},${pickup.lat.toFixed(6)};${destination.lng.toFixed(6)},${destination.lat.toFixed(6)}`;
    const route = await provider(`https://routing.openstreetmap.de/routed-car/route/v1/driving/${points}?overview=simplified&geometries=geojson&steps=false`,
      'Could not calculate a road route. Try again.');
    const first = route.routes?.[0];
    if (!(first?.distance > 0) || !(first?.duration > 0) || first.geometry?.type !== 'LineString') {
      return fail(502, 'Could not calculate a road route. Try again.');
    }
    const km = first.distance / 1000;
    const transport = km <= 22 ? 1000 : Math.round((300 + 30 * km) * 100) / 100;
    const waiting = Math.round(wait * 150 * 100) / 100;
    const quote = {userId:user.id,expiresAt:Math.floor(Date.now()/1000)+900,pickup,destination,
      distanceMeters:first.distance,durationSeconds:first.duration,waitHours:wait,transport,
      waiting,total:Math.round((transport+waiting)*100)/100};
    const encoded = btoa(JSON.stringify(quote));
    const {userId,expiresAt,...publicQuote} = quote;
    return reply(200, {quote:publicQuote,geometry:first.geometry,
      token:`${encoded}.${await towSignature(encoded, env)}`});
  }
  return fail(404, 'API route not found.');
}
async function blocked(env, email, phone = '') {
  const row = await env.BALLAGH_DB.prepare(`SELECT 1 AS yes FROM blocked_contacts
    WHERE email=? OR (?<>'' AND phone=?) LIMIT 1`).bind(email, phone, phone).first();
  return Boolean(row);
}
async function auth(request, env, path) {
  if (request.method === 'POST' && path === '/api/auth/register') {
    const body = await jsonBody(request);
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const phone = String(body.phone ?? '').trim();
    const password = String(body.password ?? '');
    if (!name || !validEmail(email) || !validPhone(phone) || password.length < 4) {
      return fail(400, 'Invalid registration data.');
    }
    if (await blocked(env, email, phone)) return fail(403, 'This email and phone number are blocked.');
    if (await env.BALLAGH_DB.prepare('SELECT 1 FROM users WHERE email=?').bind(email).first()) {
      return fail(409, 'Email already exists.');
    }
    if (await env.BALLAGH_DB.prepare('SELECT 1 FROM users WHERE phone=?').bind(phone).first()) {
      return fail(409, 'Phone number already exists.');
    }
    const user = {id: id('USR'), name, email, phone, role: 'user', status: 'Active',
      created_at: date(), block_reason: ''};
    const hash = await passwordHash(password, env);
    await env.BALLAGH_DB.prepare(`INSERT INTO users
      (id,name,email,phone,password_hash,role,status,created_at,block_reason)
      VALUES (?,?,?,?,?,?,?,?,?)`).bind(user.id,name,email,phone,hash,user.role,user.status,user.created_at,'').run();
    return reply(201, {user: publicUser(user)});
  }
  if (request.method === 'POST' && path === '/api/auth/login') {
    if (web(request)) webGuard(request);
    const body = await jsonBody(request);
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    const user = await env.BALLAGH_DB.prepare('SELECT * FROM users WHERE email=?').bind(email).first();
    if (await blocked(env, email, user?.phone || '') || user?.status === 'Blocked') {
      return fail(403, 'This email and phone number are blocked. Please contact the admin.');
    }
    if (!user || !(await verifyPassword(password, user.password_hash, env)) &&
      !(await legacyPassword(request, env, user, password))) {
      return fail(401, 'Invalid Email or Password');
    }
    const token = hex(bytes(32));
    await env.BALLAGH_DB.prepare('INSERT INTO sessions(token,user_id,created_at) VALUES(?,?,?)')
      .bind(token,user.id,new Date().toISOString().slice(0,19).replace('T',' ')).run();
    const response = reply(200, web(request) ? {user: publicUser(user)} : {token,user: publicUser(user)});
    if (web(request)) response.headers.set('Set-Cookie', cookie(token, body.remember === true ? 2592000 : 0));
    return response;
  }
  if (request.method === 'POST' && path === '/api/auth/session') {
    webGuard(request);
    const user = await requireUser(request, env);
    const response = reply(200, {user: publicUser(user)});
    response.headers.set('Set-Cookie', cookie(tokenFrom(request), 2592000));
    return response;
  }
  if (request.method === 'POST' && path === '/api/auth/logout') {
    const token = tokenFrom(request);
    if (token) await env.BALLAGH_DB.prepare('DELETE FROM sessions WHERE token=?').bind(token).run();
    const response = reply(200, {ok: true});
    response.headers.set('Set-Cookie', cookie('', -1));
    return response;
  }
  return fail(404, 'API route not found.');
}
const publicUser = row => ({
  id: row.id, name: row.name, email: row.email, phone: row.phone,
  role: row.role, status: row.status, createdAt: row.created_at,
  blockReason: row.block_reason || ''
});
const reportRow = row => ({
  id: row.id, type: 'Report', title: row.title, issue: row.issue,
  description: row.description, location: row.location,
  governorate: row.governorate, priority: row.priority, name: row.name,
  phone: row.phone, contact: row.contact, email: row.email, userId: row.user_id,
  lat: row.lat, lng: row.lng, mapLink: row.map_link || '',
  mediaName: row.media_name, mediaType: row.media_type,
  mediaDataUrl: row.media_data || '', status: row.status, createdAt: row.created_at
});
const requestRow = row => ({
  id: row.id, type: 'Request', service: row.service, price: row.price,
  tow: row.tow_details ? JSON.parse(row.tow_details) : null,
  provider: row.provider_name || null, name: row.name, email: row.email,
  userId: row.user_id, phone: row.phone, address: row.address,
  governorate: row.governorate, lat: row.lat, lng: row.lng,
  mapLink: row.map_link || '', paymentMethod: row.payment_method,
  status: row.status, createdAt: row.created_at
});
async function hydratedReport(row, env) {
  if (row.media_data?.startsWith('kv:')) {
    row = {...row, media_data: await env.BALLAGH_MEDIA.get(row.media_data.slice(3)) || ''};
  }
  return reportRow(row);
}

function tokenFrom(request) {
  const auth = request.headers.get('Authorization') || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7);
  const cookie = request.headers.get('Cookie') || '';
  const match = /(?:^|;\s*)__Host-ballagh-session=([a-f0-9]{64})(?:;|$)/.exec(cookie);
  return match ? match[1] : '';
}
async function requireUser(request, env, admin = false) {
  const token = tokenFrom(request);
  if (!/^[a-f0-9]{64}$/.test(token)) throw new ApiError(401, 'Please login first.');
  if (!request.headers.get('Authorization') && !['GET', 'HEAD'].includes(request.method)) webGuard(request);
  const row = await env.BALLAGH_DB.prepare(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.token=? AND s.created_at>=datetime('now','-30 days') AND u.status<>'Blocked'
    AND NOT EXISTS (SELECT 1 FROM blocked_contacts b WHERE b.email=u.email OR b.phone=u.phone)`)
    .bind(token).first();
  if (!row) throw new ApiError(401, 'Please login first.');
  if (admin && row.role !== 'admin') throw new ApiError(403, 'Admin access only.');
  return row;
}
async function allReports(env, user) {
  const where = user ? 'AND (r.user_id=? OR (r.user_id IS NULL AND (r.email=? OR r.phone=? OR r.contact=?)))' : '';
  const args = user ? [user.id, user.email, user.phone, user.phone] : [];
  const {results} = await env.BALLAGH_DB.prepare(`SELECT r.* FROM reports r
    WHERE NOT EXISTS (SELECT 1 FROM explore_demo_reports d WHERE d.report_id=r.id)
    ${where} ORDER BY r.created_at DESC,r.id DESC`).bind(...args).all();
  return Promise.all(results.map(row => hydratedReport(row, env)));
}
async function allRequests(env, user) {
  const where = user ? 'WHERE (r.user_id=? OR (r.user_id IS NULL AND (r.email=? OR r.phone=?)))' : '';
  const args = user ? [user.id, user.email, user.phone] : [];
  const {results} = await env.BALLAGH_DB.prepare(`SELECT r.*,
    (SELECT details FROM request_tow_details t WHERE t.request_id=r.id) AS tow_details,
    (SELECT sp.name FROM request_assignments a LEFT JOIN service_providers sp ON sp.id=a.provider_id
      WHERE a.request_id=r.id ORDER BY a.assigned_at DESC,a.id DESC LIMIT 1) AS provider_name
    FROM requests r ${where} ORDER BY r.created_at DESC,r.id DESC`).bind(...args).all();
  return results.map(requestRow);
}

async function readAccount(request, env, path) {
  const user = await requireUser(request, env, path.startsWith('/api/admin/'));
  if (path === '/api/me') return reply(200, {user: publicUser(user)});
  if (path === '/api/admin/users') {
    const {results} = await env.BALLAGH_DB.prepare(`SELECT * FROM users
      ORDER BY CASE WHEN role='admin' THEN 0 ELSE 1 END, created_at DESC`).all();
    return reply(200, {users: results.map(publicUser)});
  }
  if (path === '/api/admin/track') {
    return reply(200, {reports: await allReports(env), requests: await allRequests(env)});
  }
  if (path === '/api/me/track') {
    return reply(200, {reports: await allReports(env, user), requests: await allRequests(env, user)});
  }
  if (path === '/api/me/notifications') {
    const [count, list] = await Promise.all([
      env.BALLAGH_DB.prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id=? AND read_at IS NULL').bind(user.id).first(),
      env.BALLAGH_DB.prepare(`SELECT id,title,message,read_at AS readAt,created_at AS createdAt
        FROM notifications WHERE user_id=? ORDER BY created_at DESC,id DESC LIMIT 8`).bind(user.id).all()
    ]);
    return reply(200, {unread: count.n, notifications: list.results});
  }
  if (path === '/api/me/home') {
    const [reports, requests] = await Promise.all([allReports(env, user), allRequests(env, user)]);
    const closed = new Set(['Finished', 'Resolved', 'Completed', 'Cancelled', 'Rejected']);
    const activeReports = reports.filter(item => !closed.has(item.status));
    const activeRequests = requests.filter(item => !closed.has(item.status));
    const recent = [...reports.map(item => ({id: item.id, label: item.issue, status: item.status,
      date: item.createdAt, kind: 'reports'})),
      ...requests.map(item => ({id: item.id, label: item.service, status: item.status,
        date: item.createdAt, kind: 'requests'}))]
      .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id)).slice(0, 6);
    return reply(200, {stats: {total: reports.length, active: activeReports.length,
      resolved: reports.filter(item => ['Finished','Resolved','Completed'].includes(item.status)).length,
      assistance: activeRequests.length, assistanceTotal: requests.length},
      recent, active: activeRequests[0] ? {id: activeRequests[0].id, service: activeRequests[0].service,
        status: activeRequests[0].status, createdAt: activeRequests[0].createdAt,
        provider: activeRequests[0].provider} : null,
      activeReports: activeReports.slice(0, 4).map(item => ({id: item.id, issue: item.issue,
        status: item.status, createdAt: item.createdAt}))});
  }
  const timeline = /^\/api\/me\/track\/(reports|requests)\/([A-Za-z0-9_-]{1,80})$/.exec(path);
  if (timeline) {
    const [, kind, id] = timeline;
    const row = await env.BALLAGH_DB.prepare(`SELECT user_id FROM ${kind} WHERE id=?`).bind(id).first();
    if (!row?.user_id || (row.user_id !== user.id && user.role !== 'admin')) return fail(404, 'Not found');
    const {results} = await env.BALLAGH_DB.prepare(`SELECT title,message,created_at AS date FROM notifications
      WHERE user_id=? AND related_type=? AND related_id=? ORDER BY created_at,id LIMIT 80`)
      .bind(row.user_id, kind, id).all();
    return reply(200, {events: results});
  }
  return fail(404, 'API route not found.');
}
async function writeItem(request, env, path) {
  const user = await requireUser(request, env);
  const data = await jsonBody(request);
  if (path === '/api/reports') {
    const submitted = request.headers.get('Idempotency-Key')?.toLowerCase() || '';
    if (submitted && !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(submitted)) {
      return fail(400, 'Invalid submission reference.');
    }
    const payload = JSON.stringify(data);
    const hash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(payload))));
    if (submitted) {
      const previous = await env.BALLAGH_DB.prepare(`SELECT report_id,payload_hash FROM report_submissions
        WHERE user_id=? AND submission_key=?`).bind(user.id, submitted).first();
      if (previous) {
        if (previous.payload_hash !== hash) return fail(409, 'This submission reference is already in use.');
        if (previous.report_id) {
          const saved = await env.BALLAGH_DB.prepare('SELECT * FROM reports WHERE id=?').bind(previous.report_id).first();
          if (saved) return reply(200, {report: await hydratedReport(saved, env)});
        }
      }
    }
    const media = data.mediaDataUrl || '';
    if (typeof media !== 'string' || media.length > 5_592_500 ||
      (media && !/^data:(?:image|video)\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i.test(media))) {
      return fail(422, 'Choose a supported image or video under 4 MB.');
    }
    const mediaType = String(data.mediaType || '');
    const allowed = new Set(['image/jpeg','image/png','image/webp','image/gif','image/avif','image/heic',
      'image/heif','video/mp4','video/webm','video/quicktime','video/ogg','video/3gpp']);
    if (media && (!allowed.has(mediaType) || !media.startsWith(`data:${mediaType};base64,`))) {
      return fail(422, 'Choose a supported image or video under 4 MB.');
    }
    let latitude = null, longitude = null;
    if (data.publishToExplore === true) {
      try {
        latitude = numeric(data.lat, -90, 90);
        longitude = numeric(data.lng, -180, 180);
      } catch { return fail(400, 'Invalid map coordinates or radius'); }
    }
    const report = {
      id: submitted ? `REP-${submitted}` : id('REP'), user_id: user.id,
      title: String(data.title ?? data.issue ?? 'Report').trim(),
      issue: String(data.issue ?? data.title ?? 'Report').trim(),
      description: String(data.description ?? '').trim(),
      location: String(data.location ?? data.governorate ?? '').trim(),
      governorate: String(data.governorate ?? data.location ?? '').trim(),
      priority: String(data.priority ?? '').trim(), name: String(data.name ?? user.name).trim(),
      phone: String(data.phone ?? user.phone).trim(), contact: String(data.phone ?? user.phone).trim(),
      email: user.email, lat: String(data.lat ?? ''), lng: String(data.lng ?? ''),
      map_link: String(data.mapLink ?? ''), media_name: String(data.mediaName ?? ''),
      media_type: mediaType, media_data: '',
      status: 'Pending', created_at: date()
    };
    // Tie the KV key to the final report ID, including idempotent submissions.
    if (media) report.media_data = `kv:media:${report.id}`;
    if (media) await env.BALLAGH_MEDIA.put(`media:${report.id}`, media);
    if (data.publishToExplore === true && data.publishExplorePhoto === true && media.startsWith('data:image/')) {
      await env.BALLAGH_MEDIA.put(`public:${report.id}`, media);
    }
    const columns = Object.keys(report);
    const insert = env.BALLAGH_DB.prepare(`INSERT INTO reports (${columns.join(',')})
      VALUES (${columns.map(() => '?').join(',')})`).bind(...Object.values(report));
    const actions = [insert];
    if (latitude !== null) actions.push(env.BALLAGH_DB.prepare(`INSERT INTO explore_reports
      (report_id,latitude,longitude) VALUES (?,?,?)`).bind(report.id,latitude,longitude));
    if (submitted) actions.push(env.BALLAGH_DB.prepare(`INSERT INTO report_submissions
      (user_id,submission_key,report_id,payload_hash) VALUES (?,?,?,?)`)
      .bind(user.id,submitted,report.id,hash));
    actions.push(env.BALLAGH_DB.prepare(`INSERT INTO notifications
      (user_id,title,message,related_type,related_id) VALUES (?,?,?,?,?)`)
      .bind(user.id,'Report submitted',`${report.id} · Pending`,'reports',report.id));
    try { await env.BALLAGH_DB.batch(actions); }
    catch (error) {
      if (submitted && /UNIQUE constraint/.test(String(error))) {
        const saved = await env.BALLAGH_DB.prepare('SELECT * FROM reports WHERE id=?').bind(report.id).first();
        if (saved) return reply(200, {report: await hydratedReport(saved, env)});
      }
      throw error;
    }
    return reply(201, {report: reportRow({...report, media_data: media})});
  }
  if (path === '/api/requests') {
    const service = String(data.service || 'Roadside Assistance').trim();
    let tow = null;
    if (service === 'Tow Truck Service') {
      tow = await verifiedTow(data.towToken, user, env);
      tow.pickup.address = towAddress(data.address);
      tow.destination.address = towAddress(data.destinationAddress);
      data.lat = tow.pickup.lat;
      data.lng = tow.pickup.lng;
      data.mapLink = `https://www.google.com/maps?q=${data.lat},${data.lng}`;
    }
    const fixed = {'Battery Jump Start': 200, 'Battery Delivery + Installation': 350,
      'Fuel Delivery Assistance': 250, 'Tyre Replacement Service': 350};
    const item = {
      id: id('REQ'), user_id: user.id, service, price: String(tow ? tow.total : fixed[service] || 0),
      name: String(data.name ?? user.name).trim(), email: user.email,
      phone: String(data.phone ?? user.phone).trim(), address: String(data.address ?? '').trim(),
      governorate: String(data.governorate ?? '').trim(), lat: String(data.lat ?? ''),
      lng: String(data.lng ?? ''), map_link: String(data.mapLink ?? ''),
      payment_method: String(data.paymentMethod ?? '').trim(), status: 'Pending', created_at: date()
    };
    const columns = Object.keys(item);
    const actions = [
      env.BALLAGH_DB.prepare(`INSERT INTO requests (${columns.join(',')}) VALUES (${columns.map(() => '?').join(',')})`)
        .bind(...Object.values(item)),
      env.BALLAGH_DB.prepare(`INSERT INTO notifications
        (user_id,title,message,related_type,related_id) VALUES (?,?,?,?,?)`)
        .bind(user.id,'Assistance request submitted',`${item.id} · Pending`,'requests',item.id)
    ];
    if (tow) actions.push(env.BALLAGH_DB.prepare(`INSERT INTO request_tow_details(request_id,details)
      VALUES(?,?)`).bind(item.id,JSON.stringify(tow)));
    await env.BALLAGH_DB.batch(actions);
    return reply(201, {request: requestRow({...item,tow_details:tow ? JSON.stringify(tow) : null})});
  }
  return fail(404, 'API route not found.');
}
async function adminWrite(request, env, path) {
  const admin = await requireUser(request, env, true);
  let match = /^\/api\/admin\/users\/([^/]+)(?:\/(role|block|unblock))?$/.exec(path);
  if (match) {
    const userId = decodeURIComponent(match[1]);
    const action = match[2] || '';
    const target = await env.BALLAGH_DB.prepare('SELECT * FROM users WHERE id=?').bind(userId).first();
    if (!target) return fail(404, 'Not found');
    if (!action && request.method === 'PATCH') {
      const data = await jsonBody(request);
      const name = String(data.name ?? target.name).trim();
      const email = String(data.email ?? target.email).trim().toLowerCase();
      const phone = String(data.phone ?? target.phone).trim();
      if (!name || !validEmail(email) || !validPhone(phone)) return fail(400, 'Invalid user data.');
      if (await env.BALLAGH_DB.prepare('SELECT 1 FROM users WHERE id<>? AND email=?').bind(userId,email).first()) {
        return fail(409, 'Email already exists.');
      }
      if (await env.BALLAGH_DB.prepare('SELECT 1 FROM users WHERE id<>? AND phone=?').bind(userId,phone).first()) {
        return fail(409, 'Phone already exists.');
      }
      await env.BALLAGH_DB.prepare('UPDATE users SET name=?,email=?,phone=? WHERE id=?')
        .bind(name,email,phone,userId).run();
      return reply(200, {user: publicUser({...target,name,email,phone})});
    }
    if (action === 'role' && request.method === 'PATCH') {
      const data = await jsonBody(request);
      const role = data.role === 'admin' ? 'admin' : 'user';
      if (admin.id === userId && role !== 'admin') return fail(400, 'You cannot remove admin access from your own account.');
      await env.BALLAGH_DB.prepare('UPDATE users SET role=? WHERE id=?').bind(role,userId).run();
      return reply(200, {user: publicUser({...target,role})});
    }
    if (action === 'block' && request.method === 'POST') {
      if (target.role === 'admin') return fail(400, 'Admin accounts cannot be blocked.');
      const data = await jsonBody(request);
      const reason = String(data.reason || 'Blocked by admin').trim() || 'Blocked by admin';
      await env.BALLAGH_DB.batch([
        env.BALLAGH_DB.prepare(`UPDATE users SET status='Blocked',block_reason=? WHERE id=?`).bind(reason,userId),
        env.BALLAGH_DB.prepare('DELETE FROM blocked_contacts WHERE user_id=?').bind(userId),
        env.BALLAGH_DB.prepare(`INSERT INTO blocked_contacts(user_id,email,phone,reason,blocked_at)
          VALUES(?,?,?,?,?)`).bind(userId,target.email.toLowerCase(),target.phone,reason,date()),
        env.BALLAGH_DB.prepare('DELETE FROM sessions WHERE user_id=?').bind(userId)
      ]);
      return reply(200, {user: publicUser({...target,status:'Blocked',block_reason:reason})});
    }
    if (action === 'unblock' && request.method === 'POST') {
      await env.BALLAGH_DB.batch([
        env.BALLAGH_DB.prepare(`UPDATE users SET status='Active',block_reason='' WHERE id=?`).bind(userId),
        env.BALLAGH_DB.prepare('DELETE FROM blocked_contacts WHERE user_id=?').bind(userId)
      ]);
      return reply(200, {user: publicUser({...target,status:'Active',block_reason:''})});
    }
  }
  match = /^\/api\/admin\/items\/(reports|requests)\/([^/]+)\/status$/.exec(path);
  if (match && request.method === 'PATCH') {
    const [, kind, itemId] = match;
    const data = await jsonBody(request);
    const next = ['Pending','Assigned','In Progress','Finished'].includes(data.status) ? data.status : 'Pending';
    const row = await env.BALLAGH_DB.prepare(`SELECT * FROM ${kind} WHERE id=?`).bind(itemId).first();
    if (!row) return fail(404, 'Not found');
    if (row.status !== next) {
      const actions = [env.BALLAGH_DB.prepare(`UPDATE ${kind} SET status=? WHERE id=?`).bind(next,itemId)];
      if (kind === 'reports') actions.push(env.BALLAGH_DB.prepare(`INSERT INTO report_status_history
        (report_id,old_status,new_status,changed_by) VALUES(?,?,?,?)`)
        .bind(itemId,row.status,next,admin.id));
      if (row.user_id && await env.BALLAGH_DB.prepare('SELECT 1 FROM users WHERE id=?').bind(row.user_id).first()) {
        actions.push(env.BALLAGH_DB.prepare(`INSERT INTO notifications
          (user_id,title,message,related_type,related_id) VALUES(?,?,?,?,?)`)
          .bind(row.user_id,kind === 'reports' ? 'Report status updated' : 'Assistance status updated',
            `${itemId} · ${next}`,kind,itemId));
      }
      if (kind === 'reports') actions.push(env.BALLAGH_DB.prepare(`UPDATE explore_reports
        SET updated_at=CURRENT_TIMESTAMP WHERE report_id=?`).bind(itemId));
      await env.BALLAGH_DB.batch(actions);
      row.status = next;
    }
    return reply(200, {item: kind === 'reports' ? await hydratedReport(row, env) : requestRow(row)});
  }
  return fail(404, 'API route not found.');
}
async function profileWrite(request, env, path) {
  const user = await requireUser(request, env);
  const data = await jsonBody(request);
  if (path === '/api/me' && request.method === 'PATCH') {
    const password = String(data.confirmPassword ?? '');
    if (!(await verifyPassword(password, user.password_hash, env)) &&
      !(await legacyPassword(request, env, user, password))) {
      return fail(400, 'Password confirmation is incorrect.');
    }
    const name = String(data.name ?? user.name).trim();
    const email = String(data.email ?? user.email).trim().toLowerCase();
    if (!name) return fail(400, 'Name is required.');
    if (!validEmail(email)) return fail(400, 'Invalid email.');
    if (await env.BALLAGH_DB.prepare('SELECT 1 FROM users WHERE id<>? AND email=?')
      .bind(user.id,email).first()) return fail(409, 'Email already exists.');
    await env.BALLAGH_DB.prepare('UPDATE users SET name=?,email=? WHERE id=?')
      .bind(name,email,user.id).run();
    return reply(200, {user: publicUser({...user,name,email})});
  }
  if (path === '/api/me/password' && request.method === 'PATCH') {
    const current = String(data.currentPassword ?? '');
    const next = String(data.newPassword ?? '');
    if (!(await verifyPassword(current, user.password_hash, env)) &&
      !(await legacyPassword(request, env, user, current))) {
      return fail(400, 'Current password is incorrect.');
    }
    if (next.length < 4) return fail(400, 'New password must be at least 4 characters.');
    await env.BALLAGH_DB.prepare('UPDATE users SET password_hash=? WHERE id=?')
      .bind(await passwordHash(next, env),user.id).run();
    return reply(200, {ok: true});
  }
  return fail(404, 'API route not found.');
}
async function confirmIncident(request, env, path) {
  const match = /^\/api\/incidents\/([A-Za-z0-9_-]{1,80})\/confirm$/.exec(path);
  if (!match) return fail(404, 'Incident not found');
  const user = await requireUser(request, env);
  const incidentId = match[1];
  if (await env.BALLAGH_DB.prepare('SELECT 1 FROM explore_demo_reports WHERE report_id=?')
    .bind(incidentId).first()) return fail(403, 'Demonstration reports cannot receive confirmations.');
  const report = await env.BALLAGH_DB.prepare(`SELECT r.status FROM explore_reports e
    JOIN reports r ON r.id=e.report_id WHERE r.id=?`).bind(incidentId).first();
  if (!report) return fail(404, 'Incident not found');
  if (report.status === 'Finished') return fail(409, 'Incident is resolved');
  const count = await env.BALLAGH_DB.prepare(`SELECT COUNT(*) AS n FROM explore_confirmations
    WHERE user_id=? AND created_at>=datetime('now','-1 minute')`).bind(user.id).first();
  if (count.n >= 10) {
    const response = fail(429, 'Too many confirmations');
    response.headers.set('Retry-After', '60');
    return response;
  }
  const result = await env.BALLAGH_DB.prepare(`INSERT OR IGNORE INTO explore_confirmations(report_id,user_id)
    VALUES(?,?)`).bind(incidentId,user.id).run();
  const added = result.meta.changes === 1;
  if (added) await env.BALLAGH_DB.prepare(`UPDATE explore_reports SET updated_at=CURRENT_TIMESTAMP
    WHERE report_id=?`).bind(incidentId).run();
  return reply(added ? 201 : 200, {confirmed:true,alreadyConfirmed:!added});
}
const numeric = (value, minimum, maximum) => {
  const number = Number(value);
  if (value === null || value === '' || !Number.isFinite(number) || number < minimum || number > maximum) {
    throw new RangeError('Invalid map coordinates or radius');
  }
  return number;
};
const mask = text => String(text ?? '')
  .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[…]')
  .replace(/(?<!\d)(?:\+?20[ .-]?|0)1[0125](?:[ .-]?\d){8}(?!\d)/g, '[…]')
  .replace(/(?<!\d)\d{14}(?!\d)/g, '[…]');
const status = value => value === 'Finished' ? 'resolved' :
  ['Assigned', 'In Progress'].includes(value) ? 'in-progress' : 'reported';
const kilometers = (a, b, c, d) => {
  const rad = Math.PI / 180;
  const x = Math.sin((c - a) * rad / 2) ** 2 +
    Math.cos(a * rad) * Math.cos(c * rad) * Math.sin((d - b) * rad / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, x)));
};
const publicRow = row => ({
  id: row.id, title: mask(row.title), category: mask(row.category),
  description: mask(row.description), location: mask(row.location),
  governorate: row.governorate, demoDataset: row.demoDataset,
  department: row.department, verification: row.verification,
  severity: row.severity, reportedAt: row.reportedAt,
  updatedAt: row.updatedAt, lat: row.lat, lng: row.lng,
  status: status(row.internalStatus), confirmations: row.confirmations,
  ...(row.distanceKm === undefined ? {} : {distanceKm: row.distanceKm})
});

async function incidents(request, env, path) {
  const url = new URL(request.url);
  const detail = /^\/api\/incidents\/([A-Za-z0-9_-]{1,80})$/.exec(path);
  const nearby = path === '/api/incidents/nearby';
  if (!detail && !nearby && path !== '/api/incidents') return fail(404, 'Incident not found');

  let south, north, west, east, lat, lng, radius;
  try {
    if (detail) {
      // The report ID is bound as a SQL parameter below.
    } else if (nearby) {
      lat = numeric(url.searchParams.get('lat'), -90, 90);
      lng = numeric(url.searchParams.get('lng'), -180, 180);
      radius = numeric(url.searchParams.get('radius') ?? '1', .05, 30);
      const latDelta = radius / 110;
      const lngDelta = Math.min(180, radius / (110 * Math.max(.0001, Math.cos((Math.abs(lat) + latDelta) * Math.PI / 180))));
      south = Math.max(-90, lat - latDelta);
      north = Math.min(90, lat + latDelta);
      west = lng - lngDelta;
      east = lng + lngDelta;
      if (west < -180) west += 360;
      if (east > 180) east -= 360;
    } else {
      south = numeric(url.searchParams.get('south'), -90, 90);
      north = numeric(url.searchParams.get('north'), -90, 90);
      west = numeric(url.searchParams.get('west'), -180, 180);
      east = numeric(url.searchParams.get('east'), -180, 180);
      if (north < south) return fail(400, 'Invalid map bounds');
    }
  } catch (error) {
    return fail(400, error.message);
  }

  const fields = `r.id, r.title, r.issue AS category, r.description,
    COALESCE(d.area,r.governorate) AS location, r.governorate,
    d.dataset AS demoDataset, d.department, d.verification,
    r.priority AS severity, COALESCE(d.created_at,r.created_at) AS reportedAt,
    e.updated_at AS updatedAt, e.latitude AS lat, e.longitude AS lng,
    r.status AS internalStatus,
    COALESCE(d.confirmations,(SELECT COUNT(*) FROM explore_confirmations c WHERE c.report_id=r.id)) AS confirmations`;
  const join = ` FROM explore_reports e JOIN reports r ON r.id=e.report_id
    LEFT JOIN explore_demo_reports d ON d.report_id=r.id`;
  if (detail) {
    const row = await env.BALLAGH_DB.prepare(`SELECT ${fields}, e.public_photo AS photo ${join} WHERE r.id=?`)
      .bind(detail[1]).first();
    if (!row) return fail(404, 'Incident not found');
    const {photo, ...rest} = row;
    const photoBytes = photo ? new Uint8Array(photo) : null;
    const base64 = photoBytes ? btoa(Array.from(photoBytes, byte => String.fromCharCode(byte)).join('')) : null;
    const publicPhoto = await env.BALLAGH_MEDIA.get(`public:${detail[1]}`);
    return reply(200, {incident: {...publicRow(rest),
      photo: publicPhoto || (base64 ? `data:image/jpeg;base64,${base64}` : null)}});
  }

  const demo = url.searchParams.get('demo') === '1';
  let where = `e.latitude BETWEEN ? AND ? AND ${west <= east ? 'e.longitude BETWEEN ? AND ?' : '(e.longitude >= ? OR e.longitude <= ?)'} AND d.report_id IS ${demo ? 'NOT NULL' : 'NULL'}`;
  const values = [south, north, west, east];
  for (const [key, column] of [['category', 'r.issue'], ['severity', 'r.priority']]) {
    const value = url.searchParams.get(key);
    if (value === null) continue;
    if (value.length > 160) return fail(400, 'Invalid filter');
    where += ` AND ${column}=?`;
    values.push(value);
  }
  const selectedStatus = url.searchParams.get('status');
  if (selectedStatus) {
    if (!['resolved', 'reported', 'in-progress', 'active'].includes(selectedStatus)) return fail(400, 'Invalid status');
    if (selectedStatus === 'active') where += ` AND r.status <> 'Finished'`;
    else {
      where += ` AND (CASE WHEN r.status='Finished' THEN 'resolved' WHEN r.status IN ('Assigned','In Progress') THEN 'in-progress' ELSE 'reported' END)=?`;
      values.push(selectedStatus);
    }
  }
  const since = url.searchParams.get('since');
  if (since) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || Number.isNaN(Date.parse(since))) return fail(400, 'Invalid date');
    where += ' AND r.created_at>=?';
    values.push(since);
  }
  const query = `SELECT ${fields} ${join} WHERE ${where} ORDER BY r.created_at DESC,r.id DESC LIMIT 500`;
  const {results} = await env.BALLAGH_DB.prepare(query).bind(...values).all();
  const rows = nearby ? results.map(row => ({...row, distanceKm: kilometers(lat, lng, row.lat, row.lng)}))
    .filter(row => row.distanceKm <= radius).sort((a, b) => a.distanceKm - b.distanceKm || a.id.localeCompare(b.id)) : results;
  return reply(200, {incidents: rows.slice(0, 200).map(publicRow), truncated: rows.length > 200});
}

export default {
  async fetch(request, env) {
    const path = new URL(request.url).pathname;
    try {
      if (request.method === 'GET' && path === '/api/health') {
        const result = await env.BALLAGH_DB.prepare('SELECT 1 AS ok').first();
        return reply(result?.ok === 1 ? 200 : 503, {status: result?.ok === 1 ? 'ready' : 'unavailable'});
      }
      if (path.startsWith('/api/auth/')) return await auth(request, env, path);
      if (request.method === 'POST' && path.startsWith('/api/tow/')) return await towRoute(request, env, path);
      if (request.method === 'GET' && (path === '/api/incidents' || path.startsWith('/api/incidents/'))) {
        return await incidents(request, env, path);
      }
      if (request.method === 'GET' && (path.startsWith('/api/me') || path.startsWith('/api/admin'))) {
        return await readAccount(request, env, path);
      }
      if (request.method === 'POST' && (path === '/api/reports' || path === '/api/requests')) {
        return await writeItem(request, env, path);
      }
      if (['POST', 'PATCH'].includes(request.method) && path.startsWith('/api/admin/')) {
        return await adminWrite(request, env, path);
      }
      if (request.method === 'PATCH' && (path === '/api/me' || path === '/api/me/password')) {
        return await profileWrite(request, env, path);
      }
      if (request.method === 'POST' && /^\/api\/incidents\/.+\/confirm$/.test(path)) {
        return await confirmIncident(request, env, path);
      }
      return fail(503, 'The Cloudflare API migration is still in staging.');
    } catch (error) {
      if (error instanceof ApiError) return fail(error.status, error.message);
      console.error('D1 staging API error', error);
      return fail(500, 'The API request failed.');
    }
  }
};
