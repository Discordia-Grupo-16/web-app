import { describe, expect, it } from 'vitest';
import { notificationSettingErrorText } from './texts';

describe('notificationSettingErrorText', () => {
    it('says why a setting was not saved, from the HTTP status', () => {
        const withStatus = (status: number) => ({ response: { status } });

        expect(notificationSettingErrorText(withStatus(400))).toBe('Este canal no tiene notificaciones.');
        expect(notificationSettingErrorText(withStatus(403))).toBe('Ya no tenés acceso a este canal o servidor.');
        expect(notificationSettingErrorText(withStatus(404))).toBe('Este canal ya no existe.');
        expect(notificationSettingErrorText(withStatus(500))).toBe('No se pudo guardar la preferencia. Probá de nuevo.');
        expect(notificationSettingErrorText(new Error('network'))).toBe('No se pudo guardar la preferencia. Probá de nuevo.');
        expect(notificationSettingErrorText(null)).toBe('No se pudo guardar la preferencia. Probá de nuevo.');
    });
});
