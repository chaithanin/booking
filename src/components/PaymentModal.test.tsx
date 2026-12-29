import { describe, expect, it } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { PaymentModal } from './PaymentModal';

const render = (project: string) => renderToStaticMarkup(<PaymentModal project={project} unit="A501" quotationNo="No. QT001" customerName="Somchai Jaidee" amount={100000} onClose={() => {}} />);

describe('PaymentModal', () => {
  it('Love It shows only its own Bangkok Bank account', () => {
    const html = render('Project LOVEIT');
    expect(html).toContain('342-4-67055-6');
    expect(html).toContain('CHAITHANIN CO., LTD.');
    expect(html).not.toContain('173-1-40517-0');
    expect(html).not.toContain('Sun Light');
  });
  it('Lumina shows its own Kasikornbank account and slip email', () => {
    const html = render('Project LUMINA');
    expect(html).toContain('330-2-55221-6');
    expect(html).toContain('info@luminaluxurypoolvilla.com');
    expect(html).not.toContain('173-1-40517-0');
  });
  it('Love It shows its slip email', () => {
    expect(render('Project LOVEIT')).toContain('info@loveitwongamatbeach.com');
  });
  it('other projects show The Sun Light Residence 9 with K-Bank and BBL', () => {
    const html = render('CITY GARDEN TOWER');
    expect(html).toContain('173-1-40517-0');
    expect(html).toContain('342-4-80770-3');
    expect(html).toContain('The Sun Light Residence 9 Co., Ltd.');
    expect(html).not.toContain('342-4-67055-6');
  });
  it('shows the deposit, the quotation context and the pay-slip instruction', () => {
    const html = render('CITY GARDEN TOWER');
    expect(html).toContain('100,000');
    expect(html).toContain('A501');
    expect(html).toContain('QT001');
    expect(html).toContain('copy of the pay slip');
    expect(html).toContain('data-testid="pay-send-line"');
  });
  it('shows a notice instead of a QR while no QR file exists', () => {
    expect(render('CITY GARDEN TOWER')).toContain('No payment QR for this project yet');
  });
});
