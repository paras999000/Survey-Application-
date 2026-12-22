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

export interface SourceSummaryItem {
  source: string;
  count: number;
  percentage: number;
}

export interface SurveySummary {
  totalResponses: number;
  questionSummaries: QuestionSummary[];
  citySummary: CitySummaryItem[];
  sourceSummary: SourceSummaryItem[];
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
  const sourceMap = new Map<string, number>();

  for (const r of responses) {
    const city = r.city || '';
    const state = r.state || '';
    const country = r.country || '';
    const parts = [city, state, country].filter(Boolean);
    const label = parts.length > 0 ? parts.join(', ') : 'Not detected';

    const existing = cityMap.get(label);
    if (existing) {
      existing.count += 1;
    } else {
      cityMap.set(label, { city, state, country, count: 1 });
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

  const sourceSummary: SourceSummaryItem[] = Array.from(sourceMap.entries())
    .map(([source, count]) => ({
      source,
      count,
      percentage: total > 0 ? Number(((count / total) * 100).toFixed(1)) : 0,
    }))
    .sort((a, b) => b.count - a.count);

  return {
    totalResponses: total,
    questionSummaries,
    citySummary,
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

  const lines = [headers, ...rows].map((row) => row.map((cell) => escapeCsvCell(String(cell))).join(','));
  return '\uFEFF' + lines.join('\r\n');
}

export async function responsesToExcelBuffer(responses: SurveyResponseRecord[]): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Ceiling Fan Customer Requirements Survey';
  workbook.created = new Date();

  const sheet = workbook.addWorksheet('Responses', {
    views: [{ state: 'frozen', ySplit: 1 }],
  });

  const columns = [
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

  sheet.columns = columns;

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FF673AB7' },
  };
  headerRow.alignment = { vertical: 'middle', wrapText: true };
  headerRow.height = 30;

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

  // Summary worksheet
  const summarySheet = workbook.addWorksheet('Summary');
  const summary = buildSurveySummary(responses);

  summarySheet.columns = [
    { width: 48 },
    { width: 16 },
    { width: 16 },
  ];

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
