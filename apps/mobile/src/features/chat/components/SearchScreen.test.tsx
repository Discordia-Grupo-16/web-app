import { render, screen, userEvent } from '@testing-library/react-native';
import { PublicProfilesProvider, type PublicProfileSource } from '@discordia/core';
import type { MessageDto, PublicProfiles, Role } from '@discordia/api';
import { messagesService } from '@/shared/api';
import { SearchScreen } from './SearchScreen';

const ANA = '11111111-1111-4111-8111-111111111111';
const MODS = '33333333-3333-4333-8333-333333333333';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});
jest.mock('@discordia/core', () => ({
  ...jest.requireActual('@discordia/core'),
  useAuth: () => ({ user: { id: 'me', email: 'me@example.com', name: 'Yo', role: 'user' } }),
}));
jest.mock('@/shared/api', () => ({
  membersService: { listMembers: jest.fn(async () => []) },
  messagesService: { searchMessages: jest.fn() },
}));

const mods: Role = {
  id: MODS, server_id: 'srv', name: 'Moderador', is_default: false,
  permissions: 0, permission_names: [], position: 1, created_at: '2026-10-01T00:00:00Z',
};

const result: MessageDto = {
  messageId: 'm1', channelId: 'c1', serverId: 'srv', authorId: ANA, clientMessageId: 'c-m1',
  content: `hola <@${ANA}> y <@&${MODS}>`, createdAt: '2026-11-28T12:00:00Z', editedAt: null,
  reactions: [], reactionsVersion: 0,
  mentions: { userIds: [ANA], roleIds: [MODS], everyone: false },
};

// Ana is not passed as a member: her name has to be asked for because the result mentions her.
const profiles: PublicProfiles = new Map([[ANA, { id: ANA, name: 'Ana María', avatarUrl: null, bio: null }]]);
const source: PublicProfileSource = { getPublicProfiles: async () => profiles, peekPublicProfile: () => undefined };

describe('SearchScreen with mentions (SCRUM-47)', () => {
  beforeEach(() => {
    jest.mocked(messagesService.searchMessages).mockResolvedValue({ data: [result], hasMore: false });
  });

  // The marks stay in the content as `chat` stores them: a result must read like the message in the
  // chat, with names, and never show an id.
  it('shows the names of the mentions in a result instead of the marks', async () => {
    const user = userEvent.setup();
    await render(
      <PublicProfilesProvider source={source}>
        <SearchScreen serverId="srv" onClose={jest.fn()} roles={[mods]} />
      </PublicProfilesProvider>,
    );

    await user.type(screen.getByPlaceholderText('Buscar mensajes…'), 'hola');
    await user.press(screen.getByText('Buscar'));

    expect(await screen.findByText('@Ana María')).toBeOnTheScreen();
    expect(screen.getByText('@Moderador')).toBeOnTheScreen();
    expect(screen.queryByText(/<@/)).toBeNull();
  });
});
