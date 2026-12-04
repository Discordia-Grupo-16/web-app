import { describe, expect, it } from 'vitest';
import { REPORT_REASON_MAX, reportReasonLength } from './reason';

describe('reportReasonLength', () => {
    it('counts an emoji as one', () => {
        expect(reportReasonLength('😀👍🏽')).toBe(3);
        expect(reportReasonLength('ñandú')).toBe(5);
    });

    it('ignores edge spaces', () => {
        expect(reportReasonLength('  Spam en todos lados \n')).toBe(19);
        expect(reportReasonLength('   ')).toBe(0);
    });

    it('500 is valid and 501 is not', () => {
        expect(reportReasonLength('a'.repeat(500))).toBe(REPORT_REASON_MAX);
        expect(reportReasonLength(`${'😀'.repeat(501)}  `)).toBe(501);
    });
});
