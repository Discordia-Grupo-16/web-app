import { Alert } from 'react-native';
import { act, render, screen, userEvent, waitFor } from '@testing-library/react-native';
import { PublicProfilesProvider, type ChatMessage, type PendingMessage, type PublicProfileSource } from '@discordia/core';
import type { PublicUser, User } from '@discordia/api';
import { MessageList } from './MessageList';

const mockPush = jest.fn();

jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

const me: User = { id: 'me', email: 'me@example.com', name: 'Felipe', role: 'user' };
const milton: PublicUser = { id: 'milton', name: 'Milton', avatarUrl: 'https://cdn/milton.png', bio: null };

const message = (messageId: string, authorId: string): ChatMessage =>
  ({
    messageId,
    clientMessageId: messageId,
    authorId,
    channelId: 'c1',
    content: `texto ${messageId}`,
    createdAt: '2026-10-04T12:00:00Z',
  }) as ChatMessage;

const renderList = async (
  messages: ChatMessage[],
  profiles: Record<string, PublicUser | null>,
  getPublicProfiles?: PublicProfileSource['getPublicProfiles'],
  edit: {
    canEditOwn?: boolean;
    onStartEdit?: (messageId: string) => void;
    canManageMessages?: boolean;
    onDelete?: (messageId: string) => Promise<void>;
    onReportMessage?: (message: ChatMessage) => void;
    pending?: PendingMessage[];
  } = {},
) => {
  const source: PublicProfileSource = {
    getPublicProfiles:
      getPublicProfiles ?? jest.fn(async (ids: string[]) => new Map(ids.map((id) => [id, profiles[id] ?? null]))),
    peekPublicProfile: () => undefined,
  };
  const user = userEvent.setup();
  await render(
    <PublicProfilesProvider source={source}>
      <MessageList
        channelName="general"
        messages={messages}
        pending={edit.pending ?? []}
        currentUser={me}
        canRetry
        onRetry={jest.fn()}
        onDiscard={jest.fn()}
        historyLoaded
        historyError={false}
        onRetryHistory={jest.fn()}
        hasMore={false}
        loadingMore={false}
        loadMoreError={false}
        onLoadMore={jest.fn()}
        onRetryLoadMore={jest.fn()}
        canEditOwn={edit.canEditOwn ?? true}
        onStartEdit={edit.onStartEdit ?? jest.fn()}
        canManageMessages={edit.canManageMessages ?? false}
        onDelete={edit.onDelete ?? jest.fn(async () => {})}
        canAddReactions={false}
        onReact={jest.fn(async () => {})}
        onReportMessage={edit.onReportMessage}
      />
    </PublicProfilesProvider>,
  );
  return { user, source };
};

describe('MessageList authors', () => {
  beforeEach(() => jest.clearAllMocks());

  it('shows the name and avatar of each author instead of the id', async () => {
    await renderList([message('m1', 'milton')], { milton });

    expect(await screen.findByText('Milton')).toBeOnTheScreen();
    expect(screen.queryByText(/^Usuario /)).not.toBeOnTheScreen();
    expect(screen.getByTestId('author-avatar')).toHaveProp('source', { uri: 'https://cdn/milton.png' });
  });

  it('shows the short id until the profile arrives', async () => {
    // render flushes the pending promises, so the request is held open to see the state in between.
    let resolve: (profiles: Map<string, PublicUser | null>) => void = () => undefined;
    const getPublicProfiles = jest.fn(() => new Promise<Map<string, PublicUser | null>>((done) => (resolve = done)));
    await renderList([message('m1', '7c9e6679-7425-40de-944b-e07fc1f90ae7')], {}, getPublicProfiles);

    expect(screen.getByText('Usuario 7c9e6679')).toBeOnTheScreen();

    await act(async () => resolve(new Map([['7c9e6679-7425-40de-944b-e07fc1f90ae7', null]])));
    expect(screen.getByText('Usuario no disponible')).toBeOnTheScreen();
  });

  it('keeps the short id when the profiles cannot be loaded', async () => {
    const getPublicProfiles = jest.fn().mockRejectedValue(new Error('network'));
    await renderList([message('m1', '7c9e6679-7425-40de-944b-e07fc1f90ae7')], {}, getPublicProfiles);

    await waitFor(() => expect(getPublicProfiles).toHaveBeenCalled());
    expect(screen.getByText('Usuario 7c9e6679')).toBeOnTheScreen();
  });

  it('shows "Usuario no disponible" for suspended authors', async () => {
    await renderList([message('m1', 'ghost')], { ghost: null });

    expect(await screen.findByText('Usuario no disponible')).toBeOnTheScreen();
  });

  it('asks for each author once, in one request, and never for the own user', async () => {
    const { source } = await renderList(
      [message('m1', 'milton'), message('m2', 'me'), message('m3', 'milton'), message('m4', 'ana')],
      { milton },
    );

    expect(await screen.findAllByText('Milton')).toHaveLength(2);
    expect(source.getPublicProfiles).toHaveBeenCalledTimes(1);
    expect(source.getPublicProfiles).toHaveBeenCalledWith(['ana', 'milton']);
  });

  it('uses the session name for the own messages', async () => {
    await renderList([message('m1', 'me')], {});

    expect(screen.getByText('Felipe')).toBeOnTheScreen();
  });

  it('opens the public profile of the author from the name or the avatar', async () => {
    const { user } = await renderList([message('m1', 'milton')], { milton });
    await screen.findByText('Milton');

    await user.press(screen.getByLabelText('Milton'));
    await user.press(screen.getByLabelText('Ver perfil de Milton'));

    expect(mockPush).toHaveBeenCalledTimes(2);
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/user/[userId]', params: { userId: 'milton' } });
  });
});

describe('MessageList failed messages', () => {
  it('shows why a banned-word message failed without offering a retry', async () => {
    await renderList([], {}, undefined, {
      pending: [{
        clientMessageId: 'pending-1',
        channelId: 'c1',
        content: 'palabra prohibida',
        status: 'failed',
        errorCode: 'BANNED_WORD',
      }],
    });

    expect(screen.getByText('Tu mensaje contiene una palabra prohibida en este servidor.')).toBeOnTheScreen();
    expect(screen.queryByText('Reintentar')).toBeNull();
  });
});

describe('MessageList editing', () => {
  beforeEach(() => jest.restoreAllMocks());

  const edited = (messageId: string, authorId: string, editedAt: string | null): ChatMessage => ({
    ...message(messageId, authorId),
    editedAt,
  });

  // The buttons of the last Alert.alert, so a test can press "Editar" as the user would.
  const alertSpy = () => jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const menuTexts = (spy: jest.SpyInstance) =>
    (spy.mock.calls[spy.mock.calls.length - 1][2] as { text: string }[]).map((button) => button.text);
  const pressMenuButton = (spy: jest.SpyInstance, text: string) => {
    const buttons = spy.mock.calls[spy.mock.calls.length - 1][2] as { text: string; onPress?: () => void }[];
    buttons.find((button) => button.text === text)?.onPress?.();
  };

  it('opens a menu with "Editar" on the long press of an own message and starts the edit of that message', async () => {
    const spy = alertSpy();
    const onStartEdit = jest.fn();
    const { user } = await renderList([message('mine', 'me')], {}, undefined, { onStartEdit });

    await user.longPress(await screen.findByText('texto mine'));

    expect(spy).toHaveBeenCalledTimes(1);
    pressMenuButton(spy, 'Editar');
    expect(onStartEdit).toHaveBeenCalledWith('mine');
  });

  it('opens no menu on the long press of someone else\'s message', async () => {
    const spy = alertSpy();
    const onStartEdit = jest.fn();
    const { user } = await renderList([message('theirs', 'milton')], { milton }, undefined, { onStartEdit });

    await user.longPress(await screen.findByText('texto theirs'));

    expect(spy).not.toHaveBeenCalled();
    expect(onStartEdit).not.toHaveBeenCalled();
  });

  it('without SEND_MESSAGES the menu of an own message has "Eliminar" but not "Editar"', async () => {
    const spy = alertSpy();
    const { user } = await renderList([message('mine', 'me')], {}, undefined, { canEditOwn: false });

    await user.longPress(await screen.findByText('texto mine'));

    expect(menuTexts(spy)).toEqual(['Eliminar', 'Cancelar']);
  });

  it('marks an edited message and not the others', async () => {
    await renderList([edited('a', 'me', '2026-11-09T15:30:00Z'), edited('b', 'me', null)], {});

    expect(await screen.findAllByText(/\(editado\)/)).toHaveLength(1);
  });
});

describe('MessageList deleting', () => {
  beforeEach(() => jest.restoreAllMocks());

  const lastButtons = (spy: jest.SpyInstance) =>
    spy.mock.calls[spy.mock.calls.length - 1][2] as { text: string; onPress?: () => void }[];
  const press = (spy: jest.SpyInstance, text: string) => lastButtons(spy).find((b) => b.text === text)?.onPress?.();

  const tree = (canManageMessages: boolean, onDelete: (id: string) => Promise<void>) => (
    <PublicProfilesProvider source={{ getPublicProfiles: jest.fn(async () => new Map()), peekPublicProfile: () => undefined }}>
      <MessageList
        channelName="general"
        messages={[message('mine', 'me'), message('theirs', 'milton')]}
        pending={[]}
        currentUser={me}
        canRetry
        onRetry={jest.fn()}
        onDiscard={jest.fn()}
        historyLoaded
        historyError={false}
        onRetryHistory={jest.fn()}
        hasMore={false}
        loadingMore={false}
        loadMoreError={false}
        onLoadMore={jest.fn()}
        onRetryLoadMore={jest.fn()}
        canEditOwn
        onStartEdit={jest.fn()}
        canManageMessages={canManageMessages}
        onDelete={onDelete}
        canAddReactions={false}
        onReact={jest.fn(async () => {})}
      />
    </PublicProfilesProvider>
  );

  it('the menu of an own message has "Editar" and "Eliminar" (CA1)', async () => {
    const spy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { user } = await renderList([message('mine', 'me')], {});

    await user.longPress(await screen.findByText('texto mine'));

    expect(lastButtons(spy).map((b) => b.text)).toEqual(['Editar', 'Eliminar', 'Cancelar']);
  });

  it('with MANAGE_MESSAGES the menu of someone else\'s message has only "Eliminar" (CA2)', async () => {
    const spy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const { user } = await renderList([message('theirs', 'milton')], { milton }, undefined, { canManageMessages: true });

    await user.longPress(await screen.findByText('texto theirs'));

    expect(lastButtons(spy).map((b) => b.text)).toEqual(['Eliminar', 'Cancelar']);
  });

  it('asks for confirmation and deletes that message only after confirming', async () => {
    const spy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const onDelete = jest.fn(async () => {});
    const { user } = await renderList([message('mine', 'me')], {}, undefined, { onDelete });

    await user.longPress(await screen.findByText('texto mine'));
    press(spy, 'Eliminar');
    expect(onDelete).not.toHaveBeenCalled();
    expect(spy.mock.calls[spy.mock.calls.length - 1][0]).toBe('Eliminar mensaje');

    press(spy, 'Eliminar');

    expect(onDelete).toHaveBeenCalledWith('mine');
  });

  it('cancelling the confirmation deletes nothing', async () => {
    const spy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const onDelete = jest.fn(async () => {});
    const { user } = await renderList([message('mine', 'me')], {}, undefined, { onDelete });

    await user.longPress(await screen.findByText('texto mine'));
    press(spy, 'Eliminar');
    press(spy, 'Cancelar');

    expect(onDelete).not.toHaveBeenCalled();
  });

  it('tells why when the server refuses', async () => {
    const spy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const onDelete = jest.fn(async () => { throw Object.assign(new Error('x'), { response: { status: 403 } }); });
    const { user } = await renderList([message('theirs', 'milton')], { milton }, undefined, { canManageMessages: true, onDelete });

    await user.longPress(await screen.findByText('texto theirs'));
    press(spy, 'Eliminar');
    press(spy, 'Eliminar');

    await waitFor(() => expect(spy).toHaveBeenLastCalledWith('No se pudo eliminar', 'No tenés permiso para eliminar este mensaje.'));
  });

  // Lesson of the unread bug: the permission is read from the current props on every render, so
  // it is tried by changing it with the screen open.
  it('offers "Eliminar" on someone else\'s message when MANAGE_MESSAGES is given with the screen open, and stops when it is taken away', async () => {
    const spy = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
    const user = userEvent.setup();
    const onDelete = jest.fn(async () => {});
    const { rerender } = await render(tree(false, onDelete));

    await user.longPress(await screen.findByText('texto theirs'));
    expect(spy).not.toHaveBeenCalled();

    await rerender(tree(true, onDelete));
    await user.longPress(screen.getByText('texto theirs'));
    expect(lastButtons(spy).map((b) => b.text)).toEqual(['Eliminar', 'Cancelar']);

    spy.mockClear();
    await rerender(tree(false, onDelete));
    await user.longPress(screen.getByText('texto theirs'));
    expect(spy).not.toHaveBeenCalled();
  });
});

describe('MessageList reports', () => {
  beforeEach(() => jest.restoreAllMocks());

  const alertSpy = () => jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  const lastButtons = (spy: jest.SpyInstance) =>
    spy.mock.calls[spy.mock.calls.length - 1][2] as { text: string; onPress?: () => void }[];

  it('offers "Reportar" on someone else\'s message and hands the message over', async () => {
    const spy = alertSpy();
    const onReportMessage = jest.fn();
    const theirs = message('theirs', 'milton');
    const { user } = await renderList([theirs], { milton }, undefined, { onReportMessage });

    await user.longPress(await screen.findByText('texto theirs'));

    expect(lastButtons(spy).map((b) => b.text)).toEqual(['Reportar', 'Cancelar']);
    lastButtons(spy).find((b) => b.text === 'Reportar')?.onPress?.();
    expect(onReportMessage).toHaveBeenCalledWith(theirs);
  });

  it('never offers "Reportar" on an own message, so the menu keeps three buttons at most', async () => {
    const spy = alertSpy();
    const { user } = await renderList([message('mine', 'me')], {}, undefined, {
      canManageMessages: true,
      onReportMessage: jest.fn(),
    });

    await user.longPress(await screen.findByText('texto mine'));

    expect(lastButtons(spy).map((b) => b.text)).toEqual(['Editar', 'Eliminar', 'Cancelar']);
  });

  it('a moderator gets "Eliminar" and "Reportar" on someone else\'s message', async () => {
    const spy = alertSpy();
    const { user } = await renderList([message('theirs', 'milton')], { milton }, undefined, {
      canManageMessages: true,
      onReportMessage: jest.fn(),
    });

    await user.longPress(await screen.findByText('texto theirs'));

    expect(lastButtons(spy).map((b) => b.text)).toEqual(['Eliminar', 'Reportar', 'Cancelar']);
  });
});
