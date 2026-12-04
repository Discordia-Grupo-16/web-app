import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  Modal,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
} from 'react-native';
import { ROLE_REORDER_TEXTS, roleColor, roleReorderErrorText, type RoleReorderState } from '@discordia/core';
import { LockIcon, ShieldIcon } from '@discordia/ui';
import type { Role } from '@discordia/api';

interface ReorderRolesModalProps {
  state: Extract<RoleReorderState, { stage: 'opening' | 'editing' }>;
  onMove: (fromIndex: number, toIndex: number) => boolean;
  onSave: () => void;
  onRetry: () => void;
  onCancel: () => void;
}

/** How long the handle has to be held before the row follows the finger. */
const HOLD_MS = 250;
/** The space between two rows. */
const GAP = 8;

interface Drag {
  index: number;
  target: number;
}

interface RoleRowProps {
  role: Role;
  index: number;
  count: number;
  locked: boolean;
  disabled: boolean;
  /** How far the row is pushed while another one is dragged over it, in rows. */
  shift: number;
  rowSpan: number;
  onLayout: (event: LayoutChangeEvent) => void;
  onDragStart: (index: number) => void;
  onDragMove: (index: number, dy: number) => void;
  /** Whether the hook accepted the move. */
  onDrop: (index: number, dy: number) => boolean;
  onMove: (fromIndex: number, toIndex: number) => boolean;
}

/**
 * One role of the window: with the "≡" handle when it can be moved, with a lock when it cannot.
 *
 * The handle uses React Native's gesture responder, the same one PanResponder is built on, so the
 * app gets no new native dependency.
 */
function RoleRow({
  role,
  index,
  count,
  locked,
  disabled,
  shift,
  rowSpan,
  onLayout,
  onDragStart,
  onDragMove,
  onDrop,
  onMove,
}: RoleRowProps) {
  const [offset] = useState(() => new Animated.Value(0));
  const [dragging, setDragging] = useState(false);
  const held = useRef(false);
  const startY = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
  }, []);

  const springBack = () => Animated.spring(offset, { toValue: 0, useNativeDriver: true }).start();

  const grant = (event: GestureResponderEvent) => {
    held.current = false;
    startY.current = event.nativeEvent.pageY;
    timer.current = setTimeout(() => {
      held.current = true;
      setDragging(true);
      onDragStart(index);
    }, HOLD_MS);
  };

  const move = (event: GestureResponderEvent) => {
    if (!held.current) return;
    const dy = event.nativeEvent.pageY - startY.current;
    offset.setValue(dy);
    onDragMove(index, dy);
  };

  const release = (event: GestureResponderEvent) => {
    if (timer.current) clearTimeout(timer.current);
    // A short tap moves nothing.
    if (!held.current) return;
    held.current = false;
    setDragging(false);
    // Accepted: the row is drawn in its new place. Refused: it springs back from where it was dropped.
    if (onDrop(index, event.nativeEvent.pageY - startY.current)) offset.setValue(0);
    else springBack();
  };

  const terminate = () => {
    if (timer.current) clearTimeout(timer.current);
    if (held.current) onDrop(index, 0);
    held.current = false;
    setDragging(false);
    springBack();
  };

  const handleAction = (event: AccessibilityActionEvent) => {
    if (event.nativeEvent.actionName === 'moveUp') onMove(index, index - 1);
    if (event.nativeEvent.actionName === 'moveDown') onMove(index, index + 1);
  };

  return (
    <Animated.View
      onLayout={onLayout}
      testID={`role-row-${role.id}`}
      accessible
      accessibilityLabel={locked ? `${role.name}. ${ROLE_REORDER_TEXTS.locked}` : role.name}
      accessibilityActions={
        locked || disabled
          ? undefined
          : [
              ...(index > 0 ? [{ name: 'moveUp', label: ROLE_REORDER_TEXTS.moveUp }] : []),
              ...(index < count - 1 ? [{ name: 'moveDown', label: ROLE_REORDER_TEXTS.moveDown }] : []),
            ]
      }
      onAccessibilityAction={locked || disabled ? undefined : handleAction}
      // Animated.View takes styles, not classes: the same look as the rest of the cards.
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        borderRadius: 8,
        paddingHorizontal: 12,
        paddingVertical: 8,
        backgroundColor: locked ? 'transparent' : '#2c2f33',
        borderWidth: locked ? 1 : 0,
        borderStyle: 'dashed',
        borderColor: '#4f545c',
        minHeight: 48,
        transform: [{ translateY: dragging ? offset : shift * rowSpan }],
        zIndex: dragging ? 1 : 0,
        opacity: dragging ? 0.9 : 1,
      }}
    >
      {locked ? (
        <View testID={`lock-${role.id}`} className="px-2 py-1">
          <LockIcon size={16} />
        </View>
      ) : (
        <View
          testID={`handle-${role.id}`}
          className="px-2 py-1"
          onStartShouldSetResponder={() => !disabled}
          // While the finger holds a row, the list below does not take the gesture to scroll.
          onResponderTerminationRequest={() => !held.current}
          onResponderGrant={grant}
          onResponderMove={move}
          onResponderRelease={release}
          onResponderTerminate={terminate}
        >
          <Text className="text-[#8e9297] text-xl">≡</Text>
        </View>
      )}
      <ShieldIcon size={16} color={roleColor(role)} />
      <Text className={`text-sm flex-1 ${locked ? 'text-[#8e9297]' : 'text-[#dcddde]'}`} numberOfLines={1}>
        {role.name}
      </Text>
    </Animated.View>
  );
}

/**
 * "Reordenar roles" on mobile (SCRUM-65): a full screen with "Cancelar" and "Guardar" on top. A role
 * is dragged by holding its "≡" handle, and each movable row also has the "Subir" and "Bajar"
 * accessibility actions. It only paints the state of useRoleReorder, which decides what can move.
 */
export function ReorderRolesModal({ state, onMove, onSave, onRetry, onCancel }: ReorderRolesModalProps) {
  const editing = state.stage === 'editing' ? state : null;
  const saving = editing?.saving ?? false;
  const error = state.error;
  const retryable = error?.kind === 'network' || error?.kind === 'service';
  const gone = error?.kind === 'server-gone';
  const canSave = !!editing?.dirty && !saving && !retryable && !gone;

  const [rowSpan, setRowSpan] = useState(48 + GAP);
  const [drag, setDrag] = useState<Drag | null>(null);
  const count = editing?.draft.length ?? 0;

  const targetOf = (index: number, dy: number) =>
    Math.max(0, Math.min(count - 1, index + Math.round(dy / rowSpan)));

  const shiftOf = (index: number) => {
    if (!drag || index === drag.index) return 0;
    if (drag.index < drag.target && index > drag.index && index <= drag.target) return -1;
    if (drag.index > drag.target && index < drag.index && index >= drag.target) return 1;
    return 0;
  };

  return (
    <Modal visible animationType="slide" onRequestClose={saving ? () => {} : onCancel}>
      <View className="flex-1 bg-[#23272a]">
        <View className="flex-row items-center justify-between px-4 pt-12 pb-3 border-b border-black/30">
          <TouchableOpacity onPress={onCancel} disabled={saving} accessibilityRole="button">
            <Text className={`text-base font-semibold ${saving ? 'text-[#72767d]' : 'text-[#b9bbbe]'}`}>
              {ROLE_REORDER_TEXTS.cancel}
            </Text>
          </TouchableOpacity>
          <Text className="text-white font-black text-base">{ROLE_REORDER_TEXTS.title}</Text>
          <TouchableOpacity
            onPress={onSave}
            disabled={!canSave}
            accessibilityRole="button"
            accessibilityState={{ disabled: !canSave }}
          >
            <Text className={`text-base font-semibold ${canSave ? 'text-[#aab3ff]' : 'text-[#72767d]'}`}>
              {saving ? ROLE_REORDER_TEXTS.saving : ROLE_REORDER_TEXTS.save}
            </Text>
          </TouchableOpacity>
        </View>

        <ScrollView scrollEnabled={!drag} contentContainerStyle={{ padding: 16, gap: 12 }}>
          <Text className="text-[#99aab5] text-sm">{ROLE_REORDER_TEXTS.subtitleMobile}</Text>

          {editing ? (
            <View style={{ gap: GAP }}>
              {editing.draft.map((role, index) => (
                <RoleRow
                  key={role.id}
                  role={role}
                  index={index}
                  count={count}
                  locked={index < editing.lockedCount}
                  disabled={saving}
                  shift={shiftOf(index)}
                  rowSpan={rowSpan}
                  onLayout={event => {
                    if (index === 0) setRowSpan(event.nativeEvent.layout.height + GAP);
                  }}
                  onDragStart={from => setDrag({ index: from, target: from })}
                  onDragMove={(from, dy) => setDrag({ index: from, target: targetOf(from, dy) })}
                  onDrop={(from, dy) => {
                    setDrag(null);
                    const to = targetOf(from, dy);
                    return to !== from && onMove(from, to);
                  }}
                  onMove={onMove}
                />
              ))}
            </View>
          ) : (
            !error && <Text className="text-[#99aab5] text-sm text-center py-6">{ROLE_REORDER_TEXTS.loading}</Text>
          )}

          {editing?.dropRejected ? (
            <Text accessibilityRole="alert" className="text-[#faa61a] text-sm">
              {ROLE_REORDER_TEXTS.dropRejected}
            </Text>
          ) : null}

          {error ? (
            <View className="rounded-lg p-3 gap-2 bg-[#ed4245]/10 border border-[#ed4245]/40">
              <Text accessibilityRole="alert" className="text-[#ed4245] text-sm">
                {roleReorderErrorText(error)}
              </Text>
              {retryable ? (
                <TouchableOpacity onPress={onRetry} className="self-start rounded px-3 py-2 bg-[#5865f2]">
                  <Text className="text-white font-semibold text-sm">{ROLE_REORDER_TEXTS.retry}</Text>
                </TouchableOpacity>
              ) : null}
              {gone ? (
                <TouchableOpacity onPress={onCancel} className="self-start rounded px-3 py-2 bg-[#4f545c]">
                  <Text className="text-white font-semibold text-sm">{ROLE_REORDER_TEXTS.close}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}
        </ScrollView>
      </View>
    </Modal>
  );
}
