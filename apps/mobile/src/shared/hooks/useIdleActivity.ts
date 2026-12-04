import { useCallback, useContext, useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import { PRESENCE_IDLE_MINUTES, RealtimeContext } from '@discordia/core';

/**
 * Tells `chat` when the user stops touching the screen and when they come back (SCRUM-27, CA2).
 *
 * Mount it once, inside the realtime provider, and hand the returned function to the root view as
 * `onStartShouldSetResponderCapture`: it sees every touch and answers `false`, so it never takes the
 * gesture from the screen underneath.
 *
 * Mobile has no document to listen to. The app going to the background is not reported here: the
 * provider closes the socket then, and a closed socket already shows as disconnected. Coming back
 * counts as activity.
 */
export const useIdleActivity = (idleMinutes: number = PRESENCE_IDLE_MINUTES): (() => boolean) => {
  const sendActivity = useContext(RealtimeContext)?.sendActivity;
  const touchRef = useRef<() => void>(() => undefined);

  useEffect(() => {
    if (!sendActivity) {
      touchRef.current = () => undefined;
      return;
    }

    const limit = idleMinutes * 60_000;
    let lastActivity = Date.now();
    let idle = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    // One timer that looks at the last activity when it fires, instead of one restarted on every touch.
    const check = () => {
      const remaining = limit - (Date.now() - lastActivity);
      if (remaining > 0) {
        timer = setTimeout(check, remaining);
        return;
      }
      idle = true;
      sendActivity(true);
    };

    const arm = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(check, ms);
    };

    const markActive = () => {
      lastActivity = Date.now();
      if (!idle) return;
      idle = false;
      sendActivity(false);
      arm(limit);
    };
    touchRef.current = markActive;

    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        lastActivity = Date.now();
        if (idle) {
          idle = false;
          sendActivity(false);
        }
        arm(limit);
      } else if (next === 'background') {
        clearTimeout(timer);
      }
    });

    // 'unknown' is the state right at launch on some platforms: only the background is a pause.
    if (AppState.currentState !== 'background') arm(limit);

    return () => {
      clearTimeout(timer);
      subscription.remove();
      touchRef.current = () => undefined;
      if (idle) sendActivity(false);
    };
  }, [idleMinutes, sendActivity]);

  return useCallback(() => {
    touchRef.current();
    return false;
  }, []);
};
