import type { AxiosInstance } from 'axios';
import { describe, expect, it, vi } from 'vitest';

import { createBannedWordsService } from './service';

describe('banned words service', () => {
    it('lists words with pagination and returns the response body', async () => {
        const page = {
            data: [{ id: 'word-id', server_id: 'server-id', word: 'spam' }],
            meta: { total: 1, limit: 10, offset: 0 },
        };
        const api = {
            get: vi.fn().mockResolvedValue({ data: page }),
        } as unknown as AxiosInstance;

        await expect(createBannedWordsService(api).list('server-id', 10, 0)).resolves.toEqual(
            page,
        );
        expect(api.get).toHaveBeenCalledWith('/api/v1/banned_words', {
            params: { server_id: 'server-id', limit: 10, offset: 0 },
        });
    });

    it('creates a banned word and unwraps the response', async () => {
        const word = { id: 'word-id', server_id: 'server-id', word: 'spam' };
        const api = {
            post: vi.fn().mockResolvedValue({ data: { data: word } }),
        } as unknown as AxiosInstance;

        await expect(createBannedWordsService(api).ban('server-id', 'spam')).resolves.toEqual(
            word,
        );
        expect(api.post).toHaveBeenCalledWith('/api/v1/banned_words', {
            server_id: 'server-id',
            word: 'spam',
        });
    });

    it('deletes a banned word for the specified server', async () => {
        const api = {
            delete: vi.fn().mockResolvedValue({}),
        } as unknown as AxiosInstance;

        await expect(
            createBannedWordsService(api).unban('server-id', 'word-id'),
        ).resolves.toBeUndefined();
        expect(api.delete).toHaveBeenCalledWith('/api/v1/banned_words/word-id', {
            params: { server_id: 'server-id' },
        });
    });
});
