import { COMPANY } from './company';
export type Col = { key: string; label: string };
export type Row = Record<string, string | number | null | undefined>;

function download(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function safeFileName(s: string) {
  return s.replace(/[^a-zA-Z0-9-_ ]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'report';
}

export async function exportExcel(filename: string, title: string, cols: Col[], rows: Row[]) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = 'SLS Workforce Management';
  wb.created = new Date();
  const ws = wb.addWorksheet(title.slice(0, 31) || 'Report');
  ws.addRow([COMPANY.name]).font = { bold: true, size: 14, color: { argb: 'FF990099' } };
  ws.addRow([title]).font = { bold: true, size: 12 };
  ws.addRow([`${COMPANY.address} | Tel: ${COMPANY.phones.join(' / ')} | ${COMPANY.email}`]).font = { size: 9, color: { argb: 'FF666666' } };
  ws.addRow([]);
  const headRow = 5;
  ws.addRow(cols.map((c) => c.label));
  const head = ws.getRow(headRow);
  head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1A4A82' } };
  rows.forEach((r) => ws.addRow(cols.map((c) => r[c.key] ?? '')));
  cols.forEach((c, i) => {
    const longest = Math.max(c.label.length, ...rows.slice(0, 200).map((r) => String(r[c.key] ?? '').length));
    ws.getColumn(i + 1).width = Math.min(Math.max(longest + 2, 10), 50);
  });
  ws.views = [{ state: 'frozen', ySplit: headRow }];
  const buf = await wb.xlsx.writeBuffer();
  download(
    new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    safeFileName(filename) + '.xlsx',
  );
}

export async function exportPdf(filename: string, title: string, cols: Col[], rows: Row[], subtitle?: string) {
  const { jsPDF } = await import('jspdf');
  const autoTable = (await import('jspdf-autotable')).default;
  const doc = new jsPDF({ orientation: cols.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();
  let textX = 40;
  try {
    const res = await fetch('/logo.png');
    const blob = await res.blob();
    const dataUrl: string = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
    doc.addImage(dataUrl, 'PNG', 40, 24, 50, 38);
    textX = 100;
  } catch {
    /* logo is optional */
  }
  doc.setFontSize(14);
  doc.setTextColor(153, 0, 153);
  doc.text(COMPANY.name, textX, 36);
  doc.setFontSize(7.5);
  doc.setTextColor(90, 90, 90);
  doc.text(`${COMPANY.address}  |  Tel: ${COMPANY.phones.join(' / ')}  |  ${COMPANY.email}`, textX, 48);
  doc.setFontSize(12);
  doc.setTextColor(30, 30, 30);
  doc.text(title, textX, 62);
  doc.setFontSize(8);
  doc.setTextColor(100, 100, 100);
  doc.text(
    [subtitle, `Generated ${new Date().toLocaleString('en-GB', { timeZone: 'Africa/Blantyre' })} - ${rows.length} record(s) - Confidential`]
      .filter(Boolean)
      .join('  |  '),
    textX,
    75,
  );
  autoTable(doc, {
    head: [cols.map((c) => c.label)],
    body: rows.map((r) => cols.map((c) => String(r[c.key] ?? ''))),
    startY: 88,
    styles: { fontSize: 7.5, cellPadding: 3 },
    headStyles: { fillColor: [26, 74, 130], textColor: 255 },
    alternateRowStyles: { fillColor: [244, 247, 251] },
    margin: { left: 40, right: 40 },
    didDrawPage: () => {
      const n = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(120, 120, 120);
      doc.text(`Page ${n}`, pageW - 70, doc.internal.pageSize.getHeight() - 20);
    },
  });
  doc.save(safeFileName(filename) + '.pdf');
}
