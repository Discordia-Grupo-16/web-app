import type { AxiosInstance } from 'axios';

export interface BannedWord {
    id: string;
    server_id: string;
    word: string;
}

export interface BannedWordsPage {
    data: BannedWord[];
    meta: {
        total: number;
        limit: number;
        offset: number;
    };
}

export const createBannedWordsService = (apiClient: AxiosInstance) => ({
    list: (serverId: string, limit = 20, offset = 0): Promise<BannedWordsPage> =>
        apiClient
            .get<BannedWordsPage>('/api/v1/banned_words', {
                params: { server_id: serverId, limit, offset },
            })
            .then(response => response.data),

    ban: (serverId: string, word: string): Promise<BannedWord> =>
        apiClient
            .post<{ data: BannedWord }>('/api/v1/banned_words', {
                server_id: serverId,
                word,
            })
            .then(response => response.data.data),

    unban: (serverId: string, wordId: string): Promise<void> =>
        apiClient
            .delete(`/api/v1/banned_words/${wordId}`, {
                params: { server_id: serverId },
            })
            .then(() => undefined),
});
