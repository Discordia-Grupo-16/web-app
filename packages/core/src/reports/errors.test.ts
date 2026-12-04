import { describe, expect, it } from 'vitest';
import { classifyReportError } from './errors';

const httpError = (status: number) => ({ isAxiosError: true, response: { status } });
const noResponse = { isAxiosError: true, response: undefined };

describe('classifyReportError', () => {
    it('409 is already-reported', () => {
        expect(classifyReportError(httpError(409), 'message')).toBe('already-reported');
        expect(classifyReportError(httpError(409), 'user')).toBe('already-reported');
    });

    it('404 on a message is channel-gone', () => {
        expect(classifyReportError(httpError(404), 'message')).toBe('channel-gone');
    });

    it('404 on a user is user-gone', () => {
        expect(classifyReportError(httpError(404), 'user')).toBe('user-gone');
    });

    it('403 is no-access', () => {
        expect(classifyReportError(httpError(403), 'message')).toBe('no-access');
    });

    it('422 is invalid', () => {
        expect(classifyReportError(httpError(422), 'user')).toBe('invalid');
    });

    it('no response is network', () => {
        expect(classifyReportError(noResponse, 'message')).toBe('network');
    });

    it.each([500, 502, 503])('%s is service', status => {
        expect(classifyReportError(httpError(status), 'message')).toBe('service');
    });

    it('anything else is service', () => {
        expect(classifyReportError(new Error('boom'), 'user')).toBe('service');
    });
});
