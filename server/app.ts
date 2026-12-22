import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express, { Express, Request, Response } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { DatabaseSync } from 'node:sqlite';
import {
  SURVEY_DESCRIPTION,
  SURVEY_QUESTIONS,
  SURVEY_TITLE,
  sanitizeLocation,
  validateSurveyAnswers,
} from '../shared/survey.js';
import {
  ALLOWED_ADMIN_EMAIL,
  AuthenticatedRequest,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  buildAdminSessionCookieOptions,
  createOAuthClient,
  createSessionToken,
  createSignedState,
  getRedirectUri,
  isAllowedAdminEmail,
  isOAuthConfigured,
  requireAdmin,
  verifySessionToken,
  verifySignedState,
} from './auth.js';
import { getDb, getSurveyResponseById, insertSurveyResponse, listSurveyResponses } from './db.js';
import {
  buildSurveySummary,
  citySummaryToCsv,
  citySummaryToExcelBuffer,
  questionSummaryToCsv,
  questionSummaryToExcelBuffer,
  responsesToCsv,
  responsesToExcelBuffer,
} from './export.js';
import { detectCityFromIp, reverseGeocodeCity } from './location.js';

export interface CreateAppOptions {
  db?: DatabaseSync;
  oauthClientFactory?: (redirectUri: string) => OAuth2Client;
  staticDir?: string;
}

function filterSurveyResponses(
  allResponses: ReturnType<typeof listSurveyResponses>,
  query: Request['query']
) {
  const search = typeof query.search === 'string' ? query.search.trim().toLowerCase() : '';
  const cityFilter = typeof query.city === 'string' ? query.city.trim().toLowerCase() : '';
  const sourceFilter = typeof query.source === 'string' ? query.source.trim() : '';

  return allResponses.filter((r) => {
    if (cityFilter) {
      const locStr = [r.city, r.state, r.country].filter(Boolean).join(', ').toLowerCase();
      if (cityFilter === '__none__' || cityFilter === 'not detected') {
        if (locStr !== '') return false;
      } else if (!locStr.includes(cityFilter)) {
        return false;
      }
    }

    if (sourceFilter) {
      if (sourceFilter === 'Unavailable') {
        if (r.locationSource !== null) return false;
      } else if (r.locationSource !== sourceFilter) {
        return false;
      }
    }

    if (search) {
      const joinAns = (a: string[] | string) => (Array.isArray(a) ? a.join(' ') : a);
      const haystack = [
        r.id,
        r.city || '',
        r.state || '',
        r.country || '',
        r.locationSource || '',
        joinAns(r.q1),
        joinAns(r.q2),
        joinAns(r.q3),
        joinAns(r.q4),
        joinAns(r.q5),
        joinAns(r.q6),
        joinAns(r.q7),
        joinAns(r.q8),
        joinAns(r.q9),
        joinAns(r.q10),
        joinAns(r.q11),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(search)) return false;
    }

    return true;
  });
}

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '64kb' }));
  app.use(cookieParser());

  const getDatabase = () => options.db || getDb();
  const makeOAuthClient = options.oauthClientFactory || createOAuthClient;

  // Health & public survey definition
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  app.get('/api/survey', (_req: Request, res: Response) => {
    res.json({
      title: SURVEY_TITLE,
      description: SURVEY_DESCRIPTION,
      questions: SURVEY_QUESTIONS,
    });
  });

  // Location detection endpoints (privacy-preserving: never stores coords or raw IP)
  app.post('/api/location/reverse', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const lat = Number(req.body?.lat);
    const lon = Number(req.body?.lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) {
      res.status(400).json({ error: 'Invalid coordinates' });
      return;
    }
    const loc = await reverseGeocodeCity(lat, lon);
    res.json(loc);
  });

  app.get('/api/location/ip', async (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const loc = await detectCityFromIp(req);
    res.json(loc);
  });

  // Public survey submission
  app.post('/api/responses', (req: Request, res: Response) => {
    const validation = validateSurveyAnswers(req.body?.answers);
    if (!validation.valid) {
      res.status(400).json({
        error: 'Please answer all required questions before submitting.',
        fieldErrors: validation.errors,
      });
      return;
    }

    const location = sanitizeLocation(req.body?.location);
    const record = insertSurveyResponse(validation.answers, location, getDatabase());

    res.status(201).json({
      id: record.id,
      submittedAt: record.submittedAt,
      message: 'Your response has been recorded.',
    });
  });

  // Google OAuth endpoints
  app.get('/api/auth/me', (req: Request, res: Response) => {
    const token = req.cookies?.[SESSION_COOKIE_NAME];
    const session = verifySessionToken(token);
    if (!session || !isAllowedAdminEmail(session.email)) {
      res.json({
        authenticated: false,
        oauthConfigured: isOAuthConfigured(),
      });
      return;
    }

    res.json({
      authenticated: true,
      email: session.email,
      name: session.name,
      picture: session.picture,
      oauthConfigured: isOAuthConfigured(),
    });
  });

  app.get('/api/auth/google', (req: Request, res: Response) => {
    if (!isOAuthConfigured() && !options.oauthClientFactory) {
      res.redirect('/admin?error=oauth_not_configured');
      return;
    }

    const redirectUri = getRedirectUri(req);
    const client = makeOAuthClient(redirectUri);
    const state = crypto.randomBytes(24).toString('hex');
    const signedState = createSignedState(state);

    res.cookie(OAUTH_STATE_COOKIE_NAME, signedState, {
      httpOnly: true,
      sameSite: 'lax',
      secure: buildAdminSessionCookieOptions(req).secure,
      path: '/',
      maxAge: 10 * 60 * 1000,
    });

    const authUrl = client.generateAuthUrl({
      access_type: 'online',
      scope: ['openid', 'email', 'profile'],
      prompt: 'select_account',
      state,
    });

    res.redirect(authUrl);
  });

  app.get('/api/auth/google/callback', async (req: Request, res: Response) => {
    const errorParam = typeof req.query.error === 'string' ? req.query.error : '';
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const stateCookie = req.cookies?.[OAUTH_STATE_COOKIE_NAME];

    res.clearCookie(OAUTH_STATE_COOKIE_NAME, { path: '/' });

    if (errorParam) {
      res.redirect(`/admin?error=${encodeURIComponent(errorParam)}`);
      return;
    }

    if (!code || !verifySignedState(stateCookie, state)) {
      res.redirect('/admin?error=invalid_state');
      return;
    }

    try {
      const redirectUri = getRedirectUri(req);
      const client = makeOAuthClient(redirectUri);
      const { tokens } = await client.getToken(code);
      if (!tokens.id_token) {
        res.redirect('/admin?error=missing_id_token');
        return;
      }

      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: process.env.GOOGLE_CLIENT_ID?.trim(),
      });
      const payload = ticket.getPayload();

      if (!payload || !payload.email || payload.email_verified !== true) {
        res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
        res.redirect('/admin?error=unverified_email');
        return;
      }

      if (!isAllowedAdminEmail(payload.email)) {
        res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
        res.redirect('/admin?error=unauthorized_account');
        return;
      }

      const sessionToken = createSessionToken({
        email: payload.email.toLowerCase(),
        name: payload.name || ALLOWED_ADMIN_EMAIL,
        picture: payload.picture || '',
        exp: Date.now() + 24 * 60 * 60 * 1000,
      });

      res.cookie(SESSION_COOKIE_NAME, sessionToken, buildAdminSessionCookieOptions(req));
      res.redirect('/admin');
    } catch {
      res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
      res.redirect('/admin?error=oauth_failed');
    }
  });

  app.post('/api/auth/logout', (_req: Request, res: Response) => {
    res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  });

  // Protected Admin APIs (router-level guard + per-route guard)
  app.use('/api/admin', requireAdmin);

  app.get('/api/admin/responses', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const allResponses = listSurveyResponses(getDatabase());
    const filtered = filterSurveyResponses(allResponses, req.query);

    const summary = buildSurveySummary(filtered);
    const overallSummary = buildSurveySummary(allResponses);

    res.json({
      adminEmail: req.adminUser?.email,
      totalAllResponses: allResponses.length,
      totalFilteredResponses: filtered.length,
      availableCities: overallSummary.citySummary.map((c) => c.label),
      summary,
      responses: filtered,
    });
  });

  app.get('/api/admin/responses/:id', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const id = String(req.params.id || '');
    const record = getSurveyResponseById(id, getDatabase());
    if (!record) {
      res.status(404).json({ error: 'Response not found' });
      return;
    }
    res.json(record);
  });

  app.get('/api/admin/export/csv', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const responses = filterSurveyResponses(listSurveyResponses(getDatabase()), req.query);
    const csv = responsesToCsv(responses);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ceiling-fan-survey-responses-${stamp}.csv"`);
    res.send(csv);
  });

  app.get('/api/admin/export/excel', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const responses = filterSurveyResponses(listSurveyResponses(getDatabase()), req.query);
    const buffer = await responsesToExcelBuffer(responses);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="ceiling-fan-survey-responses-${stamp}.xlsx"`);
    res.send(buffer);
  });

  app.get('/api/admin/export/question-summary/csv', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const responses = filterSurveyResponses(listSurveyResponses(getDatabase()), req.query);
    const csv = questionSummaryToCsv(responses);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ceiling-fan-question-summary-${stamp}.csv"`);
    res.send(csv);
  });

  app.get('/api/admin/export/question-summary/excel', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const responses = filterSurveyResponses(listSurveyResponses(getDatabase()), req.query);
    const buffer = await questionSummaryToExcelBuffer(responses);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="ceiling-fan-question-summary-${stamp}.xlsx"`);
    res.send(buffer);
  });

  app.get('/api/admin/export/city-summary/csv', requireAdmin, (req: AuthenticatedRequest, res: Response) => {
    const responses = filterSurveyResponses(listSurveyResponses(getDatabase()), req.query);
    const csv = citySummaryToCsv(responses);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="ceiling-fan-city-summary-${stamp}.csv"`);
    res.send(csv);
  });

  app.get('/api/admin/export/city-summary/excel', requireAdmin, async (req: AuthenticatedRequest, res: Response) => {
    const responses = filterSurveyResponses(listSurveyResponses(getDatabase()), req.query);
    const buffer = await citySummaryToExcelBuffer(responses);
    const stamp = new Date().toISOString().slice(0, 10);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    );
    res.setHeader('Content-Disposition', `attachment; filename="ceiling-fan-city-summary-${stamp}.xlsx"`);
    res.send(buffer);
  });

  // Serve built client in production / single-server mode
  const clientDist = options.staticDir || path.join(process.cwd(), 'dist', 'client');
  if (fs.existsSync(clientDist)) {
    app.use(express.static(clientDist));
    app.get('*', (req: Request, res: Response, next) => {
      if (req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(clientDist, 'index.html'));
    });
  }

  return app;
}
