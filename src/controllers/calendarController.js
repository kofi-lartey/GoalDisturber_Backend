import { Integration } from '../models/Integration.js';
import User from '../models/User.js';
import Goal from '../models/Goal.js';
import Checkin from '../models/Checkin.js';
import { ApiError } from '../utils/ApiError.js';
import crypto from 'crypto';

function monthStartDate(startDate, monthIndex) {
  const d = new Date(startDate || Date.now());
  if (Number.isNaN(d.getTime())) return new Date();
  const out = new Date(d);
  out.setMonth(out.getMonth() + monthIndex);
  return out;
}

function toIcsDate(d) {
  const dt = new Date(d);
  const pad = (n) => String(n).padStart(2, '0');
  return `${dt.getUTCFullYear()}${pad(dt.getUTCMonth()+1)}${pad(dt.getUTCDate())}T${pad(dt.getUTCHours())}${pad(dt.getUTCMinutes())}${pad(dt.getUTCSeconds())}Z`;
}

function escapeIcs(text='') {
  return String(text).replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/,/g,'\\,').replace(/;/g,'\\;');
}

async function buildUserEvents(userId, from, to) {
  const goals = await Goal.find({ ownerId: userId, status: 'active' }).lean();
  const events = [];
  for (const g of goals) {
    const base = g.startDate ? new Date(g.startDate) : (g.createdAt ? new Date(g.createdAt) : new Date());
    events.push({
      id: `goal-${g._id}`,
      type: 'goal_start',
      title: `Goal: ${g.title}`,
      start: base.toISOString(),
      end: base.toISOString(),
      goalId: String(g._id),
      source: 'goal-disturber',
    });
    const months = Array.isArray(g?.plan?.months) ? g.plan.months : [];
    months.forEach((m, idx) => {
      const start = monthStartDate(base, idx);
      events.push({
        id: `goal-${g._id}-month-${m.number || idx+1}`,
        type: 'month',
        title: `${g.title} — Month ${m.number || idx+1}${m.title ? `: ${m.title}` : ''}`,
        start: start.toISOString(),
        end: new Date(start.getTime() + 60*60*1000).toISOString(),
        goalId: String(g._id),
        monthNumber: m.number || idx+1,
        source: 'goal-disturber',
      });
    });
  }
  const fromDate = from ? new Date(from) : new Date(Date.now() - 90*86400000);
  const toDate = to ? new Date(to) : new Date(Date.now() + 365*86400000);
  const checkins = await Checkin.find({ userId, createdAt: { $gte: fromDate, $lte: toDate } }).lean();
  for (const c of checkins) {
    events.push({ id: `checkin-${c._id}`, type: 'checkin', title: c.note ? `Check-in: ${c.note}` : 'Check-in', start: new Date(c.createdAt).toISOString(), end: new Date(c.createdAt).toISOString(), goalId: c.goalId ? String(c.goalId) : null, source: 'goal-disturber' });
  }
  return events.filter(e => {
    const t = new Date(e.start).getTime();
    return !Number.isNaN(t) && t >= fromDate.getTime() && t <= toDate.getTime();
  }).sort((a,b)=>new Date(a.start)-new Date(b.start));
}

export const calendarEvents = async (req, res, next) => {
  try {
    const { from, to } = req.query;
    const items = await buildUserEvents(req.user._id, from, to);
    res.json({ items });
  } catch (e) { console.error('Error in calendarEvents:', e); next(e); }
};

export const exportIcs = async (req, res, next) => {
  try {
    const items = await buildUserEvents(req.user._id, req.query.from, req.query.to);
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//GoalDisturber//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
    ];
    for (const ev of items) {
      const uid = `${ev.id}@goaldisturber`;
      const dtStart = toIcsDate(ev.start);
      const dtEnd = toIcsDate(ev.end || ev.start);
      lines.push('BEGIN:VEVENT');
      lines.push(`UID:${escapeIcs(uid)}`);
      lines.push(`DTSTAMP:${toIcsDate(new Date())}`);
      lines.push(`DTSTART:${dtStart}`);
      lines.push(`DTEND:${dtEnd}`);
      lines.push(`SUMMARY:${escapeIcs(ev.title || 'GoalDisturber Event')}`);
      lines.push(`DESCRIPTION:${escapeIcs(`Source: ${ev.source || 'goal-disturber'}`)}`);
      lines.push('END:VEVENT');
    }
    lines.push('END:VCALENDAR');
    res.setHeader('Content-Type', 'text/calendar; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="goal-disturber.ics"');
    res.send(lines.join('\r\n'));
  } catch (e) { console.error('Error in exportIcs:', e); next(e); }
};

function getBaseUrl(req) {
  // Backend base URL only. Falling back to FRONTEND_URL here produced a
  // Google redirect_uri on the Netlify domain where no API route exists.
  return process.env.APP_BASE_URL || `${req.protocol}://${req.get('host')}`;
}

function googleRedirectUri(req) {
  return process.env.GOOGLE_REDIRECT_URI || `${getBaseUrl(req)}/api/v1/integrations/google-calendar/callback`;
}

async function exchangeGoogleToken(params) {
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID || '',
      client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
      ...params,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(`Google token exchange failed (${res.status}): ${data?.error_description || data?.error || 'unknown error'}`);
  }
  return data;
}

function tokenExpiredError(label) {
  return new ApiError(400, `${label} Calendar token expired — reconnect ${label} Calendar`, 'TOKEN_EXPIRED');
}

// A token with no usable refresh path can never recover on its own. Flip the
// integration to 'expired' (and drop the dead tokens) so listIntegrations
// stops reporting it as connected and the UI offers Connect/Reconnect again,
// instead of failing every sync with the record stuck at status='connected'.
async function markIntegrationExpired(integration, reason) {
  integration.status = 'expired';
  integration.set('accessToken', undefined);
  integration.set('refreshToken', undefined);
  const meta = {
    ...(integration.meta || {}),
    tokenExpiredAt: new Date().toISOString(),
    lastTokenError: String(reason || 'token expired').slice(0, 300),
  };
  delete meta.state;
  integration.meta = meta;
  try { await integration.save(); } catch { /* still surface TOKEN_EXPIRED below */ }
}

async function ensureGoogleAccessToken(integration) {
  const expiresAt = integration.meta?.tokenExpiresAt ? Number(integration.meta.tokenExpiresAt) : 0;
  if (integration.accessToken && expiresAt > Date.now() + 60000) return integration.accessToken;
  if (!integration.refreshToken) {
    await markIntegrationExpired(integration, 'no refresh token stored');
    throw tokenExpiredError('Google');
  }
  let data;
  try {
    data = await exchangeGoogleToken({ grant_type: 'refresh_token', refresh_token: integration.refreshToken });
  } catch (e) {
    await markIntegrationExpired(integration, e.message);
    throw tokenExpiredError('Google');
  }
  integration.accessToken = data.access_token;
  if (data.refresh_token) integration.refreshToken = data.refresh_token;
  integration.meta = {
    ...(integration.meta || {}),
    tokenExpiresAt: Date.now() + (data.expires_in ? data.expires_in * 1000 : 3600000),
  };
  await integration.save();
  return integration.accessToken;
}

function microsoftRedirectUri(req) {
  return process.env.MICROSOFT_REDIRECT_URI || `${getBaseUrl(req)}/api/v1/integrations/microsoft-calendar/callback`;
}

async function exchangeMicrosoftToken(params) {
  const res = await fetch('https://login.microsoftonline.com/common/oauth2/v2.0/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: process.env.MICROSOFT_CLIENT_ID || '',
      client_secret: process.env.MICROSOFT_CLIENT_SECRET || '',
      scope: 'offline_access Calendars.ReadWrite',
      ...params,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data?.access_token) {
    throw new Error(`Microsoft token exchange failed (${res.status}): ${data?.error_description || data?.error || 'unknown error'}`);
  }
  return data;
}

async function ensureMicrosoftAccessToken(integration) {
  const expiresAt = integration.meta?.tokenExpiresAt ? Number(integration.meta.tokenExpiresAt) : 0;
  if (integration.accessToken && expiresAt > Date.now() + 60000) return integration.accessToken;
  if (!integration.refreshToken) {
    await markIntegrationExpired(integration, 'no refresh token stored');
    throw tokenExpiredError('Microsoft');
  }
  let data;
  try {
    data = await exchangeMicrosoftToken({ grant_type: 'refresh_token', refresh_token: integration.refreshToken });
  } catch (e) {
    await markIntegrationExpired(integration, e.message);
    throw tokenExpiredError('Microsoft');
  }
  integration.accessToken = data.access_token;
  if (data.refresh_token) integration.refreshToken = data.refresh_token;
  integration.meta = {
    ...(integration.meta || {}),
    tokenExpiresAt: Date.now() + (data.expires_in ? data.expires_in * 1000 : 3600000),
  };
  await integration.save();
  return integration.accessToken;
}

export const googleConnect = async (req, res, next) => {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const redirectUri = googleRedirectUri(req);
    if (!clientId) return res.status(503).json({ error: { code: 'NOT_CONFIGURED', message: 'Google Calendar is not configured. Set GOOGLE_CLIENT_ID and GOOGLE_REDIRECT_URI.' } });
    const state = crypto.randomBytes(16).toString('hex');
    const existing = await Integration.findOne({ userId: req.user._id, provider: 'google-calendar' }).lean();
    await Integration.findOneAndUpdate(
      { userId: req.user._id, provider: 'google-calendar' },
      // Keep a working connection usable if the user abandons this re-consent flow.
      { userId: req.user._id, provider: 'google-calendar', status: existing?.status === 'connected' ? 'connected' : 'pending', meta: { ...(existing?.meta || {}), state } },
      { upsert: true, returnDocument: 'after' }
    );
    const url = `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=${encodeURIComponent('https://www.googleapis.com/auth/calendar.events')}&access_type=offline&prompt=consent&state=${encodeURIComponent(state)}`;
    res.json({ url });
  } catch (e) { console.error('Error in googleConnect:', e); next(e); }
};

export const googleCallback = async (req, res, next) => {
  try {
    const { code, state, error } = req.query;
    const frontend = process.env.FRONTEND_URL || 'http://localhost:5173';
    if (error || !code || !state) return res.redirect(`${frontend}/settings?calendar=google&status=error`);
    const record = await Integration.findOne({ provider: 'google-calendar', 'meta.state': state });
    if (!record) return res.redirect(`${frontend}/settings?calendar=google&status=error`);
    // Exchange the authorization code for real tokens. Previously the code
    // was merely stored and the integration marked "connected" with no
    // usable token, so sync could never actually reach Google.
    try {
      const data = await exchangeGoogleToken({
        code,
        redirect_uri: googleRedirectUri(req),
        grant_type: 'authorization_code',
      });
      record.accessToken = data.access_token;
      if (data.refresh_token) record.refreshToken = data.refresh_token;
      if (!record.refreshToken) console.warn('Google OAuth callback returned no refresh_token; sync will require reconnect after access token expiry, user', String(record.userId));
      const meta = {
        ...(record.meta || {}),
        tokenExpiresAt: Date.now() + (data.expires_in ? data.expires_in * 1000 : 3600000),
        scope: data.scope || null,
        connectedVia: 'oauth-callback',
        refreshTokenMissing: !record.refreshToken,
      };
      delete meta.state;
      record.meta = meta;
      record.status = 'connected';
      record.connectedAt = new Date();
      await record.save();
      return res.redirect(`${frontend}/settings?calendar=google&status=connected`);
    } catch (e) {
      console.error('Google token exchange failed:', e.message);
      record.status = 'pending';
      record.meta = { ...(record.meta || {}), lastTokenError: String(e.message).slice(0, 300) };
      await record.save();
      return res.redirect(`${frontend}/settings?calendar=google&status=error`);
    }
  } catch (e) { console.error('Error in googleCallback:', e); next(e); }
};

export const googleSync = async (req, res, next) => {
  try {
    const integration = await Integration.findOne({ userId: req.user._id, provider: 'google-calendar' });
    if (!integration) throw new ApiError(400, 'Google Calendar not connected', 'NOT_CONNECTED');
    if (integration.status === 'expired') throw tokenExpiredError('Google');
    if (integration.status !== 'connected') throw new ApiError(400, 'Google Calendar not connected', 'NOT_CONNECTED');
    const accessToken = await ensureGoogleAccessToken(integration);
    const items = await buildUserEvents(req.user._id);

    let inserted = 0;
    let skipped = 0;
    let failed = 0;
    for (const ev of items) {
      const start = new Date(ev.start);
      let end = new Date(ev.end || ev.start);
      if (Number.isNaN(end.getTime()) || end <= start) end = new Date(start.getTime() + 30 * 60000);
      const icalUid = `gd-${crypto.createHash('sha256').update(`${req.user._id}:${ev.id}`).digest('hex').slice(0, 32)}@goaldisturber`;
      const body = {
        summary: ev.title || 'GoalDisturber Event',
        description: `Source: ${ev.source || 'goal-disturber'}`,
        start: { dateTime: start.toISOString() },
        end: { dateTime: end.toISOString() },
        iCalUID: icalUid,
        extendedProperties: { private: { goalDisturberId: String(ev.id), source: 'goal-disturber' } },
      };
      try {
        const r = await fetch('https://www.googleapis.com/calendar/v3/calendars/primary/events', {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (r.ok) inserted += 1;
        else if (r.status === 409) skipped += 1; // same iCalUID already on the calendar
        else {
          failed += 1;
          console.error('Google event insert failed:', r.status, await r.text().then((t) => t.slice(0, 300)).catch(() => ''));
        }
      } catch (e) {
        failed += 1;
        console.error('Google event insert error:', e.message);
      }
    }

    integration.meta = {
      ...(integration.meta || {}),
      lastSyncAt: new Date().toISOString(),
      lastSyncCount: items.length,
      lastSyncInserted: inserted,
      lastSyncSkipped: skipped,
      lastSyncFailed: failed,
    };
    await integration.save();
    res.json({
      success: true,
      synced: items.length,
      inserted,
      skipped,
      failed,
      message: `Synced ${items.length} events to Google Calendar (${inserted} inserted, ${skipped} already present${failed ? `, ${failed} failed` : ''}).`,
    });
  } catch (e) {
    if (e?.code === 'TOKEN_EXPIRED') console.warn('googleSync: Google Calendar token expired for user', String(req.user?._id), '— reconnect required');
    else console.error('Error in googleSync:', e);
    next(e);
  }
};

export const microsoftConnect = async (req, res, next) => {
  try {
    const clientId = process.env.MICROSOFT_CLIENT_ID;
    const redirectUri = microsoftRedirectUri(req);
    if (!clientId) return res.status(503).json({ error: { code: 'NOT_CONFIGURED', message: 'Microsoft Calendar is not configured. Set MICROSOFT_CLIENT_ID and MICROSOFT_REDIRECT_URI.' } });
    const state = crypto.randomBytes(16).toString('hex');
    const existing = await Integration.findOne({ userId: req.user._id, provider: 'microsoft-calendar' }).lean();
    await Integration.findOneAndUpdate(
      { userId: req.user._id, provider: 'microsoft-calendar' },
      { userId: req.user._id, provider: 'microsoft-calendar', status: existing?.status === 'connected' ? 'connected' : 'pending', meta: { ...(existing?.meta || {}), state } },
      { upsert: true, returnDocument: 'after' }
    );
    const url = `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?client_id=${encodeURIComponent(clientId)}&response_type=code&redirect_uri=${encodeURIComponent(redirectUri)}&response_mode=query&scope=${encodeURIComponent('offline_access Calendars.ReadWrite')}&state=${encodeURIComponent(state)}`;
    res.json({ url });
  } catch (e) { console.error('Error in microsoftConnect:', e); next(e); }
};

export const microsoftCallback = async (req, res, next) => {
  try {
    const { code, state, error } = req.query;
    const frontend = process.env.FRONTEND_URL || 'http://localhost:5173';
    if (error || !code || !state) return res.redirect(`${frontend}/settings?calendar=microsoft&status=error`);
    const record = await Integration.findOne({ provider: 'microsoft-calendar', 'meta.state': state });
    if (!record) return res.redirect(`${frontend}/settings?calendar=microsoft&status=error`);
    try {
      const data = await exchangeMicrosoftToken({
        code,
        redirect_uri: microsoftRedirectUri(req),
        grant_type: 'authorization_code',
      });
      record.accessToken = data.access_token;
      if (data.refresh_token) record.refreshToken = data.refresh_token;
      if (!record.refreshToken) console.warn('Microsoft OAuth callback returned no refresh_token; sync will require reconnect after access token expiry, user', String(record.userId));
      const meta = {
        ...(record.meta || {}),
        tokenExpiresAt: Date.now() + (data.expires_in ? data.expires_in * 1000 : 3600000),
        scope: data.scope || null,
        connectedVia: 'oauth-callback',
        refreshTokenMissing: !record.refreshToken,
      };
      delete meta.state;
      record.meta = meta;
      record.status = 'connected';
      record.connectedAt = new Date();
      await record.save();
      return res.redirect(`${frontend}/settings?calendar=microsoft&status=connected`);
    } catch (e) {
      console.error('Microsoft token exchange failed:', e.message);
      record.status = 'pending';
      record.meta = { ...(record.meta || {}), lastTokenError: String(e.message).slice(0, 300) };
      await record.save();
      return res.redirect(`${frontend}/settings?calendar=microsoft&status=error`);
    }
  } catch (e) { console.error('Error in microsoftCallback:', e); next(e); }
};

export const microsoftSync = async (req, res, next) => {
  try {
    const integration = await Integration.findOne({ userId: req.user._id, provider: 'microsoft-calendar' });
    if (!integration) throw new ApiError(400, 'Microsoft Calendar not connected', 'NOT_CONNECTED');
    if (integration.status === 'expired') throw tokenExpiredError('Microsoft');
    if (integration.status !== 'connected') throw new ApiError(400, 'Microsoft Calendar not connected', 'NOT_CONNECTED');
    const accessToken = await ensureMicrosoftAccessToken(integration);
    const items = await buildUserEvents(req.user._id);

    let inserted = 0;
    let skipped = 0;
    let failed = 0;
    for (const ev of items) {
      const start = new Date(ev.start);
      let end = new Date(ev.end || ev.start);
      if (Number.isNaN(end.getTime()) || end <= start) end = new Date(start.getTime() + 30 * 60000);
      const icalUid = `gd-${crypto.createHash('sha256').update(`${req.user._id}:${ev.id}`).digest('hex').slice(0, 32)}@goaldisturber`;
      const body = {
        subject: ev.title || 'GoalDisturber Event',
        body: { contentType: 'text', content: `Source: ${ev.source || 'goal-disturber'}` },
        start: { dateTime: start.toISOString(), timeZone: 'UTC' },
        end: { dateTime: end.toISOString(), timeZone: 'UTC' },
        iCalUID: icalUid,
      };
      try {
        const r = await fetch('https://graph.microsoft.com/v1.0/me/events', {
          method: 'POST',
          headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        if (r.ok) inserted += 1;
        else if (r.status === 409) skipped += 1;
        else {
          failed += 1;
          console.error('Microsoft event insert failed:', r.status, await r.text().then((t) => t.slice(0, 300)).catch(() => ''));
        }
      } catch (e) {
        failed += 1;
        console.error('Microsoft event insert error:', e.message);
      }
    }

    integration.meta = {
      ...(integration.meta || {}),
      lastSyncAt: new Date().toISOString(),
      lastSyncCount: items.length,
      lastSyncInserted: inserted,
      lastSyncSkipped: skipped,
      lastSyncFailed: failed,
    };
    await integration.save();
    res.json({
      success: true,
      synced: items.length,
      inserted,
      skipped,
      failed,
      message: `Synced ${items.length} events to Microsoft Calendar (${inserted} inserted, ${skipped} already present${failed ? `, ${failed} failed` : ''}).`,
    });
  } catch (e) {
    if (e?.code === 'TOKEN_EXPIRED') console.warn('microsoftSync: Microsoft Calendar token expired for user', String(req.user?._id), '— reconnect required');
    else console.error('Error in microsoftSync:', e);
    next(e);
  }
};

export const listIntegrations = async (req, res, next) => {
  try {
    const items = await Integration.find({ userId: req.user._id }).select('provider status connectedAt meta.lastSyncAt meta.lastSyncCount updatedAt').lean();
    res.json({ items });
  } catch (e) { console.error('Error in listIntegrations:', e); next(e); }
};

export const disconnectIntegration = async (req, res, next) => {
  try {
    const provider = req.params.provider;
    await Integration.deleteOne({ userId: req.user._id, provider });

    // Clear telegram fields on user if disconnecting telegram
    if (provider === 'telegram') {
      await User.findByIdAndUpdate(req.user._id, {
        telegramChatId: null,
        telegramLinked: false,
        telegramLinkedAt: null,
        $set: { 'settings.notifications.telegram': false },
      });
    }

    res.status(204).send();
  } catch (e) { console.error('Error in disconnectIntegration:', e); next(e); }
};

export const verifyEmail = async (req, res, next) => {
  try { res.json({ success: true }); } catch (e) { console.error('Error in verifyEmail:', e); next(e); }
};

export const telegramLink = async (req, res, next) => {
  try {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000); // 10 min

    // Invalidate previous pending tokens
    await Integration.deleteMany({ userId: req.user._id, provider: 'telegram', status: 'pending' });

    await Integration.findOneAndUpdate(
      { userId: req.user._id, provider: 'telegram' },
      { userId: req.user._id, provider: 'telegram', status: 'pending', meta: { token, expiresAt } },
      { upsert: true, returnDocument: 'after' }
    );

    res.json({ success: true, deepLink: `https://t.me/${process.env.TELEGRAM_BOT_USERNAME || 'GoalDisturberBot'}?start=${token}`, token, expiresAt });
  } catch (e) { console.error('Error in telegramLink:', e); next(e); }
};

export const whatsappOptIn = async (req, res, next) => {
  try {
    const { phone } = req.body;
    if (!phone) throw new ApiError(400, 'phone required', 'VALIDATION_ERROR');
    await Integration.findOneAndUpdate({ userId: req.user._id, provider: 'whatsapp' }, { userId: req.user._id, provider: 'whatsapp', status: 'opted_in', meta: { phone } }, { upsert: true, returnDocument: 'after' });
    res.json({ success: true });
  } catch (e) { console.error('Error in whatsappOptIn:', e); next(e); }
};

export const smsOptIn = async (req, res, next) => {
  try {
    const { phone } = req.body;
    if (!phone) throw new ApiError(400, 'phone required', 'VALIDATION_ERROR');
    await Integration.findOneAndUpdate({ userId: req.user._id, provider: 'sms' }, { userId: req.user._id, provider: 'sms', status: 'opted_in', meta: { phone } }, { upsert: true, returnDocument: 'after' });
    res.json({ success: true });
  } catch (e) { console.error('Error in smsOptIn:', e); next(e); }
};

