import { describe, expect, it } from 'vitest';
import { classifyRoleReorderError } from './reorderErrors';

const axiosError = (status?: number) => ({
    isAxiosError: true,
    response: status === undefined ? undefined : { status },
});

describe('classifyRoleReorderError', () => {
    it('takes a 403 as a rejection with the reason of the backend', () => {
        expect(classifyRoleReorderError(axiosError(403))).toBe('rejected');
    });

    it('takes a 412 as a list that changed meanwhile', () => {
        expect(classifyRoleReorderError(axiosError(412))).toBe('conflict');
    });

    it('takes a 404 as a server that no longer exists', () => {
        expect(classifyRoleReorderError(axiosError(404))).toBe('server-gone');
    });

    it('takes no response as no connection', () => {
        expect(classifyRoleReorderError(axiosError())).toBe('network');
    });

    it.each([422, 428, 500, 503])('takes a %i as a failure of the service', status => {
        expect(classifyRoleReorderError(axiosError(status))).toBe('service');
    });

    it('takes an error that is not from axios as a failure of the service', () => {
        expect(classifyRoleReorderError(new Error('boom'))).toBe('service');
    });
});
