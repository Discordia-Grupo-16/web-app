import { Image, Text, View } from 'react-native';
import { UNAVAILABLE_USER_NAME, type AuditEntryView, type AuditPerson } from '@discordia/core';
import type { AuditAction } from '@discordia/api';

// A text glyph per action: the app has no icon set, and a glyph needs no native dependency.
const GLYPHS: Record<AuditAction, { glyph: string; color: string; background: string }> = {
  kick: { glyph: '⇥', color: '#ed4245', background: 'rgba(237, 66, 69, 0.15)' },
  ban: { glyph: '⦸', color: '#ed4245', background: 'rgba(237, 66, 69, 0.15)' },
  unban: { glyph: '↺', color: '#3ba55c', background: 'rgba(59, 165, 92, 0.15)' },
  mute: { glyph: '🔇', color: '#faa61a', background: 'rgba(250, 166, 26, 0.15)' },
  unmute: { glyph: '🔊', color: '#3ba55c', background: 'rgba(59, 165, 92, 0.15)' },
  role_delete: { glyph: '✕', color: '#b9bbbe', background: '#40444b' },
};

// A small photo next to each name: the photo, the initial, or a generic one for someone not available.
function SmallAvatar({ person }: { person: AuditPerson }) {
  const photo = person.status === 'ready' ? person.avatarUrl : null;
  const initial = person.status === 'ready' ? (person.name.trim()[0] ?? '?').toUpperCase() : '';
  return (
    <View
      testID="audit-avatar"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      className="w-4 h-4 rounded-full items-center justify-center overflow-hidden mr-1"
      style={{ backgroundColor: photo ? 'transparent' : person.status === 'ready' ? '#7289da' : '#4f545c' }}
    >
      {photo ? (
        <Image source={{ uri: photo }} style={{ width: 16, height: 16 }} />
      ) : (
        <Text className="text-white font-bold" style={{ fontSize: 10 }}>
          {initial}
        </Text>
      )}
    </View>
  );
}

function PersonName({ person }: { person: AuditPerson }) {
  if (person.status === 'loading') {
    return <View accessibilityLabel="Cargando" className="w-16 h-3 rounded bg-[#40444b]" />;
  }
  return (
    <View className="flex-row items-center">
      <SmallAvatar person={person} />
      <Text className="text-white font-semibold text-sm">
        {person.status === 'ready' ? person.name : UNAVAILABLE_USER_NAME}
      </Text>
    </View>
  );
}

/**
 * One entry of the audit log: the action's glyph, the phrase with a small photo next to each name,
 * the detail under it and when it happened. A deleted role is only its name, with no photo or color.
 */
export function AuditLogEntryRow({ entry }: { entry: AuditEntryView }) {
  const { glyph, color, background } = GLYPHS[entry.icon];
  return (
    <View className="flex-row items-start px-4 py-3 border-t border-[#2f3136]" style={{ gap: 12 }}>
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        className="w-8 h-8 rounded-full items-center justify-center"
        style={{ backgroundColor: background }}
      >
        <Text style={{ color, fontSize: 15 }}>{glyph}</Text>
      </View>
      <View className="flex-1">
        <View testID="audit-phrase" className="flex-row flex-wrap items-center" style={{ columnGap: 4, rowGap: 2 }}>
          {entry.phrase.map((part, index) => {
            if (part.kind === 'person') return <PersonName key={index} person={part.person} />;
            if (part.kind === 'role') {
              return (
                <Text key={index} className="text-white font-semibold text-sm">
                  {part.name}
                </Text>
              );
            }
            return (
              <Text key={index} className="text-[#dcddde] text-sm">
                {part.text}
              </Text>
            );
          })}
        </View>
        {entry.detail ? <Text className="text-[#8e9297] text-xs mt-0.5">{entry.detail}</Text> : null}
        <Text className="text-[#72767d] text-xs mt-0.5">{entry.when}</Text>
      </View>
    </View>
  );
}
