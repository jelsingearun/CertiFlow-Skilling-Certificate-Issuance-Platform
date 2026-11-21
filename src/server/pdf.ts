import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

export interface CertificatePdfInput {
  certificateNumber: string;
  candidateName: string;
  courseName: string;
  completionDate: Date;
  verifyBaseUrl: string;
}

export interface GeneratedPdfResult {
  pdfPath: string;
  sha256: string;
  bytes: number;
}

// Per BUILD_DECISIONS.md Decision 2:
// Includes: Candidate Name, Course Name, Completion Date, Certificate Number, Issuing Authority ("Pragati Skills Mission"), QR Code.
// Excludes: Phone number, DOB, batch ID, officer names, internal IDs.
export async function generateCertificatePdf(
  input: CertificatePdfInput,
  storageDir?: string
): Promise<GeneratedPdfResult> {
  const dir =
    storageDir ||
    process.env.CERT_STORAGE_DIR ||
    path.resolve(process.cwd(), 'storage/certificates');
  fs.mkdirSync(dir, { recursive: true });

  const filePath = path.join(dir, `${input.certificateNumber}.pdf`);
  const verifyUrl = `${input.verifyBaseUrl}/verify?cert=${encodeURIComponent(input.certificateNumber)}`;
  const qrBuffer = await QRCode.toBuffer(verifyUrl, {
    width: 140,
    margin: 1,
    color: { dark: '#0F172A', light: '#FFFFFF' },
  });

  const pdfBuffer = await new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margin: 40,
      info: {
        Title: `Certificate ${input.certificateNumber} — Pragati Skills Mission`,
        Author: 'Pragati Skills Mission',
        Subject: `${input.courseName} — ${input.candidateName}`,
      },
    });

    const chunks: Buffer[] = [];
    doc.on('data', (chunk) => chunks.push(chunk as Buffer));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const w = doc.page.width;
    const h = doc.page.height;

    doc.rect(24, 24, w - 48, h - 48).lineWidth(2).stroke('#0F766E');
    doc.rect(32, 32, w - 64, h - 64).lineWidth(0.75).stroke('#CBD5E1');

    doc
      .font('Helvetica-Bold')
      .fontSize(12)
      .fillColor('#0F766E')
      .text('PRAGATI SKILLS MISSION', 56, 66, {
        align: 'center',
        width: w - 112,
      });

    doc
      .font('Helvetica-Bold')
      .fontSize(30)
      .fillColor('#0F172A')
      .text('CERTIFICATE OF SKILL COMPLETION', 56, 98, {
        align: 'center',
        width: w - 112,
      });

    doc
      .moveTo(180, 146)
      .lineTo(w - 180, 146)
      .lineWidth(1)
      .stroke('#E2E8F0');

    doc
      .font('Helvetica')
      .fontSize(14)
      .fillColor('#475569')
      .text('This is to certify that', 56, 178, {
        align: 'center',
        width: w - 112,
      });

    doc
      .font('Helvetica-Bold')
      .fontSize(28)
      .fillColor('#0F172A')
      .text(input.candidateName, 56, 210, {
        align: 'center',
        width: w - 112,
      });

    doc
      .font('Helvetica')
      .fontSize(14)
      .fillColor('#475569')
      .text('has successfully completed the vocational programme in', 56, 258, {
        align: 'center',
        width: w - 112,
      });

    doc
      .font('Helvetica-Bold')
      .fontSize(21)
      .fillColor('#0F766E')
      .text(input.courseName, 56, 290, {
        align: 'center',
        width: w - 112,
      });

    const completionDateStr = input.completionDate.toISOString().slice(0, 10);

    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor('#64748B')
      .text('CERTIFICATE NUMBER', 64, 412);
    doc
      .font('Courier-Bold')
      .fontSize(13)
      .fillColor('#0F172A')
      .text(input.certificateNumber, 64, 428);

    doc
      .font('Helvetica-Bold')
      .fontSize(10)
      .fillColor('#64748B')
      .text('COMPLETION DATE', 64, 464);
    doc
      .font('Helvetica')
      .fontSize(12)
      .fillColor('#0F172A')
      .text(completionDateStr, 64, 480);

    doc
      .moveTo(w / 2 - 90, 460)
      .lineTo(w / 2 + 90, 460)
      .lineWidth(0.75)
      .stroke('#94A3B8');
    doc
      .font('Helvetica-Bold')
      .fontSize(11)
      .fillColor('#0F172A')
      .text('Pragati Skills Mission', w / 2 - 110, 468, { width: 220, align: 'center' });
    doc
      .font('Helvetica')
      .fontSize(9.5)
      .fillColor('#64748B')
      .text('Issuing Authority', w / 2 - 130, 484, {
        width: 260,
        align: 'center',
      });

    doc.image(qrBuffer, w - 172, 392, { width: 108, height: 108 });
    doc
      .font('Helvetica')
      .fontSize(8.5)
      .fillColor('#64748B')
      .text('Scan to verify authenticity', w - 186, 505, {
        width: 136,
        align: 'center',
      });

    doc.end();
  });

  fs.writeFileSync(filePath, pdfBuffer);
  const sha256 = crypto.createHash('sha256').update(pdfBuffer).digest('hex');

  return {
    pdfPath: filePath,
    sha256,
    bytes: pdfBuffer.length,
  };
}
