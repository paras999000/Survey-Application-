import React from 'react';
import { MapPin, RefreshCw } from 'lucide-react';
import { SurveyLocation } from '../../shared/survey.ts';

interface LocationBannerProps {
  location: SurveyLocation;
  detecting: boolean;
  gpsStatus: 'watching' | 'active' | 'denied' | 'unavailable' | 'idle';
  onRefreshGps: () => void;
}

export const LocationBanner: React.FC<LocationBannerProps> = ({
  location,
  detecting,
  gpsStatus,
  onRefreshGps,
}) => {
  const displayParts = [location.city, location.state].filter(Boolean);
  const fullDisplay =
    displayParts.length > 0
      ? displayParts.join(', ')
      : location.country || '';

  const sourceLabel =
    location.source === 'GPS'
      ? 'Live GPS'
      : location.source === 'IP'
        ? 'IP approx.'
        : '';

  return (
    <div data-testid="location-banner">
      <div className="gf-location-bar">
        <div className="gf-location-status">
          <MapPin size={15} aria-hidden="true" />
          {detecting && !fullDisplay ? (
            <span>Detecting live location...</span>
          ) : fullDisplay ? (
            <span>
              Location detected{sourceLabel ? ` (${sourceLabel})` : ''}:{' '}
              <strong data-testid="detected-location-text">{fullDisplay}</strong>
              {location.country && displayParts.length > 0 ? `, ${location.country}` : ''}
              {gpsStatus === 'watching' && location.source === 'IP' ? ' · waiting for GPS…' : ''}
            </span>
          ) : (
            <span data-testid="detected-location-text">
              Live location unavailable
            </span>
          )}
        </div>

        {location.source !== 'GPS' && !detecting && (
          <div className="gf-location-actions">
            <button
              type="button"
              className="gf-text-link-btn"
              style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}
              onClick={onRefreshGps}
              data-testid="retry-location-btn"
              title="Retry live GPS detection"
            >
              <RefreshCw size={12} />
              <span>Retry live GPS</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
