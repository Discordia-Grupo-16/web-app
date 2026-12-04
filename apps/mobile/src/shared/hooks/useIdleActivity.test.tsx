import type { ReactNode } from 'react';
import { act, renderHook } from '@testing-library/react-native';
import { AppState, type AppStateStatus } from 'react-native';
import { RealtimeContext, type RealtimeContextValue } from '@discordia/core';
import { useIdleActivity } from './useIdleActivity';

const MINUTE = 60_000;

let listeners: ((state: AppStateStatus) => void)[] = [];

// React Native's test setup does not let jest replace it, so it is defined over.
const setCurrentState = (state: AppStateStatus) =>
  Object.defineProperty(AppState, 'currentState', { value: state, configurable: true, writable: true });

const changeAppState = async (state: AppStateStatus) => {
  setCurrentState(state);
  await act(() => listeners.forEach((listener) => listener(state)));
};

const advance = (ms: number) => act(() => jest.advanceTimersByTime(ms));

const setup = async (idleMinutes = 5) => {
  const sendActivity = jest.fn();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <RealtimeContext.Provider value={{ sendActivity } as unknown as RealtimeContextValue}>
      {children}
    </RealtimeContext.Provider>
  );
  const hook = await renderHook(() => useIdleActivity(idleMinutes), { wrapper });
  return { sendActivity, ...hook };
};

describe('useIdleActivity', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    listeners = [];
    setCurrentState('active');
    jest.spyOn(AppState, 'addEventListener').mockImplementation((_type, listener) => {
      listeners.push(listener);
      return {
        remove: () => {
          listeners = listeners.filter((l) => l !== listener);
        },
      };
    });
  });

  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it('reports the user idle after the time without touching the screen (CA2)', async () => {
    const { sendActivity } = await setup(5);

    await advance(5 * MINUTE - 1);
    expect(sendActivity).not.toHaveBeenCalled();

    await advance(1);
    expect(sendActivity).toHaveBeenCalledTimes(1);
    expect(sendActivity).toHaveBeenCalledWith(true);
  });

  it('puts the idleness off with every touch', async () => {
    const { sendActivity, result } = await setup(5);

    await advance(4 * MINUTE);
    await act(() => void result.current());
    await advance(4 * MINUTE);
    expect(sendActivity).not.toHaveBeenCalled();

    await advance(MINUTE);
    expect(sendActivity).toHaveBeenCalledWith(true);
  });

  it('reports the user active again with the next touch', async () => {
    const { sendActivity, result } = await setup(5);
    await advance(5 * MINUTE);

    await act(() => void result.current());

    expect(sendActivity).toHaveBeenLastCalledWith(false);
    expect(sendActivity).toHaveBeenCalledTimes(2);
  });

  it('can go idle again after coming back', async () => {
    const { sendActivity, result } = await setup(5);
    await advance(5 * MINUTE);
    await act(() => void result.current());

    await advance(5 * MINUTE);

    expect(sendActivity.mock.calls.map(([idle]) => idle)).toEqual([true, false, true]);
  });

  it('does not report anything for a touch while the user is active', async () => {
    const { sendActivity, result } = await setup(5);

    await act(() => void result.current());
    await act(() => void result.current());

    expect(sendActivity).not.toHaveBeenCalled();
  });

  it('never claims the gesture: the screen underneath keeps its touches', async () => {
    const { result } = await setup();

    expect(result.current()).toBe(false);
  });

  it('stops counting in the background: the socket is closed there', async () => {
    const { sendActivity } = await setup(5);

    await advance(3 * MINUTE);
    await changeAppState('background');
    await advance(30 * MINUTE);

    expect(sendActivity).not.toHaveBeenCalled();
  });

  it('counts coming back as activity and starts the time again', async () => {
    const { sendActivity } = await setup(5);
    await advance(3 * MINUTE);
    await changeAppState('background');
    await advance(30 * MINUTE);

    await changeAppState('active');
    await advance(5 * MINUTE - 1);
    expect(sendActivity).not.toHaveBeenCalled();

    await advance(1);
    expect(sendActivity).toHaveBeenCalledWith(true);
  });

  it('reports the user active when the app comes back after having been idle', async () => {
    const { sendActivity } = await setup(5);
    await advance(5 * MINUTE);
    await changeAppState('background');

    await changeAppState('active');

    expect(sendActivity).toHaveBeenLastCalledWith(false);
  });

  it('leaves the user active when the screen goes away while idle', async () => {
    const { sendActivity, unmount } = await setup(5);
    await advance(5 * MINUTE);

    await unmount();

    expect(sendActivity).toHaveBeenLastCalledWith(false);
  });

  it('stops listening and counting when the screen goes away', async () => {
    const { sendActivity, unmount } = await setup(5);

    await unmount();
    await advance(30 * MINUTE);

    expect(listeners).toHaveLength(0);
    expect(sendActivity).not.toHaveBeenCalled();
  });

  it('does nothing without a realtime provider, like with realtime disabled', async () => {
    const { result } = await renderHook(() => useIdleActivity(5));

    await advance(30 * MINUTE);

    expect(result.current()).toBe(false);
    expect(listeners).toHaveLength(0);
  });
});
