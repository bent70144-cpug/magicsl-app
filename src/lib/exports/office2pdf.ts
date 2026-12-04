// PPTX → PDF conversion via office2pdf (Rust / Typst).
//
// office2pdf is a standalone static binary (resources/bin/office2pdf) that
// renders Office documents to PDF without LibreOffice, Chromium or Docker.
// The app uses it to give slides→PDF exports true PPTX fidelity: the deck is
// first built as a real PPTX (buildPptx), then converted. When the binary is
// missing or a conversion fails, callers fall back to the themed pdfkit
// renderer (buildSlidesPdf), so the export route never hard-fails because of
// this engine.
//
// Binary discovery order:
//   1. OFFICE2PDF_PATH env override
//   2. <cwd>/resources/bin/office2pdf          (bundled with the app)
//   3. /usr/local/bin/office2pdf               (installed on PATH)

import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export type OfficeFormat = 'pptx' | 'docx' | 'xlsx';

const CANDIDATE_PATHS = [
  process.env.OFFICE2PDF_PATH,
  path.join(process.cwd(), 'resources', 'bin', 'office2pdf'),
  '/usr/local/bin/office2pdf',
].filter((p): p is string => Boolean(p));

export function office2pdfBinary(): string | null {
  for (const p of CANDIDATE_PATHS) {
    try {
      if (existsSync(p)) return p;
    } catch {
      // inaccessible — try next
    }
  }
  return null;
}

export function isOffice2PdfAvailable(): boolean {
  return office2pdfBinary() !== null;
}

export interface Office2PdfOptions {
  /** paper size for document formats (slides keep their native size) */
  paper?: 'a4' | 'letter' | 'legal';
  landscape?: boolean;
  /** hard timeout in ms (default 60s) */
  timeoutMs?: number;
}

export interface Office2PdfResult {
  pdf: Buffer;
  /** engine warnings, e.g. font fallbacks — logged, never fatal */
  warnings: string[];
}

/** Convert Office file bytes to PDF bytes using the office2pdf CLI. */
export async function convertToPdf(bytes: Buffer, format: OfficeFormat, opts: Office2PdfOptions = {}): Promise<Office2PdfResult> {
  const bin = office2pdfBinary();
  if (!bin) throw new Error('office2pdf binary not found');

  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'office2pdf-'));
  try {
    const input = path.join(tmp, `input.${format}`);
    const output = path.join(tmp, 'output.pdf');
    await fs.writeFile(input, bytes);

    const args = [input, '-o', output];
    if (opts.paper) args.push('--paper', opts.paper);
    if (opts.landscape) args.push('--landscape');

    const stdout = await new Promise<string>((resolve, reject) => {
      let out = '';
      let err = '';
      const child = spawn(bin, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        reject(new Error(`office2pdf timed out after ${opts.timeoutMs ?? 60_000}ms`));
      }, opts.timeoutMs ?? 60_000);
      (timer as { unref?: () => void }).unref?.();
      child.stdout.on('data', d => { out += d; });
      child.stderr.on('data', d => { err += d; });
      child.on('error', e => { clearTimeout(timer); reject(e); });
      child.on('close', code => {
        clearTimeout(timer);
        if (code === 0) resolve(out + err);
        else reject(new Error(`office2pdf exited with ${code}: ${(err || out).slice(0, 300)}`));
      });
    });

    const pdf = await fs.readFile(output);
    const warnings = stdout
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(l => /^warning/i.test(l))
      .slice(0, 20);

    return { pdf, warnings };
  } finally {
    await fs.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }
}
