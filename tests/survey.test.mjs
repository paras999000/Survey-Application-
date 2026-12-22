import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import ExcelJS from 'exceljs';
import { DatabaseSync } from 'node:sqlite';

// Import compiled server modules from dist/server
import { createApp } from '../dist/server/server/app.js';
import { getDb, closeDb } from '../dist/server/server/db.js';
import { createSessionToken, ALLOWED_ADMIN_EMAIL } from '../dist/server/server/auth.js';
import { SURVEY_QUESTIONS, SURVEY_TITLE } from '../dist/server/shared/survey.js';

function createValidAnswers() {
  return {
    q1: ['High airflow', 'Energy efficiency'],
    q2: ['Excessive noise', 'High electricity consumption'],
    q3: ['Modern aerodynamic design', 'Minimalist premium design'],
    q4: [
      'Mobile application control',
      'Remote control',
      'Timer and sleep mode',
    ],
    q5: ['ABS plastic', 'Aluminium'],
    q6: ['Matte finish'],
    q7: ['Silent operation', 'Energy saving'],
    q8: ['5-star rating'],
    q9: ['3 years', '5 years'],
    q10: ['Very important – should be easy to install without professional assistance'],
    q11: ['₹2,500–₹3,500', '₹3,500–₹5,000'],
  };
}

function startTestServer(oauthEmail = ALLOWED_ADMIN_EMAIL, emailVerified = true) {
  const db = getDb(':memory:');
  const fakeOAuthFactory = () => ({
    generateAuthUrl: ({ state }) =>
      `https://accounts.google.com/o/oauth2/v2/auth?state=${encodeURIComponent(state)}`,
    getToken: async () => ({ tokens: { id_token: 'mock-id-token' } }),
    verifyIdToken: async () => ({
      getPayload: () => ({
        email: oauthEmail,
        email_verified: emailVerified,
        name: 'Test User',
        picture: '',
      }),
    }),
  });

  const app = createApp({
    db,
    oauthClientFactory: fakeOAuthFactory,
  });

  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({
        db,
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

test('Survey API serves all 11 questions with exact heading and options', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    const res = await fetch(`${baseUrl}/api/survey`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.title, SURVEY_TITLE);
    assert.equal(data.questions.length, 11);
    for (const q of data.questions) {
      assert.equal(q.type, 'checkbox', `${q.id} should be multi-select checkbox`);
    }
    assert.equal(data.questions[10].options[1], '₹1,500–₹2,500');
  } finally {
    server.close();
    closeDb();
  }
});

test('Validation rejects empty and partially answered submissions without storing in DB', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    // 1. Submit without answering any question
    const emptyRes = await fetch(`${baseUrl}/api/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: {},
        location: { city: 'Nagpur', state: 'Maharashtra', country: 'India', source: 'GPS' },
      }),
    });
    assert.equal(emptyRes.status, 400);
    const emptyBody = await emptyRes.json();
    assert.equal(Object.keys(emptyBody.fieldErrors).length, 11);

    // 2. Leave one question unanswered + empty Q4
    const incomplete = createValidAnswers();
    incomplete.q4 = [];
    delete incomplete.q9;

    const res = await fetch(`${baseUrl}/api/responses`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        answers: incomplete,
        location: { city: 'Nagpur', state: 'Maharashtra', country: 'India', source: 'GPS' },
      }),
    });
    assert.equal(res.status, 400);
    const err = await res.json();
    assert.ok(err.fieldErrors.q4);
    assert.ok(err.fieldErrors.q9);

    // Ensure zero incomplete submissions entered DB
    const count = db.prepare('SELECT COUNT(*) as c FROM survey_responses').get().c;
    assert.equal(count, 0);
  } finally {
    server.close();
    closeDb();
  }
});

test('Database schema stores only City/State/Country/Source and never coords/IP', async () => {
  const { db, server, baseUrl } = await startTestServer();
  try {
    const columns = db.prepare('PRAGMA table_info(survey_responses)').all().map((c) => c.name);
    for (const forbidden of ['latitude', 'longitude', 'lat', 'lon', 'ip', 'ip_address', 'street', 'address', 'cell_tower']) {
      assert.equal(columns.includes(forbidden), false, `Column ${forbidden} must not exist`);
    }

    // Submit with GPS, IP, Manual, and failed/empty location
    const cases = [
      { city: 'Nagpur', state: 'Maharashtra', country: 'India', source: 'GPS', lat: 21.1458, ip: '1.2.3.4' },
      { city: 'Pune', state: 'Maharashtra', country: 'India', source: 'IP' },
      { city: 'Bengaluru', state: 'Karnataka', country: 'India', source: 'Manual' },
      { city: '', state: '', country: '', source: null },
    ];

    for (const loc of cases) {
      const res = await fetch(`${baseUrl}/api/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: createValidAnswers(),
          location: loc,
        }),
      });
      assert.equal(res.status, 201);
      const body = await res.json();
      assert.ok(body.id);
      assert.ok(body.submittedAt);
    }

    const rows = db.prepare('SELECT * FROM survey_responses').all();
    assert.equal(rows.length, 4);
    assert.deepEqual(JSON.parse(rows[0].q1), createValidAnswers().q1);
    assert.deepEqual(JSON.parse(rows[0].q4), createValidAnswers().q4);
    assert.deepEqual(JSON.parse(rows[0].q11), createValidAnswers().q11);
    assert.equal(rows[3].city, null);
    assert.equal(rows[3].location_source, null);
  } finally {
    server.close();
    closeDb();
  }
});

test('Admin endpoints block unauthenticated and non-admin accounts, allow only parasmakhe666@gmail.com', async () => {
  const { server, baseUrl } = await startTestServer();
  try {
    // 1. Unauthenticated
    for (const endpoint of [
      '/api/admin/responses',
      '/api/admin/export/csv',
      '/api/admin/export/excel',
      '/api/admin/export/question-summary/csv',
      '/api/admin/export/question-summary/excel',
      '/api/admin/export/city-summary/csv',
      '/api/admin/export/city-summary/excel',
    ]) {
      const res = await fetch(`${baseUrl}${endpoint}`);
      assert.equal(res.status, 401, `${endpoint} should return 401 without session`);
    }

    // 2. Forged/non-admin email signed token
    const nonAdminToken = createSessionToken({
      email: 'someone@gmail.com',
      name: 'Other',
      exp: Date.now() + 60000,
    });
    const forbiddenRes = await fetch(`${baseUrl}/api/admin/responses`, {
      headers: { Cookie: `admin_session=${nonAdminToken}` },
    });
    assert.equal(forbiddenRes.status, 403);
  } finally {
    server.close();
    closeDb();
  }
});

test('Google OAuth callback enforces parasmakhe666@gmail.com and enables admin dashboard + CSV/Excel export', async () => {
  // First test unauthorized Google account via OAuth callback
  {
    const { server, baseUrl } = await startTestServer('randomuser@gmail.com', true);
    try {
      const authStart = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
      assert.equal(authStart.status, 302);
      const setCookie = authStart.headers.get('set-cookie');
      const stateCookie = setCookie.split(';')[0];
      const locationHeader = authStart.headers.get('location');
      const state = new URL(locationHeader).searchParams.get('state');

      const cbRes = await fetch(
        `${baseUrl}/api/auth/google/callback?code=abc&state=${encodeURIComponent(state)}`,
        {
          redirect: 'manual',
          headers: { Cookie: stateCookie },
        }
      );
      assert.equal(cbRes.status, 302);
      assert.ok(cbRes.headers.get('location').includes('error=unauthorized_account'));
      const cbCookie = cbRes.headers.get('set-cookie') || '';
      assert.equal(cbCookie.includes('admin_session=ey'), false);
    } finally {
      server.close();
      closeDb();
    }
  }

  // Now test authorized admin account parasmakhe666@gmail.com
  {
    const { server, baseUrl } = await startTestServer(ALLOWED_ADMIN_EMAIL, true);
    try {
      // Submit two responses
      const res1 = await fetch(`${baseUrl}/api/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: createValidAnswers(),
          location: { city: 'Nagpur', state: 'Maharashtra', country: 'India', source: 'GPS' },
        }),
      });
      assert.equal(res1.status, 201);

      const ans2 = createValidAnswers();
      ans2.q1 = ['High airflow'];
      ans2.q4 = ['Voice control', 'Remote control'];
      const res2 = await fetch(`${baseUrl}/api/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: ans2,
          location: { city: 'Pune', state: 'Maharashtra', country: 'India', source: 'IP' },
        }),
      });
      assert.equal(res2.status, 201);

      // Perform OAuth flow
      const authStart = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
      const stateCookie = authStart.headers.get('set-cookie').split(';')[0];
      const state = new URL(authStart.headers.get('location')).searchParams.get('state');

      const cbRes = await fetch(
        `${baseUrl}/api/auth/google/callback?code=valid&state=${encodeURIComponent(state)}`,
        {
          redirect: 'manual',
          headers: { Cookie: stateCookie },
        }
      );
      assert.equal(cbRes.status, 302);
      assert.equal(cbRes.headers.get('location'), '/admin');

      const setCookies = cbRes.headers.getSetCookie();
      const adminCookie = setCookies.find((c) => c.startsWith('admin_session=')).split(';')[0];
      assert.ok(adminCookie);

      // Fetch admin responses + overview + state/city summary + filter by city
      const adminRes = await fetch(`${baseUrl}/api/admin/responses`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(adminRes.status, 200);
      const adminData = await adminRes.json();
      assert.equal(adminData.totalAllResponses, 2);
      assert.equal(adminData.summary.overview.totalResponses, 2);
      assert.equal(adminData.summary.overview.uniqueCities, 2);
      assert.ok(adminData.summary.overview.latestSubmissionAt);
      assert.equal(adminData.summary.overview.topRequirement.label, 'High airflow');
      assert.equal(adminData.summary.citySummary.length, 2);
      assert.equal(adminData.summary.stateSummary.length, 1);
      assert.equal(adminData.summary.stateSummary[0].state, 'Maharashtra');
      assert.equal(adminData.summary.questionSummaries.length, SURVEY_QUESTIONS.length);

      // Submit a 3rd valid response from Bengaluru and confirm live updates
      const ans3 = createValidAnswers();
      const res3 = await fetch(`${baseUrl}/api/responses`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: ans3,
          location: { city: 'Bengaluru', state: 'Karnataka', country: 'India', source: 'GPS' },
        }),
      });
      assert.equal(res3.status, 201);

      const updatedAdminData = await (
        await fetch(`${baseUrl}/api/admin/responses`, {
          headers: { Cookie: adminCookie },
        })
      ).json();
      assert.equal(updatedAdminData.totalAllResponses, 3);
      assert.equal(updatedAdminData.summary.overview.uniqueCities, 3);
      assert.equal(updatedAdminData.summary.stateSummary.length, 2);

      const filteredRes = await fetch(`${baseUrl}/api/admin/responses?city=Nagpur`, {
        headers: { Cookie: adminCookie },
      });
      const filteredData = await filteredRes.json();
      assert.equal(filteredData.totalFilteredResponses, 1);
      assert.equal(filteredData.responses[0].city, 'Nagpur');

      // CSV export (all responses)
      const csvRes = await fetch(`${baseUrl}/api/admin/export/csv`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(csvRes.status, 200);
      const csvText = await csvRes.text();
      assert.ok(csvText.includes('Nagpur'));
      assert.ok(csvText.includes('High airflow; Energy efficiency'));
      assert.ok(csvText.includes('Mobile application control; Remote control; Timer and sleep mode'));
      assert.ok(csvText.includes('₹2,500–₹3,500; ₹3,500–₹5,000'));

      // Excel export (all responses)
      const xlsxRes = await fetch(`${baseUrl}/api/admin/export/excel`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(xlsxRes.status, 200);
      const buf = Buffer.from(await xlsxRes.arrayBuffer());
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load(buf);
      assert.ok(wb.getWorksheet('Responses'));
      assert.ok(wb.getWorksheet('Summary'));
      assert.equal(wb.getWorksheet('Responses').rowCount, 4); // header + 3 responses

      // Question Summary CSV & Excel exports
      const qCsvRes = await fetch(`${baseUrl}/api/admin/export/question-summary/csv`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(qCsvRes.status, 200);
      const qCsvText = await qCsvRes.text();
      assert.ok(qCsvText.includes('Percentage of Respondents (%)'));
      assert.ok(qCsvText.includes('High airflow'));

      const qXlsxRes = await fetch(`${baseUrl}/api/admin/export/question-summary/excel`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(qXlsxRes.status, 200);
      const qWb = new ExcelJS.Workbook();
      await qWb.xlsx.load(Buffer.from(await qXlsxRes.arrayBuffer()));
      assert.ok(qWb.getWorksheet('Question Summary'));

      // City Summary CSV & Excel exports
      const cCsvRes = await fetch(`${baseUrl}/api/admin/export/city-summary/csv`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(cCsvRes.status, 200);
      const cCsvText = await cCsvRes.text();
      assert.ok(cCsvText.includes('Bengaluru'));
      assert.ok(cCsvText.includes('Karnataka'));

      const cXlsxRes = await fetch(`${baseUrl}/api/admin/export/city-summary/excel`, {
        headers: { Cookie: adminCookie },
      });
      assert.equal(cXlsxRes.status, 200);
      const cWb = new ExcelJS.Workbook();
      await cWb.xlsx.load(Buffer.from(await cXlsxRes.arrayBuffer()));
      assert.ok(cWb.getWorksheet('City Summary'));
      assert.ok(cWb.getWorksheet('State Summary'));
    } finally {
      server.close();
      closeDb();
    }
  }
});
