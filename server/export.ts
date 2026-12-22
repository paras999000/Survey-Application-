import ExcelJS from 'exceljs';
import { QuestionId, SURVEY_QUESTIONS, SurveyResponseRecord } from '../shared/survey.js';

export interface OptionSummary {
  option: string;
  count: number;
  percentage: number;
}

export interface QuestionSummary {
  id: QuestionId;
  number: number;
  title: string;
  type: 'radio' | 'checkbox';
  totalRespondents: number;
  totalSelections: number;
  options: OptionSummary[];
}

export interface CitySummaryItem {
  label: string;
  city: string;
  state: string;
  country: string;
  count: number;
  percentage: number;
}

export interface StateSummaryItem {
  state: string;
  country: string;
  count: number;
  percentage: number;
}

export interface SourceSummaryItem {
  source: string;
  count: number;
  percentage: number;
}

export interface TopSelectionMetric {
  label: string;
  count: number;
  percentage: number;
}

export interface OverviewMetrics {
  totalResponses: number;
  uniqueCities: number;
  latestSubmissionAt: string | null;
  topRequirement: TopSelectionMetric | null;
  topDesign: TopSelectionMetric | null;
  topBudget: TopSelectionMetric | null;
}

export interface SurveySummary {
  totalResponses: number;
  overview: OverviewMetrics;
  questionSummaries: QuestionSummary[];
  citySummary: CitySummaryItem[];
  stateSummary: StateSummaryItem[];
  sourceSummary: SourceSummaryItem[];
}

function getTopOption(summary: QuestionSummary | undefined): TopSelectionMetric | null {
  if (!summary || summary.totalRespondents === 0) return null;
  const maxCount = Math.max(...summary.options.map((o) => o.count));
  if (maxCount <= 0) return null;
  const winners = summary.options.filter((o) => o.count === maxCount);
  return {
    label: winners.map((w) => w.option).join(' / '),
    count: maxCount,
    percentage: winners[0].percentage,
  };
}

export function buildSurveySummary(responses: SurveyResponseRecord[]): SurveySummary {
  const total = responses.length;

  const questionSummaries: QuestionSummary[] = SURVEY_QUESTIONS.map((q) => {
    const counts = new Map<string, number>();
    for (const opt of q.options) {
      counts.set(opt, 0);
    }

    let totalSelections = 0;
    for (const r of responses) {
      const answer = r[q.id];
      if (Array.isArray(answer)) {
        for (const item of answer) {
          if (counts.has(item)) {
            counts.set(item, (counts.get(item) || 0) + 1);
            totalSelections += 1;
          }
        }
      } else if (typeof answer === 'string' && counts.has(answer)) {
        counts.set(answer, (counts.get(answer) || 0) + 1);
        totalSelections += 1;
      }
    }

    const options: OptionSummary[] = q.options.map((opt) => {
      const count = counts.get(opt) || 0;
      const percentage = total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0;
      return { option: opt, count, percentage };
    });

    return {
      id: q.id,
      number: q.number,
      title: q.title,
      type: q.type,
      totalRespondents: total,
      totalSelections,
      options,
    };
  });

  const cityMap = new Map<string, { city: string; state: string; country: string; count: number }>();
  const stateMap = new Map<string, { state: string; country: string; count: number }>();
  const sourceMap = new Map<string, number>();
  const uniqueCityNames = new Set<string>();
  let latestSubmissionAt: string | null = null;

  for (const r of responses) {
    if (!latestSubmissionAt || r.submittedAt > latestSubmissionAt) {
      latestSubmissionAt = r.submittedAt;
    }

    const city = r.city || '';
    const state = r.state || '';
    const country = r.country || '';
    if (city.trim()) {
      uniqueCityNames.add(city.trim().toLowerCase());
    }

    const parts = [city, state, country].filter(Boolean);
    const label = parts.length > 0 ? parts.join(', ') : 'Not detected';

    const existing = cityMap.get(label);
    if (existing) {
      existing.count += 1;
    } else {
      cityMap.set(label, { city, state, country, count: 1 });
    }

    const stateName = state.trim() || 'Not detected';
    const stateKey = `${stateName}||${country.trim()}`;
    const existingState = stateMap.get(stateKey);
    if (existingState) {
      existingState.count += 1;
    } else {
      stateMap.set(stateKey, { state: stateName, country: country.trim(), count: 1 });
    }

    const src = r.locationSource || 'Unavailable';
    sourceMap.set(src, (sourceMap.get(src) || 0) + 1);
  }

  const citySummary: CitySummaryItem[] = Array.from(cityMap.entries())
    .map(([label, info]) => ({
      label,
      city: info.city,
      state: info.state,
      country: info.country,
      count: info.count,
      percentage: total > 0 ? Number(((info.count / total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));

  const stateSummary: StateSummaryItem[] = Array.from(stateMap.values())
    .map((info) => ({
      state: info.state,
      country: info.country,
      count: info.count,
      percentage: total > 0 ? Number(((info.count / total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count || a.state.localeCompare(b.state));

  const sourceSummary: SourceSummaryItem[] = Array.from(sourceMap.entries())
    .map(([source, count]) => ({
      source,
      count,
      percentage: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  const overview: OverviewMetrics = {
    totalResponses: total,
    uniqueCities: uniqueCityNames.size,
    latestSubmissionAt,
    topRequirement: getTopOption(questionSummaries.find((q) => q.id === 'q1')),
    topDesign: getTopOption(questionSummaries.find((q) => q.id === 'q3')),
    topBudget: getTopOption(questionSummaries.find((q) => q.id === 'q11')),
  };

  return {
    totalResponses: total,
    overview,
    questionSummaries,
    citySummary,
    stateSummary,
    sourceSummary,
  };
}

function escapeCsvCell(value: string): string {
  const safeValue = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safeValue)) {
    return `"${safeValue.replace(/"/g, '""')}"`;
  }
  return safeValue;
}

function buildCsvFromRows(headers: string[], rows: (string | number)[][]): string {
  const lines = [headers, ...rows].map((row) => row.map((cell) => escapeCsvCell(String(cell))).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

export function responsesToCsv(responses: SurveyResponseRecord[]): string {
  const headers = [
    'Response ID',
    'Submitted At (UTC)',
    'City',
    'State',
    'Country',
    'Location Source',
    ...SURVEY_QUESTIONS.map((q) => `Q${q.number}. ${q.title}`),
  ];

  const formatAns = (ans: string[] | string) => (Array.isArray(ans) ? ans.join('; ') : ans);

  const rows = responses.map((r) => [
    r.id,
    r.submittedAt,
    r.city || '',
    r.state || '',
    r.country || '',
    r.locationSource || '',
    formatAns(r.q1),
    formatAns(r.q2),
    formatAns(r.q3),
    formatAns(r.q4),
    formatAns(r.q5),
    formatAns(r.q6),
    formatAns(r.q7),
    formatAns(r.q8),
    formatAns(r.q9),
    formatAns(r.q10),
    formatAns(r.q11),
  ]);

  return buildCsvFromRows(headers, rows);
}

export function questionSummaryToCsv(responses: SurveyResponseRecord[]): string {
  const summary = buildSurveySummary(responses);
  const headers = [
    'Question #',
    'Question',
    'Option',
    'Response Count',
    'Percentage of Respondents (%)',
    'Total Respondents',
  ];

  const rows: (string | number)[][] = [];
  for (const q of summary.questionSummaries) {
    for (const opt of q.options) {
      rows.push([`Q${q.number}`, q.title, opt.option, opt.count, opt.percentage, q.totalRespondents]);
    }
  }

  return buildCsvFromRows(headers, rows);
}

export function citySummaryToCsv(responses: SurveyResponseRecord[]): string {
  const summary = buildSurveySummary(responses);
  const headers = ['City', 'State', 'Country', 'Response Count', 'Percentage (%)'];
  const rows = summary.citySummary.map((c) => [
    c.city || 'Not detected',
    c.state || '',
    c.country || '',
    c.count,
    c.percentage,
  ]);
  return buildCsvFromRows(headers, rows);
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  row.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF673AB7' },
  };
  row.alignment = { vertical: 'middle', wrapText: true };
  row.height = 28;
}

export async function responsesToExcelBuffer(responses: SurveyResponseRecord[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Ceiling Fan Customer Requirements Survey';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Responses', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: 'Response ID', key: 'id', width: 38 },
    { header: 'Submitted At (UTC)', key: 'submittedAt', width: 24 },
    { header: 'City', key: 'city', width: 18 },
    { header: 'State', key: 'state', width: 18 },
    { header: 'Country', key: 'country', width: 16 },
    { header: 'Location Source', key: 'locationSource', width: 16 },
    ...SURVEY_QUESTIONS.map((q) => ({
      header: `Q${q.number}. ${q.title}`,
      key: q.id,
      width: q.id === 'q4' ? 42 : 30,
    })),
  ];

  styleHeaderRow(sheet.getRow(1));

  const formatExcelAns = (ans: string[] | string) => (Array.isArray(ans) ? ans.join('; ') : ans);

  for (const r of responses) {
    const row = sheet.addRow({
      id: r.id,
      submittedAt: r.submittedAt,
      city: r.city || '',
      state: r.state || '',
      country: r.country || '',
      locationSource: r.locationSource || '',
      q1: formatExcelAns(r.q1),
      q2: formatExcelAns(r.q2),
      q3: formatExcelAns(r.q3),
      q4: formatExcelAns(r.q4),
      q5: formatExcelAns(r.q5),
      q6: formatExcelAns(r.q6),
      q7: formatExcelAns(r.q7),
      q8: formatExcelAns(r.q8),
      q9: formatExcelAns(r.q9),
      q10: formatExcelAns(r.q10),
      q11: formatExcelAns(r.q11),
    });
    row.alignment = { vertical: 'top', wrapText: true };
  }

  const summarySheet = workbook.addWorksheet('Summary');
  const summary = buildSurveySummary(responses);

  summarySheet.columns = [{ width: 48 }, { width: 16 }, { width: 16 }];

  const titleRow = summarySheet.addRow(['Ceiling Fan Customer Requirements Survey - Summary']);
  titleRow.font = { bold: true, size: 14, color: { argb: 'FF673AB7' } };
  summarySheet.addRow(['Total Responses', summary.totalResponses]);
  summarySheet.addRow([]);

  const cityHeader = summarySheet.addRow(['City / Location', 'Responses', 'Percentage (%)']);
  cityHeader.font = { bold: true };
  for (const c of summary.citySummary) {
    summarySheet.addRow([c.label, c.count, c.percentage]);
  }

  for (const q of summary.questionSummaries) {
    summarySheet.addRow([]);
    const qHeader = summarySheet.addRow([`Q${q.number}. ${q.title}`, 'Count', 'Percentage (%)']);
    qHeader.font = { bold: true };
    for (const opt of q.options) {
      summarySheet.addRow([opt.option, opt.count, opt.percentage]);
    }
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

export async function questionSummaryToExcelBuffer(responses: SurveyResponseRecord[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Question Summary', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  sheet.columns = [
    { header: 'Question #', key: 'qnum', width: 12 },
    { header: 'Question', key: 'question', width: 50 },
    { header: 'Option', key: 'option', width: 42 },
    { header: 'Response Count', key: 'count', width: 16 },
    { header: 'Percentage (%)', key: 'percentage', width: 16 },
    { header: 'Total Respondents', key: 'total', width: 18 },
  ];
  styleHeaderRow(sheet.getRow(1));

  const summary = buildSurveySummary(responses);
  for (const q of summary.questionSummaries) {
    for (const opt of q.options) {
      sheet.addRow({
        qnum: `Q${q.number}`,
        question: q.title,
        option: opt.option,
        count: opt.count,
        percentage: opt.percentage,
        total: q.totalRespondents,
      });
    }
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export async function citySummaryToExcelBuffer(responses: SurveyResponseRecord[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const citySheet = workbook.addWorksheet('City Summary', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  citySheet.columns = [
    { header: 'City', key: 'city', width: 22 },
    { header: 'State', key: 'state', width: 22 },
    { header: 'Country', key: 'country', width: 18 },
    { header: 'Response Count', key: 'count', width: 16 },
    { header: 'Percentage (%)', key: 'percentage', width: 16 },
  ];
  styleHeaderRow(citySheet.getRow(1));

  const summary = buildSurveySummary(responses);
  for (const c of summary.citySummary) {
    citySheet.addRow({
      city: c.city || 'Not detected',
      state: c.state || '',
      country: c.country || '',
      count: c.count,
      percentage: c.percentage,
    });
  }

  const stateSheet = workbook.addWorksheet('State Summary', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });
  stateSheet.columns = [
    { header: 'State', key: 'state', width: 24 },
    { header: 'Country', key: 'country', width: 18 },
    { header: 'Response Count', key: 'count', width: 16 },
    { header: 'Percentage (%)', key: 'percentage', width: 16 },
  ];
  styleHeaderRow(stateSheet.getRow(1));

  for (const s of summary.stateSummary) {
    stateSheet.addRow({
      state: s.state,
      country: s.country,
      count: s.count,
      percentage: s.percentage,
    });
  }

  return Buffer.from(await workbook.xlsx.writeBuffer());
}
