import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, Check } from 'lucide-react';
import {
  QuestionId,
  SURVEY_DESCRIPTION,
  SURVEY_QUESTIONS,
  SURVEY_TITLE,
  SurveyLocation,
  validateSurveyAnswers,
} from '../../shared/survey.ts';
import { LocationBanner } from './LocationBanner.tsx';

type AnswerState = Record<QuestionId, string[]>;

const INITIAL_ANSWERS: AnswerState = {
  q1: [],
  q2: [],
  q3: [],
  q4: [],
  q5: [],
  q6: [],
  q7: [],
  q8: [],
  q9: [],
  q10: [],
  q11: [],
};

const EMPTY_LOCATION: SurveyLocation = {
  city: '',
  state: '',
  country: '',
  source: null,
};

export const PublicSurvey: React.FC = () => {
  const [answers, setAnswers] = useState<AnswerState>(INITIAL_ANSWERS);
  const [fieldErrors, setFieldErrors] = useState<Partial<Record<QuestionId, string>>>({});
  const [submitError, setSubmitError] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [submittedResult, setSubmittedResult] = useState<{
    id: string;
    submittedAt: string;
  } | null>(null);
  const [showClearModal, setShowClearModal] = useState(false);

  const [location, setLocation] = useState<SurveyLocation>(EMPTY_LOCATION);
  const [detectingLocation, setDetectingLocation] = useState(true);
  const [gpsStatus, setGpsStatus] = useState<'watching' | 'active' | 'denied' | 'unavailable' | 'idle'>('idle');

  const watchIdRef = useRef<number | null>(null);
  const lastCoordsRef = useRef<{ lat: number; lon: number } | null>(null);

  const stopGpsWatch = useCallback(() => {
    if (watchIdRef.current !== null && typeof navigator !== 'undefined' && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
  }, []);

  const tryIpFallback = useCallback(async () => {
    try {
      const res = await fetch('/api/location/ip', { cache: 'no-store' });
      if (res.ok) {
        const data = (await res.json()) as SurveyLocation;
        if (data.city || data.state || data.country) {
          setLocation((prev) => (prev.source === 'GPS' ? prev : data));
        }
      }
    } catch {
      // Non-blocking fallback
    } finally {
      setDetectingLocation(false);
    }
  }, []);

  const resolveCoords = useCallback(async (lat: number, lon: number) => {
    // Skip redundant reverse-geocode calls if position changed by less than ~200m
    if (lastCoordsRef.current) {
      const dLat = Math.abs(lastCoordsRef.current.lat - lat);
      const dLon = Math.abs(lastCoordsRef.current.lon - lon);
      if (dLat < 0.002 && dLon < 0.002) {
        return;
      }
    }
    lastCoordsRef.current = { lat, lon };

    try {
      const res = await fetch('/api/location/reverse', {
        method: 'POST',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lat, lon }),
      });
      if (res.ok) {
        const data = (await res.json()) as SurveyLocation;
        if (data.city || data.state || data.country) {
          setLocation(data);
          setGpsStatus('active');
          setDetectingLocation(false);
          return;
        }
      }
    } catch {
      // Fall back to IP if reverse geocode fails
    }
    await tryIpFallback();
  }, [tryIpFallback]);

  const startRealtimeLocation = useCallback((resetCoords = false) => {
    if (resetCoords) {
      lastCoordsRef.current = null;
    }

    stopGpsWatch();
    setDetectingLocation(true);

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('unavailable');
      void tryIpFallback();
      return () => {};
    }

    setGpsStatus('watching');

    // If GPS permission dialog takes >5s, show IP approximation temporarily while keeping live GPS watch active
    const ipHintTimer = window.setTimeout(() => {
      setLocation((prev) => {
        if (!prev.city && !prev.state) {
          void tryIpFallback();
        }
        return prev;
      });
    }, 5000);

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        window.clearTimeout(ipHintTimer);
        void resolveCoords(pos.coords.latitude, pos.coords.longitude);
      },
      (err) => {
        window.clearTimeout(ipHintTimer);
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('denied');
          stopGpsWatch();
        } else {
          setGpsStatus('unavailable');
        }
        void tryIpFallback();
      },
      {
        enableHighAccuracy: true,
        timeout: 20000,
        maximumAge: 0,
      }
    );

    return () => {
      window.clearTimeout(ipHintTimer);
      stopGpsWatch();
    };
  }, [resolveCoords, stopGpsWatch, tryIpFallback]);

  useEffect(() => {
    const cleanup = startRealtimeLocation(false);
    return cleanup;
  }, [startRealtimeLocation]);

  const answeredCount = useMemo(() => {
    return SURVEY_QUESTIONS.reduce((acc, q) => {
      const val = answers[q.id];
      return acc + (Array.isArray(val) && val.length > 0 ? 1 : 0);
    }, 0);
  }, [answers]);

  const handleCheckboxToggle = (questionId: QuestionId, option: string) => {
    setAnswers((prev) => {
      const current = prev[questionId];
      const exists = current.includes(option);
      const next = exists
        ? current.filter((item) => item !== option)
        : [...current, option];
      return { ...prev, [questionId]: next };
    });
    setFieldErrors((prev) => {
      if (!prev[questionId]) return prev;
      const next = { ...prev };
      delete next[questionId];
      return next;
    });
    setSubmitError('');
  };

  const handleClearSelection = (questionId: QuestionId) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: [],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    const validation = validateSurveyAnswers(answers);
    if (!validation.valid) {
      setFieldErrors(validation.errors);
      const firstMissing = SURVEY_QUESTIONS.find((q) => validation.errors[q.id]);
      if (firstMissing) {
        const el = document.getElementById(`question-card-${firstMissing.id}`);
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/responses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          answers: validation.answers,
          location,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.fieldErrors) {
          setFieldErrors(data.fieldErrors);
        }
        setSubmitError(data.error || 'Could not submit your response. Please try again.');
        return;
      }

      setSubmittedResult({
        id: data.id,
        submittedAt: data.submittedAt,
      });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setSubmitError('Network error while submitting your response. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetForAnother = () => {
    setAnswers(INITIAL_ANSWERS);
    setFieldErrors({});
    setSubmitError('');
    setSubmittedResult(null);
    startRealtimeLocation(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (submittedResult) {
    return (
      <div className="gf-page">
        <div className="gf-container">
          <div className="gf-card gf-header-card" data-testid="confirmation-screen">
            <div className="gf-header-accent" />
            <div className="gf-confirmation-body">
              <h1 className="gf-confirmation-title">{SURVEY_TITLE}</h1>
              <p className="gf-confirmation-text">Your response has been recorded.</p>
              <p className="gf-confirmation-meta">
                Response ID: {submittedResult.id}
                {location.city ? ` · City: ${[location.city, location.state].filter(Boolean).join(', ')}` : ''}
              </p>
              <button
                type="button"
                className="gf-another-link"
                onClick={handleResetForAnother}
                data-testid="submit-another-btn"
              >
                Submit another response
              </button>
            </div>
          </div>
          <p className="gf-footer-disclaimer">
            This content is neither created nor endorsed by Google.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="gf-page">
      <div className="gf-container">
        <form onSubmit={handleSubmit} noValidate>
          <div className="gf-card gf-header-card">
            <div className="gf-header-accent" />
            <div className="gf-header-body">
              <h1 className="gf-title">{SURVEY_TITLE}</h1>
              <p className="gf-description">{SURVEY_DESCRIPTION}</p>
            </div>
            <hr className="gf-header-divider" />
            <div className="gf-header-footer">
              <p className="gf-required-note">* Indicates required question</p>
              <LocationBanner
                location={location}
                detecting={detectingLocation}
                gpsStatus={gpsStatus}
                onRefreshGps={() => startRealtimeLocation(true)}
              />
            </div>
          </div>

          {SURVEY_QUESTIONS.map((question) => {
            const errorMsg = fieldErrors[question.id];
            const selectedList = answers[question.id];
            const hasSelections = selectedList.length > 0;

            return (
              <div
                key={question.id}
                id={`question-card-${question.id}`}
                className={`gf-card gf-question-card ${errorMsg ? 'has-error' : ''}`}
                data-testid={`question-${question.id}`}
              >
                <div className="gf-question-title">
                  <span>
                    Q{question.number}. {question.title}
                  </span>
                  {question.required && (
                    <span className="gf-required-star" aria-label="Required">
                      *
                    </span>
                  )}
                </div>

                {question.helperText && (
                  <p className="gf-question-helper">{question.helperText}</p>
                )}

                <div
                  className="gf-options-list"
                  role="group"
                  aria-label={question.title}
                >
                  {question.options.map((option) => {
                    const checked = selectedList.includes(option);

                    return (
                      <label key={option} className="gf-option-label">
                        <input
                          className="gf-native-input"
                          type="checkbox"
                          name={question.id}
                          value={option}
                          checked={checked}
                          onChange={() => handleCheckboxToggle(question.id, option)}
                        />
                        <span className="gf-checkbox-control" aria-hidden="true">
                          {checked && <Check size={13} strokeWidth={3} />}
                        </span>
                        <span>{option}</span>
                      </label>
                    );
                  })}
                </div>

                {(errorMsg || hasSelections) && (
                  <div className="gf-card-footer-row">
                    {errorMsg && (
                      <div className="gf-error-msg" role="alert">
                        <AlertCircle size={16} />
                        <span>{errorMsg}</span>
                      </div>
                    )}
                    {hasSelections && (
                      <button
                        type="button"
                        className="gf-clear-selection-btn"
                        onClick={() => handleClearSelection(question.id)}
                      >
                        Clear selection
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}

          {submitError && (
            <div className="gf-submit-error-banner" role="alert">
              <AlertCircle size={18} />
              <span>{submitError}</span>
            </div>
          )}

          <div className="gf-progress-wrap" aria-label="Survey completion progress">
            <div className="gf-progress-track">
              <div
                className="gf-progress-fill"
                style={{ width: `${(answeredCount / SURVEY_QUESTIONS.length) * 100}%` }}
              />
            </div>
            <span className="gf-progress-label">
              {answeredCount} of {SURVEY_QUESTIONS.length} answered
            </span>
          </div>

          <div className="gf-actions-row">
            <button
              type="submit"
              className="gf-btn-primary"
              disabled={submitting}
              data-testid="submit-survey-btn"
            >
              {submitting ? 'Submitting...' : 'Submit'}
            </button>
            <button
              type="button"
              className="gf-btn-ghost"
              onClick={() => setShowClearModal(true)}
            >
              Clear form
            </button>
          </div>
        </form>

        <p className="gf-footer-disclaimer">
          Never submit passwords through Google Forms. · City-level location only (no GPS coordinates or IP stored).
        </p>
      </div>

      {showClearModal && (
        <div className="gf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="clear-modal-title">
          <div className="gf-modal">
            <h3 id="clear-modal-title">Clear form?</h3>
            <p>This will remove your answers from all questions, and cannot be undone.</p>
            <div className="gf-modal-actions">
              <button
                type="button"
                className="gf-btn-ghost"
                onClick={() => setShowClearModal(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="gf-btn-ghost"
                onClick={() => {
                  setAnswers(INITIAL_ANSWERS);
                  setFieldErrors({});
                  setSubmitError('');
                  setShowClearModal(false);
                }}
              >
                Clear form
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
