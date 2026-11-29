import { useState } from 'react';
import { Alert, Modal, Switch, Text, TouchableOpacity, View } from 'react-native';
import type { NotificationLevel } from '@discordia/api';
import {
  DEFAULT_NOTIFICATION_LEVEL,
  NOTIFICATION_LEVEL_LABELS,
  notificationSettingErrorText,
  type ScopeNotificationSetting,
} from '@discordia/core';

const LEVELS: NotificationLevel[] = ['all', 'mentions', 'none'];
const INHERIT = 'inherit';

interface NotificationSettingsSheetProps {
  title: string;
  setting: ScopeNotificationSetting;
  /** Only for a channel: the option that sends `level: null`, with what it means right now. */
  inheritLabel?: string;
  /** A line under the switch, for a channel whose server is muted. */
  note?: string;
  onClose: () => void;
}

const statusOf = (err: unknown) => (err as { response?: { status?: number } } | null)?.response?.status;

/**
 * The level and the silence of a server or a channel (SCRUM-77, SCRUM-78), as a bottom sheet like the
 * other actions of the server. Every change is sent at once and the sheet shows what the server
 * answered. Muting does not touch the level, so unmuting brings back the one chosen (CA3 of SCRUM-77).
 */
export function NotificationSettingsSheet({ title, setting, inheritLabel, note, onClose }: NotificationSettingsSheetProps) {
  const [error, setError] = useState<string | null>(null);
  const { level, muted, pending, custom } = setting;

  const run = async (request: () => Promise<void>) => {
    setError(null);
    try {
      await request();
    } catch (err) {
      const text = notificationSettingErrorText(err);
      // The channel was deleted or the user lost access to it: there is nothing left to set.
      if (statusOf(err) === 403 || statusOf(err) === 404) {
        Alert.alert('Notificaciones', text);
        onClose();
        return;
      }
      setError(text);
    }
  };

  // A server with nothing chosen is on the default; a channel with nothing chosen inherits.
  const selected = level ?? (inheritLabel ? INHERIT : DEFAULT_NOTIFICATION_LEVEL);
  const options = [
    ...(inheritLabel ? [{ value: INHERIT, label: inheritLabel }] : []),
    ...LEVELS.map(value => ({ value, label: NOTIFICATION_LEVEL_LABELS[value] })),
  ];

  return (
    <Modal visible transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 justify-end bg-black/60">
        <View className="bg-[#36393f] rounded-t-2xl p-6">
          <Text className="text-white font-black text-xl mb-4">{title}</Text>

          <Text className="text-[#8e9297] text-xs font-bold uppercase mb-2">Notificar</Text>
          {options.map(option => {
            const checked = selected === option.value;
            return (
              <TouchableOpacity
                key={option.value}
                accessibilityRole="radio"
                accessibilityLabel={option.label}
                accessibilityState={{ checked, disabled: pending }}
                disabled={pending}
                onPress={() => {
                  if (checked) return;
                  const next = option.value === INHERIT ? null : (option.value as NotificationLevel);
                  void run(() => setting.set({ level: next, muted }));
                }}
                className="flex-row items-center py-2"
              >
                <View
                  className={`w-5 h-5 rounded-full border-2 mr-3 items-center justify-center ${checked ? 'border-[#7289da]' : 'border-[#72767d]'}`}
                >
                  {checked && <View className="w-2.5 h-2.5 rounded-full bg-[#7289da]" />}
                </View>
                <Text className="text-[#dcddde] text-base">{option.label}</Text>
              </TouchableOpacity>
            );
          })}

          <View className="flex-row items-center justify-between mt-4">
            <Text className="text-[#dcddde] text-base">Silenciar</Text>
            <Switch
              accessibilityLabel="Silenciar"
              value={muted}
              disabled={pending}
              onValueChange={() => void run(() => setting.set({ level, muted: !muted }))}
            />
          </View>
          {note ? <Text className="text-[#faa61a] text-xs mt-2">{note}</Text> : null}

          {error ? (
            <Text accessibilityRole="alert" className="text-[#ed4245] text-sm mt-3">
              {error}
            </Text>
          ) : null}

          <View className="flex-row justify-end items-center gap-4 mt-6">
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityState={{ disabled: pending || !custom }}
              onPress={() => void run(setting.reset)}
              disabled={pending || !custom}
              className={`py-2 px-3 ${pending || !custom ? 'opacity-40' : ''}`}
            >
              <Text className="text-[#dcddde] font-bold">Restablecer</Text>
            </TouchableOpacity>
            <TouchableOpacity accessibilityRole="button" onPress={onClose} className="bg-[#7289da] py-2 px-4 rounded-lg">
              <Text className="text-white font-bold">Cerrar</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}
