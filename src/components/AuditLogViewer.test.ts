import { describe, expect, it } from 'vitest';
import { AUDIT_ACTIONS } from '../../server/lib/auditLog';
import { ACTION_LABELS_EN } from './AuditLogViewer';

describe('Audit log action labels in EN mode', () => {
  it('has an English label for every action the server records', () => {
    for (const code of Object.keys(AUDIT_ACTIONS)) expect(ACTION_LABELS_EN[code], code).toBeTruthy();
  });
  it('contains no Thai characters', () => {
    for (const v of Object.values(ACTION_LABELS_EN)) expect(/[\u0E00-\u0E7F]/.test(v), v).toBe(false);
  });
});
