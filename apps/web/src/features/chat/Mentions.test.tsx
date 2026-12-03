import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import {
    EMPTY_MENTION_DIRECTORY,
    PublicProfilesProvider,
    type ChatMessage,
    type MentionDirectory,
    type PublicProfileSource,
    type RejectedMessage,
} from '@discordia/core';
import type { MentionsDto, MessageAttachment, User } from '@discordia/api';
import { ProfileViewerContext } from '@/shared/profile/ProfileViewerContext';
import { MessageComposer } from './MessageComposer';
import { MessageEditor } from './MessageEditor';
import { MessageList } from './MessageList';

const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';
const GONE = '44444444-4444-4444-8444-444444444444';
const MODS = '33333333-3333-4333-8333-333333333333';

const directory: MentionDirectory = {
    names: {
        user: (id) => ({ [ANA]: 'Ana María', [BETO]: 'Beto', me: 'Yo' })[id],
        role: (id) => ({ [MODS]: 'Moderador' })[id],
    },
    users: [{ id: ANA, label: 'Ana María' }, { id: BETO, label: 'Beto' }],
    roles: [{ id: MODS, label: 'Moderador' }],
    myRoleIds: [MODS],
};

const renderComposer = (
    overrides: { canMentionEveryone?: boolean; rejected?: RejectedMessage | null } = {},
) => {
    const onSend = vi.fn();
    const props = {
        channelName: 'general',
        status: 'open' as const,
        maxLength: 2000,
        onSend,
        onUpload: vi.fn(),
        onRejectedHandled: vi.fn(),
        canSendMessages: true,
        mentionDirectory: directory,
        canMentionEveryone: overrides.canMentionEveryone ?? true,
    };
    const view = render(<MessageComposer {...props} rejected={null} />);
    return {
        onSend,
        user: userEvent.setup(),
        reject: (rejected: RejectedMessage) => view.rerender(<MessageComposer {...props} rejected={rejected} />),
    };
};

const box = () => screen.getByPlaceholderText(/#general/);
const options = () => screen.queryAllByRole('option').map((option) => option.textContent);

describe('MessageComposer with mentions (SCRUM-47)', () => {
    it('@ opens the suggestions; picking shows the name and the send carries the mark, never the id', async () => {
        const { onSend, user } = renderComposer();

        await user.type(box(), 'hola @an');
        expect(options()).toEqual(['@Ana María']);

        await user.click(screen.getByRole('option', { name: '@Ana María' }));
        expect(box()).toHaveValue('hola @Ana María ');
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();

        await user.type(box(), 'qué tal{Enter}');
        expect(onSend).toHaveBeenCalledWith(`hola <@${ANA}> qué tal`, undefined);
        expect(box()).toHaveValue('');
    });

    it('the arrows and Enter pick without sending, and Escape closes the list', async () => {
        const { onSend, user } = renderComposer();

        await user.type(box(), '@');
        expect(options()).toEqual(['@Ana María', '@Beto', '@ModeradorRol', '@everyoneAvisa a todos los que ven el canal']);
        await user.keyboard('{ArrowDown}{Enter}');
        expect(box()).toHaveValue('@Beto ');
        expect(onSend).not.toHaveBeenCalled();

        await user.type(box(), '@');
        await user.keyboard('{Escape}');
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });

    it('without MENTION_EVERYONE neither roles nor @everyone are offered (CA4)', async () => {
        const { user } = renderComposer({ canMentionEveryone: false });

        await user.type(box(), '@');

        expect(options()).toEqual(['@Ana María', '@Beto']);
    });

    it('a role picked is sent as a role mark, and @everyone as itself', async () => {
        const { onSend, user } = renderComposer();

        await user.type(box(), '@mod');
        await user.keyboard('{Enter}');
        await user.type(box(), '@ev');
        await user.keyboard('{Enter}{Enter}');

        expect(onSend).toHaveBeenCalledWith(`<@&${MODS}> @everyone `, undefined);
    });

    it('more than 20 people is told before sending, with the text of the server', async () => {
        const { onSend, user } = renderComposer();
        const marks = Array.from({ length: 21 }, (_, i) => `<@${String(i).padStart(8, 'a')}-0000-4000-8000-000000000000>`).join(' ');

        // Pasted marks are text the server reads too, so they count.
        await user.click(box());
        await user.paste(marks);
        await user.keyboard('{Enter}');

        expect(onSend).not.toHaveBeenCalled();
        expect(screen.getByRole('alert')).toHaveTextContent('Un mensaje puede mencionar como máximo a 20 personas y 5 roles.');
    });

    it('a message the server rejected comes back with names, and sending it again keeps the marks', async () => {
        const { onSend, user, reject } = renderComposer();

        reject({ channelId: 'c1', content: `hola <@${ANA}>`, code: 'TOO_MANY_MENTIONS', message: 'Un mensaje puede mencionar como máximo a 20 personas y 5 roles.' });

        expect(box()).toHaveValue('hola @Ana María');
        expect(screen.getByRole('alert')).toHaveTextContent('como máximo a 20 personas');
        await user.type(box(), '{Enter}');
        expect(onSend).toHaveBeenCalledWith(`hola <@${ANA}>`, undefined);
    });
});

describe('MessageComposer with mentions and attachments', () => {
    const photo: MessageAttachment = { url: 'https://cdn/photo.png', filename: 'photo.png', contentType: 'image/png' };

    // The two features share the send: a mark must not cost the attachment, nor the attachment the
    // mark, and neither may be left behind for the next message.
    const renderWithUpload = () => {
        const onSend = vi.fn();
        const { container } = render(
            <MessageComposer
                channelName="general"
                status="open"
                maxLength={2000}
                onSend={onSend}
                onUpload={vi.fn().mockResolvedValue(photo)}
                rejected={null}
                onRejectedHandled={vi.fn()}
                canSendMessages
                mentionDirectory={directory}
                canMentionEveryone
            />,
        );
        const file = container.querySelector<HTMLInputElement>('input[type="file"]')!;
        const user = userEvent.setup();
        const attach = async () => {
            await user.upload(file, new File(['x'], 'photo.png', { type: 'image/png' }));
            await screen.findByLabelText('Quitar photo.png');
        };
        return { onSend, user, attach };
    };

    it('sends the mark and the attachment together, and clears both', async () => {
        const { onSend, user, attach } = renderWithUpload();

        await attach();
        await user.type(box(), 'mirá @an');
        await user.click(screen.getByRole('option', { name: '@Ana María' }));
        await user.type(box(), '{Enter}');

        expect(onSend).toHaveBeenCalledWith(`mirá <@${ANA}> `, [photo]);
        expect(box()).toHaveValue('');
        expect(screen.queryByLabelText('Quitar photo.png')).not.toBeInTheDocument();
    });

    it('an attachment with no text can be sent', async () => {
        const { onSend, user, attach } = renderWithUpload();

        await attach();
        await user.click(screen.getByLabelText('Enviar mensaje'));

        expect(onSend).toHaveBeenCalledWith('', [photo]);
    });
});

describe('MessageEditor with mentions (SCRUM-47)', () => {
    it('shows names instead of marks, and saves the marks', async () => {
        const onSave = vi.fn(async () => {});
        const user = userEvent.setup();
        render(
            <MessageEditor
                initialContent={`hola <@${ANA}>`}
                maxLength={2000}
                onSave={onSave}
                onCancel={vi.fn()}
                mentionDirectory={directory}
                canMentionEveryone
            />,
        );
        const editor = screen.getByRole('textbox', { name: 'Editar mensaje' });
        expect(editor).toHaveValue('hola @Ana María');

        await user.type(editor, ' y @be');
        await user.keyboard('{Enter}');
        await user.keyboard('{Enter}');

        expect(onSave).toHaveBeenCalledWith(`hola <@${ANA}> y <@${BETO}> `);
    });

    it('with the suggestions open, Escape closes them and does not cancel the edit', async () => {
        const onCancel = vi.fn();
        const user = userEvent.setup();
        render(<MessageEditor initialContent="hola" maxLength={2000} onSave={vi.fn()} onCancel={onCancel} mentionDirectory={directory} />);

        await user.type(screen.getByRole('textbox', { name: 'Editar mensaje' }), ' @a');
        await user.keyboard('{Escape}');

        expect(onCancel).not.toHaveBeenCalled();
        expect(screen.queryByRole('listbox')).not.toBeInTheDocument();
    });
});

describe('MessageList with mentions (SCRUM-47)', () => {
    const me: User = { id: 'me', email: 'me@example.com', name: 'Yo', role: 'user' };
    const message = (id: string, content: string, mentions: MentionsDto, authorId = BETO): ChatMessage => ({
        messageId: id, clientMessageId: `c-${id}`, channelId: 'c1', serverId: 's1', authorId, content,
        createdAt: '2026-11-28T12:00:00Z', mentions,
    });
    const none: MentionsDto = { userIds: [], roleIds: [], everyone: false };

    const renderList = (messages: ChatMessage[], mentionDirectory: MentionDirectory = directory) => {
        const source: PublicProfileSource = { getPublicProfiles: vi.fn(async () => new Map()), peekPublicProfile: () => undefined };
        return render(
            <PublicProfilesProvider source={source}>
                <ProfileViewerContext.Provider value={{ openProfile: vi.fn() }}>
                    <MessageList
                        channelName="general" topic={null} messages={messages} pending={[]} currentUser={me}
                        canRetry onRetry={vi.fn()} onDiscard={vi.fn()} historyLoaded historyError={false}
                        onRetryHistory={vi.fn()} hasMore={false} loadingMore={false} loadMoreError={false}
                        onLoadMore={vi.fn()} onRetryLoadMore={vi.fn()} canEditOwn maxLength={2000}
                        onEdit={vi.fn(async () => {})} canManageMessages={false} onDelete={vi.fn(async () => {})}
                        canAddReactions={false} onReact={vi.fn(async () => {})} mentionDirectory={mentionDirectory}
                    />
                </ProfileViewerContext.Provider>
            </PublicProfilesProvider>,
        );
    };

    it('a resolved mention is shown with the name and stands out', async () => {
        const { container } = renderList([message('m1', `hola <@${ANA}>`, { ...none, userIds: [ANA] })]);

        await waitFor(() => expect(container.querySelector('[data-mention="user"]')).toHaveTextContent('@Ana María'));
    });

    it('an unresolved one is plain text, and an unknown one never shows the id (CA4)', () => {
        const { container } = renderList([
            message('m1', `@everyone y <@&${MODS}> y <@${GONE}>`, none),
        ]);

        expect(container.querySelector('[data-mention]')).toBeNull();
        expect(screen.getByText('@everyone y @Moderador y @usuario-desconocido')).toBeInTheDocument();
        expect(container.textContent).not.toContain(GONE);
    });

    it('the row stands out when it mentions the user, directly, by a role or with @everyone', () => {
        const { container } = renderList([
            message('m1', 'hola <@me>', { ...none, userIds: ['me'] }),
            message('m2', `<@&${MODS}>`, { ...none, roleIds: [MODS] }),
            message('m3', '@everyone', { ...none, everyone: true }),
            message('m4', 'nada', none),
            message('m5', '@everyone', { ...none, everyone: true }, 'me'),
        ]);

        expect(container.querySelectorAll('[data-highlighted]')).toHaveLength(3);
    });

    it('without a directory the content still renders, with nothing known', () => {
        renderList([message('m1', `hola <@${ANA}>`, { ...none, userIds: [ANA] })], EMPTY_MENTION_DIRECTORY);

        expect(screen.getByText('@usuario-desconocido')).toBeInTheDocument();
    });
});
