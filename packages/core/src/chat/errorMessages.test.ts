import { describe, expect, it } from 'vitest';
import { deleteErrorText, editErrorText, reactionErrorText } from './errorMessages';

const httpError = (status: number) => Object.assign(new Error('http'), { response: { status } });

describe('editErrorText', () => {
    it.each([
        [400, 'El mensaje no es válido.'],
        [403, 'No tenés permiso para editar este mensaje.'],
        [404, 'Este mensaje ya no existe.'],
        [500, 'No se pudo editar el mensaje.'],
    ])('explains an HTTP %i', (status, text) => {
        expect(editErrorText(httpError(status))).toBe(text);
    });

    it('explains a banned-word rejection without changing other HTTP 400 errors', () => {
        const bannedWordError = Object.assign(new Error('http'), {
            response: { status: 400, data: { detail: 'el mensaje contiene una palabra prohibida en este servidor' } },
        });
        const otherBadRequest = Object.assign(new Error('http'), {
            response: { status: 400, data: { detail: 'un mensaje puede mencionar como máximo a 20 usuarios y 5 roles distintos' } },
        });

        expect(editErrorText(bannedWordError)).toBe('Tu mensaje contiene una palabra prohibida en este servidor.');
        expect(editErrorText(otherBadRequest)).toBe('El mensaje no es válido.');
    });

    it('falls back to the generic text when there is no HTTP answer (network down) or no error at all', () => {
        expect(editErrorText(new Error('Network Error'))).toBe('No se pudo editar el mensaje.');
        expect(editErrorText(null)).toBe('No se pudo editar el mensaje.');
        expect(editErrorText(undefined)).toBe('No se pudo editar el mensaje.');
    });
});

describe('deleteErrorText', () => {
    it.each([
        [403, 'No tenés permiso para eliminar este mensaje.'],
        [404, 'Este mensaje ya no existe.'],
        [500, 'No se pudo eliminar el mensaje.'],
    ])('explains an HTTP %i', (status, text) => {
        expect(deleteErrorText(httpError(status))).toBe(text);
    });

    it('falls back to the generic text without an HTTP answer', () => {
        expect(deleteErrorText(new Error('Network Error'))).toBe('No se pudo eliminar el mensaje.');
        expect(deleteErrorText(null)).toBe('No se pudo eliminar el mensaje.');
    });
});

describe('reactionErrorText', () => {
    it.each([
        [400, 'Ese emoji no se puede usar.'],
        [403, 'No tenés permiso para reaccionar en este canal.'],
        [404, 'El mensaje ya no existe.'],
        [409, 'Este mensaje ya tiene 20 emojis distintos.'],
        [500, 'No se pudo reaccionar. Probá de nuevo.'],
    ])('explains an HTTP %i', (status, text) => {
        expect(reactionErrorText(httpError(status))).toBe(text);
    });

    it('falls back to the generic text without an HTTP answer', () => {
        expect(reactionErrorText(new Error('Network Error'))).toBe('No se pudo reaccionar. Probá de nuevo.');
        expect(reactionErrorText(undefined)).toBe('No se pudo reaccionar. Probá de nuevo.');
    });
});
