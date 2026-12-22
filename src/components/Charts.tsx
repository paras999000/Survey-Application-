import React from 'react';
import { OptionSummary } from '../../server/export.js';

const PALETTE = [
  '#3366cc',
  '#dc3912',
  '#ff9900',
  '#109618',
  '#990099',
  '#0099c6',
  '#dd4477',
  '#66aa00',
  '#b82e2e',
  '#316395',
  '#673ab7',
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArcSlice(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle);
  const end = polarToCartesian(cx, cy, r, startAngle);
  const largeArcFlag = endAngle - startAngle <= 180 ? '0' : '1';
  return `M ${cx} ${cy} L ${start.x} ${start.y} A ${r} ${r} 0 ${largeArcFlag} 0 ${end.x} ${end.y} Z`;
}

export const PieSummaryChart: React.FC<{
  options: OptionSummary[];
  total: number;
}> = ({ options, total }) => {
  const nonZero = options
    .map((o, idx) => ({ ...o, color: PALETTE[idx % PALETTE.length] }))
    .filter((o) => o.count > 0);

  let currentAngle = 0;

  return (
    <div className="adm-pie-layout">
      <svg width="180" height="180" viewBox="0 0 180 180" role="img" aria-label="Distribution pie chart">
        {total === 0 ? (
          <circle cx="90" cy="90" r="80" fill="#f1f3f4" />
        ) : nonZero.length === 1 ? (
          <circle cx="90" cy="90" r="80" fill={nonZero[0].color} />
        ) : (
          nonZero.map((slice) => {
            const angle = (slice.count / total) * 360;
            const path = describeArcSlice(90, 90, 80, currentAngle, currentAngle + angle);
            currentAngle += angle;
            return (
              <path key={slice.option} d={path} fill={slice.color} stroke="#ffffff" strokeWidth="1.5">
                <title>{`${slice.option}: ${slice.count} (${slice.percentage}%)`}</title>
              </path>
            );
          })
        )}
        <circle cx="90" cy="90" r="36" fill="#ffffff" />
        <text x="90" y="88" textAnchor="middle" fontSize="18" fontWeight="500" fill="#202124">
          {total}
        </text>
        <text x="90" y="105" textAnchor="middle" fontSize="11" fill="#5f6368">
          responses
        </text>
      </svg>

      <div className="adm-legend">
        {options.map((opt, idx) => {
          const color = PALETTE[idx % PALETTE.length];
          return (
            <div key={opt.option} className="adm-legend-item">
              <div className="adm-legend-left">
                <span className="adm-legend-dot" style={{ backgroundColor: color }} />
                <span className="adm-legend-label">{opt.option}</span>
              </div>
              <span className="adm-legend-val">
                {opt.count} ({opt.percentage}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const BarSummaryChart: React.FC<{
  items: { label: string; count: number; percentage: number }[];
  color?: string;
}> = ({ items, color = '#673ab7' }) => {
  return (
    <div className="adm-bar-list">
      {items.map((item) => (
        <div key={item.label} className="adm-bar-row">
          <div className="adm-bar-header">
            <span>{item.label}</span>
            <span className="adm-legend-val">
              {item.count} ({item.percentage}%)
            </span>
          </div>
          <div className="adm-bar-track">
            <div
              className="adm-bar-fill"
              style={{
                width: `${Math.min(100, item.percentage)}%`,
                backgroundColor: color,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );
};
