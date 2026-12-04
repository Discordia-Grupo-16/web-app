import { Text, TouchableOpacity, View } from 'react-native';
import { AUDIT_LOG_TEXTS } from '@discordia/core';

/** The "Registro de auditoría" row of the "Moderación" section. Only drawn with VIEW_AUDIT_LOG. */
export function AuditLogRow({ onOpen }: { onOpen: () => void }) {
  return (
    <View className="mt-1">
      <TouchableOpacity
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={AUDIT_LOG_TEXTS.navItem}
        className="flex-row items-center bg-[#2c2f33] rounded-xl px-4"
        style={{ minHeight: 48 }}
      >
        <Text className="text-white text-base flex-1">≡ {AUDIT_LOG_TEXTS.navItem}</Text>
        <Text className="text-[#8e9297] text-base">›</Text>
      </TouchableOpacity>
    </View>
  );
}
