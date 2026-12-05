// A minimal PDF writer: one JPEG picture filling each page, every page its own size. Enough for
// exporting pages as they look on screen without a PDF library (core takes no dependency for
// it). Written as PDF 1.4 with a cross-reference table, so every reader opens it.

export interface PdfPage {
  /** The page size in points (1/72 in). */
  width: number;
  height: number;
  /** A baseline JPEG (what `canvas.toBlob('image/jpeg')` makes), RGB. */
  jpeg: Uint8Array;
  /** The JPEG's size in pixels. */
  pixelWidth: number;
  pixelHeight: number;
}

export interface PdfInfo {
  title?: string;
  producer?: string;
}

/** CSS px to PDF points: 96 px to the inch, 72 points to the inch. */
export const PX_TO_PT = 0.75;

const encoder = new TextEncoder();

/** A PDF text string: ASCII as a literal, anything else as UTF-16BE hex with a byte order mark. */
export function pdfString(text: string): string {
  if (/^[\x20-\x7e]*$/.test(text)) return `(${text.replace(/[\\()]/g, '\\$&')})`;
  let hex = 'FEFF';
  for (let i = 0; i < text.length; i += 1) {
    hex += text.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  }
  return `<${hex}>`;
}

const n = (value: number) => String(Math.round(value * 100) / 100);

/** The PDF file for `pages`, in order. Throws without pages. */
export function writePdf(pages: readonly PdfPage[], info: PdfInfo = {}): Uint8Array {
  if (pages.length === 0) throw new RangeError('a PDF needs at least one page');
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let length = 0;
  const push = (data: string | Uint8Array) => {
    const bytes = typeof data === 'string' ? encoder.encode(data) : data;
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (id: number, body: string | (string | Uint8Array)[]) => {
    offsets[id] = length;
    push(`${id} 0 obj\n`);
    for (const part of typeof body === 'string' ? [body] : body) push(part);
    push('\nendobj\n');
  };

  // Objects: 1 catalog, 2 page tree, 3 info, then per page: page, picture, contents.
  const pageId = (i: number) => 4 + i * 3;
  push('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  const kids = pages.map((_, i) => `${pageId(i)} 0 R`).join(' ');
  object(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
  const fields = [`/Producer ${pdfString(info.producer ?? 'Devella')}`];
  if (info.title) fields.push(`/Title ${pdfString(info.title)}`);
  object(3, `<< ${fields.join(' ')} >>`);
  pages.forEach((page, i) => {
    const id = pageId(i);
    const w = n(page.width);
    const h = n(page.height);
    object(
      id,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] ` +
        `/Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`,
    );
    object(id + 1, [
      `<< /Type /XObject /Subtype /Image /Width ${page.pixelWidth} /Height ${page.pixelHeight} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.jpeg.length} >>\nstream\n`,
      page.jpeg,
      '\nendstream',
    ]);
    const draw = `q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`;
    object(id + 2, `<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`);
  });

  const count = 4 + pages.length * 3;
  const xref = length;
  let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
  for (let id = 1; id < count; id += 1) {
    table += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  push(table);
  push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}
