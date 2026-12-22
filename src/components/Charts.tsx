import React from 'react';

export const CHART_PALETTE = [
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

export interface ChartItem {
  label: string;
  count: number;
  percentage: number;
}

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
  items: ChartItem[];
  totalRespondents: number;
  centerLabel?: string;
}> = ({ items, totalRespondents, centerLabel = 'responses' }) => {
  const nonZero = items
    .map((item, idx) => ({ ...item, color: CHART_PALETTE[idx % CHART_PALETTE.length] }))
    .filter((item) => item.count > 0);

  // Use sum of counts for slice angles so multi-select charts always form a valid 360° pie
  const sliceDenominator = nonZero.reduce((sum, item) => sum + item.count, 0);
  let currentAngle = 0;

  return (
    <div className="adm-pie-layout">
      <svg width="200" height="200" viewBox="0 0 200 200" role="img" aria-label="Distribution doughnut chart">
        {sliceDenominator === 0 ? (
          <circle cx="100" cy="100" r="90" fill="#f1f3f4" />
        ) : nonZero.length === 1 ? (
          <>
            <circle cx="100" cy="100" r="90" fill={nonZero[0].color} />
            <text
              x="100"
              y="48"
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize="12"
              fontWeight="700"
              fill="#ffffff"
            >
              {`${nonZero[0].percentage}%`}
            </text>
          </>
        ) : (
          nonZero.map((slice) => {
            const angle = (slice.count / sliceDenominator) * 360;
            const startAngle = currentAngle;
            const endAngle = currentAngle + angle;
            const midAngle = startAngle + angle / 2;
            currentAngle = endAngle;

            const path = describeArcSlice(100, 100, 90, startAngle, endAngle);
            const labelPos = polarToCartesian(100, 100, 62, midAngle);
            const showLabel = angle >= 22;

            return (
              <g key={slice.label}>
                <path d={path} fill={slice.color} stroke="#ffffff" strokeWidth="1.5">
                  <title>{`${slice.label}: ${slice.count} (${slice.percentage}%)`}</title>
                </path>
                {showLabel && (
                  <text
                    x={labelPos.x}
                    y={labelPos.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    fontSize="11"
                    fontWeight="700"
                    fill="#ffffff"
                    style={{ pointerEvents: 'none', textShadow: '0 1px 2px rgba(0,0,0,0.45)' }}
                  >
                    {`${slice.percentage}%`}
                  </text>
                )}
              </g>
            );
          })
        )}
        <circle cx="100" cy="100" r="36" fill="#ffffff" />
        <text x="100" y="96" textAnchor="middle" fontSize="18" fontWeight="500" fill="#202124">
          {totalRespondents}
        </text>
        <text x="100" y="114" textAnchor="middle" fontSize="11" fill="#5f6368">
          {centerLabel}
        </text>
      </svg>

      <div className="adm-legend">
        {items.map((item, idx) => {
          const color = CHART_PALETTE[idx % CHART_PALETTE.length];
          return (
            <div key={item.label} className="adm-legend-item">
              <div className="adm-legend-left">
                <span className="adm-legend-dot" style={{ backgroundColor: color }} />
                <span className="adm-legend-label">{item.label}</span>
              </div>
              <span className="adm-legend-val">
                {item.count} ({item.percentage}%)
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export const BarSummaryChart: React.FC<{
  items: ChartItem[];
}> = ({ items }) => {
  return (
    <div className="adm-bar-list">
      {items.map((item, idx) => {
        const color = CHART_PALETTE[idx % CHART_PALETTE.length];
        return (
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
        );
      })}
    </div>
  );
};
