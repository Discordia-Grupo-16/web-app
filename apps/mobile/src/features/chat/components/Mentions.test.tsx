import { render, screen, userEvent } from '@testing-library/react-native';
import {
  PublicProfilesProvider,
  type ChatMessage,
  type MentionDirectory,
  type PublicProfileSource,
  type RejectedMessage,
} from '@discordia/core';
import type { MentionsDto, MessageAttachment, User } from '@discordia/api';
import { UnreadMarks } from '@/shared/ui/UnreadMarks';
import { MessageComposer } from './MessageComposer';
import { MessageList } from './MessageList';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.useFakeTimers();

const ANA = '11111111-1111-4111-8111-111111111111';
const BETO = '22222222-2222-4222-8222-222222222222';
const GONE = '44444444-4444-4444-8444-444444444444';
const MODS = '33333333-3333-4333-8333-333333333333';

const directory: MentionDirectory = {
  names: {
    user: (id) => ({ [ANA]: 'Ana María', [BETO]: 'Beto' })[id],
    role: (id) => ({ [MODS]: 'Moderador' })[id],
  },
  users: [{ id: ANA, label: 'Ana María' }, { id: BETO, label: 'Beto' }],
  roles: [{ id: MODS, label: 'Moderador' }],
  myRoleIds: [MODS],
};

const renderComposer = async (
  props: Partial<{ canMentionEveryone: boolean; rejected: RejectedMessage | null; editing: { initialContent: string; onSave: (c: string) => Promise<void>; onCancel: () => void } }> = {},
) => {
  const onSend = jest.fn();
  const user = userEvent.setup();
  await render(
    <MessageComposer
      channelName="general"
      status="open"
      maxLength={2000}
      rejected={null}
      onSend={onSend}
      onRejectedHandled={jest.fn()}
      canSendMessages
      mentionDirectory={directory}
      canMentionEveryone
      {...props}
    />,
  );
  return { user, onSend };
};

const input = () => screen.getByPlaceholderText('Enviar mensaje a #general');
const suggestion = (label: string) => screen.queryByLabelText(label);

describe('MessageComposer with mentions (SCRUM-47)', () => {
  it('@ opens the suggestions; a tap shows the name and the send carries the mark, never the id', async () => {
    const { user, onSend } = await renderComposer();

    await user.type(input(), 'hola @an');
    expect(suggestion('@Ana María')).toBeOnTheScreen();
    expect(suggestion('@Beto')).toBeNull();

    await user.press(suggestion('@Ana María')!);
    expect(input()).toHaveDisplayValue('hola @Ana María ');
    expect(suggestion('@Ana María')).toBeNull();

    await user.press(screen.getByLabelText('Enviar mensaje'));
    expect(onSend).toHaveBeenCalledWith(`hola <@${ANA}> `, undefined);
  });

  it('with MENTION_EVERYONE it offers the roles and @everyone', async () => {
    const { user } = await renderComposer();
    await user.type(input(), '@');
    expect(suggestion('@Moderador')).toBeOnTheScreen();
    expect(suggestion('@everyone')).toBeOnTheScreen();
  });

  it('without MENTION_EVERYONE it offers neither roles nor @everyone (CA4)', async () => {
    const { user } = await renderComposer({ canMentionEveryone: false });
    await user.type(input(), '@');
    expect(suggestion('@Ana María')).toBeOnTheScreen();
    expect(suggestion('@Moderador')).toBeNull();
    expect(suggestion('@everyone')).toBeNull();
  });

  it('editing shows names instead of marks and saves the marks', async () => {
    const onSave = jest.fn(async () => {});
    const { user } = await renderComposer({ editing: { initialContent: `hola <@&${MODS}>`, onSave, onCancel: jest.fn() } });

    expect(input()).toHaveDisplayValue('hola @Moderador');
    await user.type(input(), '!');
    await user.press(screen.getByLabelText('Guardar edición'));

    expect(onSave).toHaveBeenCalledWith(`hola <@&${MODS}>!`);
  });

  it('a message the server rejected comes back with names', async () => {
    await renderComposer({
      rejected: { channelId: 'c1', content: `hola <@${ANA}>`, code: 'TOO_MANY_MENTIONS', message: 'Un mensaje puede mencionar como máximo a 20 personas y 5 roles.' },
    });

    expect(input()).toHaveDisplayValue('hola @Ana María');
    expect(screen.getByText('Un mensaje puede mencionar como máximo a 20 personas y 5 roles.')).toBeOnTheScreen();
  });
});

describe('MessageComposer with mentions and attachments', () => {
  const photo: MessageAttachment = { url: 'https://cdn/photo.png', filename: 'photo.png', contentType: 'image/png' };

  // The two features share the send: a mark must not cost the attachment, nor the attachment the
  // mark, and neither may be left behind for the next message.
  const renderWithAttach = async () => {
    const onSend = jest.fn();
    const user = userEvent.setup();
    await render(
      <MessageComposer
        channelName="general"
        status="open"
        maxLength={2000}
        rejected={null}
        onSend={onSend}
        onAttach={jest.fn().mockResolvedValue(photo)}
        onRejectedHandled={jest.fn()}
        canSendMessages
        mentionDirectory={directory}
        canMentionEveryone
      />,
    );
    const attach = async () => {
      await user.press(screen.getByLabelText('Adjuntar archivo'));
      await screen.findByLabelText('Quitar photo.png');
    };
    return { onSend, user, attach };
  };

  it('sends the mark and the attachment together, and clears both', async () => {
    const { onSend, user, attach } = await renderWithAttach();

    await attach();
    await user.type(input(), 'mirá @an');
    await user.press(suggestion('@Ana María')!);
    await user.press(screen.getByLabelText('Enviar mensaje'));

    expect(onSend).toHaveBeenCalledWith(`mirá <@${ANA}> `, [photo]);
    expect(input()).toHaveDisplayValue('');
    expect(screen.queryByLabelText('Quitar photo.png')).toBeNull();
  });

  it('an attachment with no text can be sent', async () => {
    const { onSend, user, attach } = await renderWithAttach();

    await attach();
    await user.press(screen.getByLabelText('Enviar mensaje'));

    expect(onSend).toHaveBeenCalledWith('', [photo]);
  });
});

describe('MessageList with mentions (SCRUM-47)', () => {
  const me: User = { id: 'me', email: 'me@example.com', name: 'Yo', role: 'user' };
  const none: MentionsDto = { userIds: [], roleIds: [], everyone: false };
  const message = (id: string, content: string, mentions: MentionsDto): ChatMessage => ({
    messageId: id, clientMessageId: id, channelId: 'c1', serverId: 's1', authorId: BETO, content,
    createdAt: '2026-11-28T12:00:00Z', mentions,
  });

  const renderList = async (messages: ChatMessage[]) => {
    const source: PublicProfileSource = { getPublicProfiles: jest.fn(async () => new Map()), peekPublicProfile: () => undefined };
    await render(
      <PublicProfilesProvider source={source}>
        <MessageList
          channelName="general" messages={messages} pending={[]} currentUser={me} canRetry onRetry={jest.fn()}
          onDiscard={jest.fn()} historyLoaded historyError={false} onRetryHistory={jest.fn()} hasMore={false}
          loadingMore={false} loadMoreError={false} onLoadMore={jest.fn()} onRetryLoadMore={jest.fn()}
          canEditOwn onStartEdit={jest.fn()} canManageMessages={false} onDelete={jest.fn(async () => {})}
          canAddReactions={false} onReact={jest.fn(async () => {})} mentionDirectory={directory}
        />
      </PublicProfilesProvider>,
    );
  };

  it('a resolved mention is shown with the name and stands out', async () => {
    await renderList([message('m1', `hola <@${ANA}>`, { ...none, userIds: [ANA] })]);

    expect(screen.getByTestId('mention-user')).toHaveTextContent('@Ana María');
  });

  it('an unresolved one is plain text, and an unknown one never shows the id (CA4)', async () => {
    await renderList([message('m1', `@everyone y <@${GONE}>`, none)]);

    expect(screen.queryByTestId('mention-everyone')).toBeNull();
    expect(screen.getByText('@everyone y @usuario-desconocido')).toBeOnTheScreen();
    expect(screen.queryByText(new RegExp(GONE))).toBeNull();
  });

  it('the row stands out when it mentions the user, also by a role', async () => {
    await renderList([
      message('m1', `<@&${MODS}>`, { ...none, roleIds: [MODS] }),
      message('m2', 'nada', none),
    ]);

    expect(screen.getAllByTestId('message-highlighted')).toHaveLength(1);
  });
});

describe('UnreadMarks', () => {
  it('shows the count of mentions', async () => {
    await render(<UnreadMarks mentionCount={7} highlight what="el canal general" />);
    expect(screen.getByText('7')).toBeOnTheScreen();
  });

  it('shows 99+ from the cap of the server', async () => {
    await render(<UnreadMarks mentionCount={100} highlight what="el canal general" />);
    expect(screen.getByText('99+')).toBeOnTheScreen();
  });

  it('without mentions it is the white dot, or the red one when highlighted (level all, SCRUM-78)', async () => {
    await render(<UnreadMarks mentionCount={0} highlight={false} what="el canal general" />);
    expect(screen.getByTestId('unread-dot')).toBeOnTheScreen();
    expect(screen.queryByTestId('highlight-dot')).toBeNull();
  });

  it('highlighted without mentions is the red dot, without a count', async () => {
    await render(<UnreadMarks mentionCount={0} highlight what="el canal general" />);
    expect(screen.getByLabelText('Mensajes nuevos en el canal general')).toBeOnTheScreen();
    expect(screen.queryByTestId('unread-dot')).toBeNull();
  });
});
