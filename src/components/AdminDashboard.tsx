import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDownUp,
  ChevronLeft,
  ChevronRight,
  Download,
  FileSpreadsheet,
  LogOut,
  MapPin,
  RefreshCw,
  Search,
} from 'lucide-react';
import { QuestionId, SURVEY_QUESTIONS, SURVEY_TITLE, SurveyResponseRecord } from '../../shared/survey.ts';
import { SurveySummary } from '../../server/export.js';
import { BarSummaryChart, PieSummaryChart } from './Charts.tsx';

interface AuthMeResponse {
  authenticated: boolean;
  email?: string;
  name?: string;
  picture?: string;
  oauthConfigured: boolean;
}

interface AdminDataResponse {
  adminEmail: string;
  totalAllResponses: number;
  totalFilteredResponses: number;
  availableCities: string[];
  summary: SurveySummary;
  responses: SurveyResponseRecord[];
}

type AdminTab = 'overview' | 'question-summary' | 'location-analytics' | 'table' | 'individual';
type ChartMode = 'pie' | 'bar';

const DEFAULT_BAR_QUESTIONS = new Set<QuestionId>(['q2', 'q3', 'q4']);

const ERROR_MESSAGES: Record<string, string> = {
  unauthorized_account:
    'Access denied. Only the authorized Google account (parasmakhe666@gmail.com) can access the admin dashboard.',
  oauth_not_configured:
    'Google OAuth is not configured yet. Please set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in your .env file and restart the server.',
  unverified_email: 'Your Google account email is not verified.',
  invalid_state: 'Security verification failed (invalid OAuth state). Please try signing in again.',
  oauth_failed: 'Google authentication failed. Please check your OAuth configuration and try again.',
  access_denied: 'Google sign-in was cancelled.',
};

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return iso;
  }
}

function getSourceBadgeClass(source: SurveyResponseRecord['locationSource']): string {
  if (source === 'GPS') return 'adm-badge adm-badge-gps';
  if (source === 'IP') return 'adm-badge adm-badge-ip';
  if (source === 'Manual') return 'adm-badge adm-badge-manual';
  return 'adm-badge';
}

export const AdminDashboard: React.FC = () => {
  const [auth, setAuth] = useState<AuthMeResponse | null>(null);
  const [authLoading, setAuthLoading] = useState(true);

  const [data, setData] = useState<AdminDataResponse | null>(null);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataError, setDataError] = useState('');

  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [search, setSearch] = useState('');
  const [cityFilter, setCityFilter] = useState('');
  const [sourceFilter, setSourceFilter] = useState('');
  const [individualIdx, setIndividualIdx] = useState(0);
  const [citySortOrder, setCitySortOrder] = useState<'desc' | 'asc'>('desc');
  const [chartModes, setChartModes] = useState<Partial<Record<QuestionId, ChartMode>>>({});

  const urlError = useMemo(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('error') || '';
  }, []);

  const checkAuth = useCallback(async () => {
    setAuthLoading(true);
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (res.ok) {
        const json = (await res.json()) as AuthMeResponse;
        setAuth(json);
      } else {
        setAuth({ authenticated: false, oauthConfigured: false });
      }
    } catch {
      setAuth({ authenticated: false, oauthConfigured: false });
    } finally {
      setAuthLoading(false);
    }
  }, []);

  const fetchResponses = useCallback(
    async (silent = false) => {
      if (!silent) setDataLoading(true);
      setDataError('');
      try {
        const params = new URLSearchParams();
        if (search.trim()) params.set('search', search.trim());
        if (cityFilter) params.set('city', cityFilter);
        if (sourceFilter) params.set('source', sourceFilter);

        const res = await fetch(`/api/admin/responses?${params.toString()}`, {
          cache: 'no-store',
        });
        if (res.status === 401 || res.status === 403) {
          setAuth((prev) =>
            prev
              ? { ...prev, authenticated: false }
              : { authenticated: false, oauthConfigured: true }
          );
          return;
        }
        if (!res.ok) {
          throw new Error('Failed to load responses');
        }
        const json = (await res.json()) as AdminDataResponse;
        setData(json);
        setIndividualIdx((prevIdx) =>
          json.responses.length === 0 ? 0 : Math.min(prevIdx, json.responses.length - 1)
        );
      } catch {
        setDataError('Could not load survey responses. Please refresh and try again.');
      } finally {
        if (!silent) setDataLoading(false);
      }
    },
    [search, cityFilter, sourceFilter]
  );

  useEffect(() => {
    void checkAuth();
  }, [checkAuth]);

  useEffect(() => {
    if (!auth?.authenticated) return;
    void fetchResponses(false);

    // Automatically keep charts & counts synced when new responses arrive
    const intervalId = window.setInterval(() => {
      void fetchResponses(true);
    }, 15000);
    const onFocus = () => void fetchResponses(true);
    window.addEventListener('focus', onFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
    };
  }, [auth?.authenticated, fetchResponses]);

  const handleLogout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' });
    setData(null);
    setAuth((prev) => (prev ? { ...prev, authenticated: false } : null));
  };

  const buildExportUrl = (
    endpoint:
      | 'csv'
      | 'excel'
      | 'question-summary/csv'
      | 'question-summary/excel'
      | 'city-summary/csv'
      | 'city-summary/excel'
  ) => {
    const params = new URLSearchParams();
    if (search.trim()) params.set('search', search.trim());
    if (cityFilter) params.set('city', cityFilter);
    if (sourceFilter) params.set('source', sourceFilter);
    const qs = params.toString();
    return `/api/admin/export/${endpoint}${qs ? `?${qs}` : ''}`;
  };

  const sortedCities = useMemo(() => {
    const list = [...(data?.summary.citySummary || [])];
    list.sort((a, b) => {
      const diff = citySortOrder === 'desc' ? b.count - a.count : a.count - b.count;
      return diff !== 0 ? diff : a.label.localeCompare(b.label);
    });
    return list;
  }, [data?.summary.citySummary, citySortOrder]);

  if (authLoading) {
    return (
      <div className="adm-page">
        <div className="adm-login-wrap">
          <div className="adm-login-card">
            <div className="gf-header-accent" />
            <div className="adm-login-body">
              <p>Checking admin session...</p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (!auth?.authenticated) {
    const showRedError =
      urlError && !(urlError === 'oauth_not_configured' && !auth?.oauthConfigured);
    const errorMsg = showRedError
      ? ERROR_MESSAGES[urlError] || `Authentication error: ${urlError}`
      : '';

    return (
      <div className="adm-page">
        <div className="adm-login-wrap">
          <div className="adm-login-card" data-testid="admin-login-card">
            <div className="gf-header-accent" />
            <div className="adm-login-body">
              <h1>Admin Response Dashboard</h1>
              <p>{SURVEY_TITLE}</p>

              {errorMsg && (
                <div className="adm-alert adm-alert-error" role="alert">
                  {errorMsg}
                </div>
              )}

              {!auth?.oauthConfigured && (
                <div className="adm-alert adm-alert-info">
                  <strong>Google OAuth Setup Required</strong>
                  <ol style={{ margin: '8px 0 0', paddingLeft: '18px' }}>
                    <li>
                      Open{' '}
                      <a
                        href="https://console.cloud.google.com/apis/credentials"
                        target="_blank"
                        rel="noreferrer"
                      >
                        Google Cloud Console Credentials
                      </a>{' '}
                      and create an <strong>OAuth client ID</strong> (Web application).
                    </li>
                    <li>
                      Add Authorized redirect URI:{' '}
                      <code>{window.location.origin}/api/auth/google/callback</code>
                    </li>
                    <li>
                      Paste <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> into{' '}
                      <code>.env</code> and restart the server.
                    </li>
                  </ol>
                </div>
              )}

              <a
                href={auth?.oauthConfigured ? '/api/auth/google' : undefined}
                aria-disabled={!auth?.oauthConfigured}
                onClick={(e) => {
                  if (!auth?.oauthConfigured) e.preventDefault();
                }}
                className="adm-google-btn"
                style={
                  auth?.oauthConfigured
                    ? undefined
                    : { opacity: 0.55, cursor: 'not-allowed', pointerEvents: 'none' }
                }
                data-testid="google-signin-btn"
              >
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
                  <path
                    fill="#EA4335"
                    d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                  />
                  <path
                    fill="#4285F4"
                    d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                  />
                  <path
                    fill="#34A853"
                    d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                  />
                </svg>
                <span>Sign in with Google</span>
              </a>

              <p style={{ marginTop: '16px', marginBottom: 0, fontSize: '12px' }}>
                Restricted to authorized admin account: <strong>parasmakhe666@gmail.com</strong>
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const responses = data?.responses || [];
  const currentResponse = responses[individualIdx] || null;
  const totalAll = data?.totalAllResponses ?? 0;
  const totalFiltered = data?.totalFilteredResponses ?? 0;
  const overview = data?.summary.overview;

  return (
    <div className="adm-page" data-testid="admin-dashboard">
      <header className="adm-topbar">
        <div className="adm-brand">
          <div className="adm-brand-badge" aria-hidden="true">
            F
          </div>
          <div>
            <h1>{SURVEY_TITLE}</h1>
            <div className="adm-brand-sub">Admin Response &amp; Analytics Dashboard</div>
          </div>
        </div>

        <div className="adm-user-bar">
          <div className="adm-user-pill">
            {auth.picture && <img className="adm-user-avatar" src={auth.picture} alt="" />}
            <span>{auth.email}</span>
          </div>
          <a href="/" className="adm-btn-outline" style={{ textDecoration: 'none' }}>
            View Form
          </a>
          <button type="button" className="adm-btn-outline" onClick={handleLogout}>
            <LogOut size={15} />
            <span>Sign out</span>
          </button>
        </div>
      </header>

      <main className="adm-main">
        <div className="adm-summary-header">
          <div className="gf-header-accent" />
          <div className="adm-summary-header-top">
            <div>
              <h2 className="adm-count-title" data-testid="total-responses-count">
                {totalAll} {totalAll === 1 ? 'response' : 'responses'}
              </h2>
              {totalFiltered !== totalAll && (
                <p className="adm-count-sub">
                  Showing {totalFiltered} matching current filters
                </p>
              )}
            </div>

            <div className="adm-export-group">
              <button
                type="button"
                className="adm-btn-outline"
                onClick={() => void fetchResponses(false)}
                title="Refresh responses"
              >
                <RefreshCw size={15} />
                <span>Refresh</span>
              </button>
              <a
                href={buildExportUrl('csv')}
                className="adm-btn-outline"
                style={{ textDecoration: 'none' }}
                data-testid="export-csv-btn"
              >
                <Download size={15} />
                <span>Export Responses (CSV)</span>
              </a>
              <a
                href={buildExportUrl('excel')}
                className="adm-btn-outline"
                style={{ textDecoration: 'none' }}
                data-testid="export-excel-btn"
              >
                <FileSpreadsheet size={15} />
                <span>Export Responses (Excel)</span>
              </a>
            </div>
          </div>

          <div className="adm-tabs" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'overview'}
              className={`adm-tab ${activeTab === 'overview' ? 'active' : ''}`}
              onClick={() => setActiveTab('overview')}
            >
              Overview
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'question-summary'}
              className={`adm-tab ${activeTab === 'question-summary' ? 'active' : ''}`}
              onClick={() => setActiveTab('question-summary')}
            >
              Question Summary
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'location-analytics'}
              className={`adm-tab ${activeTab === 'location-analytics' ? 'active' : ''}`}
              onClick={() => setActiveTab('location-analytics')}
            >
              Location Analytics
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'table'}
              className={`adm-tab ${activeTab === 'table' ? 'active' : ''}`}
              onClick={() => setActiveTab('table')}
            >
              Responses Table
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'individual'}
              className={`adm-tab ${activeTab === 'individual' ? 'active' : ''}`}
              onClick={() => setActiveTab('individual')}
            >
              Individual
            </button>
          </div>
        </div>

        {/* Search and Filter Controls */}
        <div className="adm-filter-card">
          <div className="adm-search-wrap">
            <Search size={15} className="adm-search-icon" />
            <input
              type="search"
              className="adm-search-input"
              placeholder="Search by response ID, city, state, or answer..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              data-testid="admin-search-input"
            />
          </div>

          <select
            className="adm-select"
            aria-label="Filter by city"
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            data-testid="admin-city-filter"
          >
            <option value="">All cities</option>
            {(data?.availableCities || []).map((city) => (
              <option key={city} value={city === 'Not detected' ? '__none__' : city}>
                {city}
              </option>
            ))}
          </select>

          <select
            className="adm-select"
            aria-label="Filter by location source"
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value)}
            data-testid="admin-source-filter"
          >
            <option value="">All location sources</option>
            <option value="GPS">GPS</option>
            <option value="IP">IP</option>
            <option value="Manual">Manual</option>
            <option value="Unavailable">Not detected</option>
          </select>

          {(search || cityFilter || sourceFilter) && (
            <button
              type="button"
              className="adm-btn-outline"
              onClick={() => {
                setSearch('');
                setCityFilter('');
                setSourceFilter('');
              }}
            >
              Reset
            </button>
          )}
        </div>

        {dataError && (
          <div className="adm-alert adm-alert-error" role="alert">
            {dataError}
          </div>
        )}

        {dataLoading && !data ? (
          <div className="adm-empty">Loading survey responses...</div>
        ) : totalFiltered === 0 ? (
          <div className="adm-empty" data-testid="empty-responses-state">
            {totalAll === 0
              ? 'No responses yet. Valid submissions will automatically appear here.'
              : 'No responses match the selected search or filters.'}
          </div>
        ) : activeTab === 'overview' && data && overview ? (
          <div data-testid="tab-overview">
            <div className="adm-kpi-grid">
              <div className="adm-kpi-card">
                <div className="adm-kpi-label">Total Valid Responses</div>
                <div className="adm-kpi-value">{overview.totalResponses}</div>
                <div className="adm-kpi-sub">All mandatory questions completed</div>
              </div>

              <div className="adm-kpi-card">
                <div className="adm-kpi-label">Unique Cities</div>
                <div className="adm-kpi-value">{overview.uniqueCities}</div>
                <div className="adm-kpi-sub">Distinct respondent cities recorded</div>
              </div>

              <div className="adm-kpi-card">
                <div className="adm-kpi-label">Latest Submission</div>
                <div className="adm-kpi-value-sm">{formatDateTime(overview.latestSubmissionAt)}</div>
                <div className="adm-kpi-sub">Most recent recorded response</div>
              </div>

              <div className="adm-kpi-card">
                <div className="adm-kpi-label">Most Selected Requirement (Q1)</div>
                <div className="adm-kpi-value-sm">
                  {overview.topRequirement ? overview.topRequirement.label : '—'}
                </div>
                {overview.topRequirement && (
                  <div className="adm-kpi-sub">
                    {overview.topRequirement.count} responses ({overview.topRequirement.percentage}%)
                  </div>
                )}
              </div>

              <div className="adm-kpi-card">
                <div className="adm-kpi-label">Most Preferred Fan Design (Q3)</div>
                <div className="adm-kpi-value-sm">
                  {overview.topDesign ? overview.topDesign.label : '—'}
                </div>
                {overview.topDesign && (
                  <div className="adm-kpi-sub">
                    {overview.topDesign.count} responses ({overview.topDesign.percentage}%)
                  </div>
                )}
              </div>

              <div className="adm-kpi-card">
                <div className="adm-kpi-label">Most Preferred Budget (Q11)</div>
                <div className="adm-kpi-value-sm">
                  {overview.topBudget ? overview.topBudget.label : '—'}
                </div>
                {overview.topBudget && (
                  <div className="adm-kpi-sub">
                    {overview.topBudget.count} responses ({overview.topBudget.percentage}%)
                  </div>
                )}
              </div>
            </div>

            <div className="adm-chart-card">
              <h3 className="adm-chart-title">Top Cities Snapshot</h3>
              <p className="adm-chart-sub">
                Live breakdown of collected responses by city ({overview.totalResponses} total)
              </p>
              <BarSummaryChart
                items={data.summary.citySummary.slice(0, 8).map((c) => ({
                  label: c.label,
                  count: c.count,
                  percentage: c.percentage,
                }))}
              />
            </div>
          </div>
        ) : activeTab === 'question-summary' && data ? (
          <div data-testid="tab-question-summary">
            <div className="adm-section-toolbar">
              <div>
                <h3 className="adm-section-heading">Question-wise Response Summary</h3>
                <p className="adm-section-sub">
                  Charts update automatically from database records ({data.summary.totalResponses} responses)
                </p>
              </div>
              <div className="adm-export-group">
                <a
                  href={buildExportUrl('question-summary/csv')}
                  className="adm-btn-outline"
                  style={{ textDecoration: 'none' }}
                  data-testid="export-qsummary-csv-btn"
                >
                  <Download size={15} />
                  <span>Question Summary (CSV)</span>
                </a>
                <a
                  href={buildExportUrl('question-summary/excel')}
                  className="adm-btn-outline"
                  style={{ textDecoration: 'none' }}
                  data-testid="export-qsummary-excel-btn"
                >
                  <FileSpreadsheet size={15} />
                  <span>Question Summary (Excel)</span>
                </a>
              </div>
            </div>

            {data.summary.questionSummaries.map((q) => {
              const defaultMode: ChartMode = DEFAULT_BAR_QUESTIONS.has(q.id) ? 'bar' : 'pie';
              const mode = chartModes[q.id] || defaultMode;
              const chartItems = q.options.map((o) => ({
                label: o.option,
                count: o.count,
                percentage: o.percentage,
              }));

              return (
                <div key={q.id} className="adm-chart-card" data-testid={`summary-card-${q.id}`}>
                  <div className="adm-chart-header">
                    <div>
                      <h3 className="adm-chart-title">
                        Q{q.number}. {q.title}
                      </h3>
                      <p className="adm-chart-sub" style={{ marginBottom: 0 }}>
                        {q.totalRespondents} {q.totalRespondents === 1 ? 'response' : 'responses'} ·{' '}
                        {q.totalSelections} total selections
                      </p>
                    </div>
                    <div className="adm-chart-toggle" role="group" aria-label={`Chart style for Q${q.number}`}>
                      <button
                        type="button"
                        className={mode === 'pie' ? 'active' : ''}
                        onClick={() => setChartModes((prev) => ({ ...prev, [q.id]: 'pie' }))}
                      >
                        Pie
                      </button>
                      <button
                        type="button"
                        className={mode === 'bar' ? 'active' : ''}
                        onClick={() => setChartModes((prev) => ({ ...prev, [q.id]: 'bar' }))}
                      >
                        Bar
                      </button>
                    </div>
                  </div>

                  {mode === 'pie' ? (
                    <PieSummaryChart items={chartItems} totalRespondents={q.totalRespondents} />
                  ) : (
                    <BarSummaryChart items={chartItems} />
                  )}

                  {q.type === 'checkbox' && (
                    <p className="adm-multiselect-note">
                      Multiple selections allowed — each selected option is counted separately, so percentages may add up to more than 100%.
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        ) : activeTab === 'location-analytics' && data ? (
          <div data-testid="tab-location-analytics">
            <div className="adm-section-toolbar">
              <div>
                <h3 className="adm-section-heading">Location Analytics</h3>
                <p className="adm-section-sub">
                  City-wise and state-wise breakdown from collected submissions
                </p>
              </div>
              <div className="adm-export-group">
                <a
                  href={buildExportUrl('city-summary/csv')}
                  className="adm-btn-outline"
                  style={{ textDecoration: 'none' }}
                  data-testid="export-csummary-csv-btn"
                >
                  <Download size={15} />
                  <span>City Summary (CSV)</span>
                </a>
                <a
                  href={buildExportUrl('city-summary/excel')}
                  className="adm-btn-outline"
                  style={{ textDecoration: 'none' }}
                  data-testid="export-csummary-excel-btn"
                >
                  <FileSpreadsheet size={15} />
                  <span>City Summary (Excel)</span>
                </a>
              </div>
            </div>

            <div className="adm-chart-card">
              <h3 className="adm-chart-title">Responses by City (Pie Chart)</h3>
              <p className="adm-chart-sub">
                {data.summary.totalResponses} total responses across {data.summary.overview.uniqueCities} unique cities
              </p>
              <PieSummaryChart
                items={data.summary.citySummary.map((c) => ({
                  label: c.label,
                  count: c.count,
                  percentage: c.percentage,
                }))}
                totalRespondents={data.summary.totalResponses}
              />
            </div>

            {(() => {
              const hasAnyState = data.summary.stateSummary.some((s) => s.state !== 'Not detected');
              return (
                <div className={hasAnyState ? 'adm-two-col' : undefined}>
                  <div className="adm-chart-card">
                    <h3 className="adm-chart-title">Responses by City (Bar Chart)</h3>
                    <p className="adm-chart-sub">Number and share of submissions per city</p>
                    <BarSummaryChart
                      items={data.summary.citySummary.map((c) => ({
                        label: c.label,
                        count: c.count,
                        percentage: c.percentage,
                      }))}
                    />
                  </div>

                  {hasAnyState && (
                    <div className="adm-chart-card">
                      <h3 className="adm-chart-title">State-wise Summary</h3>
                      <p className="adm-chart-sub">Responses grouped by state / region</p>
                      <BarSummaryChart
                        items={data.summary.stateSummary.map((s) => ({
                          label: s.country && s.state !== 'Not detected' ? `${s.state}, ${s.country}` : s.state,
                          count: s.count,
                          percentage: s.percentage,
                        }))}
                      />
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="adm-table-card">
              <div
                style={{
                  padding: '14px 18px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  borderBottom: '1px solid var(--gf-border)',
                }}
              >
                <div>
                  <h3 className="adm-section-heading">City Response Table</h3>
                  <p className="adm-section-sub">
                    Sorted by {citySortOrder === 'desc' ? 'highest' : 'lowest'} response count
                  </p>
                </div>
                <button
                  type="button"
                  className="adm-btn-outline"
                  onClick={() => setCitySortOrder((prev) => (prev === 'desc' ? 'asc' : 'desc'))}
                  data-testid="sort-city-table-btn"
                >
                  <ArrowDownUp size={15} />
                  <span>
                    Sort: {citySortOrder === 'desc' ? 'Highest to Lowest' : 'Lowest to Highest'}
                  </span>
                </button>
              </div>
              <div className="adm-table-scroll">
                <table className="adm-table" data-testid="city-summary-table">
                  <thead>
                    <tr>
                      <th>City</th>
                      <th>State</th>
                      <th>Country</th>
                      <th>Response Count</th>
                      <th>Percentage</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sortedCities.map((c) => (
                      <tr key={c.label}>
                        <td>{c.city || 'Not detected'}</td>
                        <td>{c.state || '—'}</td>
                        <td>{c.country || '—'}</td>
                        <td>{c.count}</td>
                        <td>{c.percentage}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        ) : activeTab === 'table' ? (
          <div className="adm-table-card">
            <div className="adm-table-scroll">
              <table className="adm-table" data-testid="responses-table">
                <thead>
                  <tr>
                    <th>Submitted At</th>
                    <th>City</th>
                    <th>State</th>
                    <th>Country</th>
                    <th>Source</th>
                    <th>Response ID</th>
                    {SURVEY_QUESTIONS.map((q) => (
                      <th key={q.id} title={q.title}>
                        Q{q.number}
                      </th>
                    ))}
                    <th>Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {responses.map((r, index) => (
                    <tr key={r.id}>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(r.submittedAt)}</td>
                      <td>{r.city || '—'}</td>
                      <td>{r.state || '—'}</td>
                      <td>{r.country || '—'}</td>
                      <td>
                        <span className={getSourceBadgeClass(r.locationSource)}>
                          {r.locationSource || 'None'}
                        </span>
                      </td>
                      <td style={{ fontFamily: 'monospace', fontSize: '12px' }}>
                        {r.id.slice(0, 8)}…
                      </td>
                      {SURVEY_QUESTIONS.map((q) => {
                        const ans = r[q.id];
                        return <td key={q.id}>{Array.isArray(ans) ? ans.join(', ') : ans}</td>;
                      })}
                      <td>
                        <button
                          type="button"
                          className="gf-text-link-btn"
                          onClick={() => {
                            setIndividualIdx(index);
                            setActiveTab('individual');
                          }}
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          currentResponse && (
            <div>
              <div className="adm-individual-nav">
                <div className="adm-stepper">
                  <button
                    type="button"
                    className="adm-icon-btn"
                    aria-label="Previous response"
                    disabled={individualIdx <= 0}
                    onClick={() => setIndividualIdx((i) => Math.max(0, i - 1))}
                  >
                    <ChevronLeft size={18} />
                  </button>
                  <span style={{ fontSize: '14px', fontWeight: 500 }}>
                    {individualIdx + 1} of {responses.length}
                  </span>
                  <button
                    type="button"
                    className="adm-icon-btn"
                    aria-label="Next response"
                    disabled={individualIdx >= responses.length - 1}
                    onClick={() => setIndividualIdx((i) => Math.min(responses.length - 1, i + 1))}
                  >
                    <ChevronRight size={18} />
                  </button>
                </div>

                <div className="adm-individual-meta">
                  <span>ID: {currentResponse.id}</span>
                  <span>Submitted: {formatDateTime(currentResponse.submittedAt)}</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                    <MapPin size={14} />
                    {[currentResponse.city, currentResponse.state, currentResponse.country]
                      .filter(Boolean)
                      .join(', ') || 'Not detected'}
                    <span className={getSourceBadgeClass(currentResponse.locationSource)}>
                      {currentResponse.locationSource || 'None'}
                    </span>
                  </span>
                </div>
              </div>

              {SURVEY_QUESTIONS.map((q) => {
                const val = currentResponse[q.id];
                return (
                  <div key={q.id} className="gf-card gf-question-card">
                    <div className="gf-question-title" style={{ fontWeight: 500 }}>
                      Q{q.number}. {q.title}
                    </div>
                    <div style={{ marginTop: '10px' }}>
                      {Array.isArray(val) ? (
                        val.map((item) => (
                          <span key={item} className="adm-answer-chip">
                            {item}
                          </span>
                        ))
                      ) : (
                        <span className="adm-answer-chip">{val}</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )
        )}
      </main>
    </div>
  );
};
