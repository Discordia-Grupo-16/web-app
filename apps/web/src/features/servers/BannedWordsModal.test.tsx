import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bannedWordsService } from '@/shared/api';
import { BannedWordsModal } from './BannedWordsModal';

vi.mock('@/shared/api', () => ({
    bannedWordsService: {
        list: vi.fn(),
        ban: vi.fn(),
        unban: vi.fn(),
    },
}));

const page = {
    data: [{ id: 'word-id', server_id: 'server-id', word: 'spam' }],
    meta: { total: 1, limit: 20, offset: 0 },
};

describe('BannedWordsModal web', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(bannedWordsService.list).mockResolvedValue(page);
        vi.mocked(bannedWordsService.ban).mockResolvedValue({
            id: 'new-word-id',
            server_id: 'server-id',
            word: 'flood',
        });
        vi.mocked(bannedWordsService.unban).mockResolvedValue();
    });

    it('lists the server banned words', async () => {
        render(<BannedWordsModal serverId="server-id" onClose={vi.fn()} />);

        expect(await screen.findByText('spam')).toBeInTheDocument();
        expect(bannedWordsService.list).toHaveBeenCalledWith('server-id', 20, 0);
    });

    it('asks for confirmation before banning and keeps the confirmation non-danger', async () => {
        const user = userEvent.setup();
        render(<BannedWordsModal serverId="server-id" onClose={vi.fn()} />);
        await screen.findByText('spam');

        await user.type(screen.getByRole('textbox', { name: 'Nueva palabra baneada' }), 'flood');
        await user.click(screen.getByRole('button', { name: /^Banear$/ }));

        expect(screen.getByText('¿Confirmás banear "flood" en este servidor?')).toBeInTheDocument();
        const confirmations = screen.getAllByRole('button', { name: /^Banear$/ });
        expect(confirmations[1]).toHaveStyle({ background: '#7289da' });

        await user.click(confirmations[1]);
        await waitFor(() => expect(bannedWordsService.ban).toHaveBeenCalledWith('server-id', 'flood'));
        expect(bannedWordsService.list).toHaveBeenLastCalledWith('server-id', 20, 0);
    });

    it('asks for confirmation before unbanning and uses the danger style', async () => {
        const user = userEvent.setup();
        render(<BannedWordsModal serverId="server-id" onClose={vi.fn()} />);
        await screen.findByText('spam');

        await user.click(screen.getByRole('button', { name: 'Desbanear' }));

        expect(screen.getByText('¿Confirmás desbanear "spam"?')).toBeInTheDocument();
        const unbanButtons = screen.getAllByRole('button', { name: /^Desbanear$/ });
        const confirmation = unbanButtons[unbanButtons.length - 1];
        expect(confirmation).toHaveStyle({ background: '#ed4245' });

        await user.click(confirmation);
        await waitFor(() => expect(bannedWordsService.unban).toHaveBeenCalledWith('server-id', 'word-id'));
    });
});
