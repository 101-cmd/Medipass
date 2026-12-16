import PDFDocument from 'pdfkit';
import * as QRCode from 'qrcode';

export interface SlipData {
  organizationName: string;
  referenceNumber: string;
  requesterName: string;
  requesterCategory: string;
  issuedAt: Date;
  expiresAt: Date;
  qrPayload: string; // opaque verification URL containing only the token
  shortCode: string; // manual-entry fallback
}

const CATEGORY_LABELS: Record<string, string> = {
  STUDENT: 'Student',
  CONTRACT_STAFF: 'Contract staff',
  EMPLOYEE: 'Employee',
  OTHER: 'Member',
};

function fmt(date: Date): string {
  return date.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
}

/**
 * Renders the digital authorization slip as a single-page A4 PDF.
 * The raw verification token never appears as readable text; only the QR
 * image (and the separately designed short entry code) are printed.
 */
export async function renderSlipPdf(data: SlipData): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', margin: 48 });
  const chunks: Buffer[] = [];
  doc.on('data', (c: Buffer) => chunks.push(c));
  const done = new Promise<Buffer>((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));

  const navy = '#0f2a4a';
  const ink = '#1c2733';
  const muted = '#5b6b7a';
  const line = '#d9e0e8';

  // Header band
  doc.rect(0, 0, doc.page.width, 108).fill(navy);
  doc.fill('#ffffff').font('Helvetica-Bold').fontSize(22).text('MediPass', 48, 30);
  doc.font('Helvetica').fontSize(11).fill('#b8c9dc')
    .text('Clinic access authorization', 48, 58);
  doc.fontSize(10).fill('#b8c9dc')
    .text(data.organizationName, 48, 78);

  // Reference (top right)
  doc.font('Helvetica-Bold').fontSize(10).fill('#b8c9dc')
    .text('AUTHORIZATION REFERENCE', 340, 30, { width: 207, align: 'right' });
  doc.font('Helvetica-Bold').fontSize(15).fill('#ffffff')
    .text(data.referenceNumber, 340, 46, { width: 207, align: 'right' });

  // Body
  let y = 140;
  doc.font('Helvetica-Bold').fontSize(13).fill(navy).text('Authorization to visit the clinic', 48, y);
  y += 30;

  const rows: [string, string][] = [
    ['Requester', data.requesterName],
    ['Category', CATEGORY_LABELS[data.requesterCategory] ?? data.requesterCategory],
    ['Issued at', fmt(data.issuedAt)],
    ['Valid until', fmt(data.expiresAt)],
    ['Status', 'Approved'],
  ];
  for (const [label, value] of rows) {
    doc.font('Helvetica').fontSize(10).fill(muted).text(label, 48, y, { continued: false });
    doc.font('Helvetica-Bold').fontSize(11).fill(ink).text(value, 170, y - 1);
    y += 22;
  }

  // Divider
  y += 6;
  doc.moveTo(48, y).lineTo(547, y).strokeColor(line).stroke();
  y += 18;

  // QR code block
  const qrBuffer = await QRCode.toBuffer(data.qrPayload, {
    errorCorrectionLevel: 'M',
    margin: 1,
    width: 480,
    type: 'png',
  });
  doc.image(qrBuffer, 48, y, { width: 168, height: 168 });

  doc.font('Helvetica').fontSize(10).fill(muted).text(
    'Present this QR code to clinic personnel at the entrance. The code is verified electronically and is valid for a single check-in.',
    236, y + 6, { width: 311, lineGap: 3 },
  );

  // Short code for manual entry
  doc.font('Helvetica').fontSize(10).fill(muted)
    .text('If the camera is unavailable, dictate this entry code:', 236, y + 76);
  doc.font('Helvetica-Bold').fontSize(17).fill(ink).text(data.shortCode, 236, y + 94);

  y += 196;

  doc.moveTo(48, y).lineTo(547, y).strokeColor(line).stroke();
  y += 14;

  doc.font('Helvetica').fontSize(9).fill(muted).text(
    'This slip is valid only under the verification rules of the MediPass system. It certifies administrative authorization to visit the clinic — it is not proof of any medical condition, and it contains no medical information. If the authorization is revoked or expires before check-in, the QR code will be rejected. Do not share this document with anyone who does not need to verify it.',
    48, y, { width: 499, lineGap: 2 },
  );

  doc.end();
  return done;
}
