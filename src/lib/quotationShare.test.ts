import { describe, expect, it, vi } from 'vitest';
import { canShareFile, channelUrl, quotationPdfFileName, sharePdfFile } from './quotationShare';

const file = new File(['%PDF'], 'Quotation_QT1.pdf', { type: 'application/pdf' });

describe('quotationPdfFileName', () => {
  it('strips the "No." prefix and unsafe characters', () => {
    expect(quotationPdfFileName('No. QT00291226013')).toBe('Quotation_QT00291226013.pdf');
    expect(quotationPdfFileName('QT 001/2')).toBe('Quotation_QT_001_2.pdf');
    expect(quotationPdfFileName('')).toBe('Quotation_draft.pdf');
  });
});

describe('channelUrl', () => {
  it('builds LINE, WhatsApp and mailto links with the text encoded', () => {
    expect(channelUrl('line', 'a b\nc', 's')).toBe('https://line.me/R/msg/text/?a%20b%0Ac');
    expect(channelUrl('whatsapp', 'a b', 's')).toBe('https://wa.me/?text=a%20b');
    expect(channelUrl('email', 'body', 'Quotation No. 1')).toBe('mailto:?subject=Quotation%20No.%201&body=body');
    expect(channelUrl('email', 'b', 's', 'info@x.com')).toBe('mailto:info@x.com?subject=s&body=b');
  });
});

describe('sharePdfFile', () => {
  const nav = (share: any, canShare: any = () => true) => ({ share, canShare }) as any;
  it('shares the real file through the system share sheet', async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    expect(await sharePdfFile(file, { text: 't', subject: 's' }, nav(share))).toBe('shared');
    expect(share).toHaveBeenCalledWith({ files: [file], title: 's', text: 't' });
  });
  it('reports cancel, needs-tap and unsupported', async () => {
    expect(await sharePdfFile(file, { text: '', subject: '' }, nav(vi.fn().mockRejectedValue({ name: 'AbortError' })))).toBe('cancelled');
    expect(await sharePdfFile(file, { text: '', subject: '' }, nav(vi.fn().mockRejectedValue({ name: 'NotAllowedError' })))).toBe('needs-tap');
    expect(await sharePdfFile(file, { text: '', subject: '' }, nav(vi.fn().mockRejectedValue({ name: 'TypeError' })))).toBe('unsupported');
    expect(await sharePdfFile(file, { text: '', subject: '' }, nav(vi.fn(), () => false))).toBe('unsupported');
    expect(await sharePdfFile(file, { text: '', subject: '' }, undefined)).toBe('unsupported');
    expect(canShareFile(file, {} as any)).toBe(false);
  });
});
