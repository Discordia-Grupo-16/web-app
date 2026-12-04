import { act, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { RealtimeContext, type RealtimeContextValue } from '@discordia/core';
import { ActivityBoundary } from './ActivityBoundary';

const MINUTE = 60_000;

describe('ActivityBoundary', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  const renderBoundary = async (sendActivity: jest.Mock) => {
    await render(
      <RealtimeContext.Provider value={{ sendActivity } as unknown as RealtimeContextValue}>
        <ActivityBoundary>
          <Text>pantalla</Text>
        </ActivityBoundary>
      </RealtimeContext.Provider>,
    );
    return screen.getByTestId('activity-boundary');
  };

  it('draws what it wraps', async () => {
    await renderBoundary(jest.fn());

    expect(screen.getByText('pantalla')).toBeOnTheScreen();
  });

  it('sees every touch without taking it from the screen underneath', async () => {
    const root = await renderBoundary(jest.fn());

    expect(root.props.onStartShouldSetResponderCapture()).toBe(false);
  });

  it('counts a touch as activity, so the idleness comes later', async () => {
    const sendActivity = jest.fn();
    const root = await renderBoundary(sendActivity);

    await act(() => jest.advanceTimersByTime(4 * MINUTE));
    root.props.onStartShouldSetResponderCapture();
    await act(() => jest.advanceTimersByTime(4 * MINUTE));
    expect(sendActivity).not.toHaveBeenCalled();

    await act(() => jest.advanceTimersByTime(MINUTE));
    expect(sendActivity).toHaveBeenCalledWith(true);
  });

  it('works without a realtime provider', async () => {
    await render(
      <ActivityBoundary>
        <Text>pantalla</Text>
      </ActivityBoundary>,
    );

    expect(screen.getByText('pantalla')).toBeOnTheScreen();
  });
});
