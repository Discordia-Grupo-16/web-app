import { Image, Linking, Text, TouchableOpacity, View } from 'react-native';
import type { MessageAttachment } from '@discordia/api';

/**
 * The attachments of a reported message (SCRUM-48): a message can be only an image or a file, and
 * without them there is nothing to judge. An image shows small and a file as its name; both open
 * the file from Cloudinary.
 */
export function ReportAttachments({ attachments }: { attachments?: MessageAttachment[] }) {
  if (!attachments || attachments.length === 0) return null;
  return (
    <View className="flex-row flex-wrap gap-2 mt-1">
      {attachments.map((attachment) => (
        <TouchableOpacity
          key={attachment.url}
          onPress={() => void Linking.openURL(attachment.url)}
          accessibilityRole="link"
          accessibilityLabel={attachment.filename}
        >
          {attachment.contentType.startsWith('image/') ? (
            <Image source={{ uri: attachment.url }} className="rounded" style={{ width: 160, height: 120 }} resizeMode="cover" />
          ) : (
            <View className="px-3 py-2 rounded" style={{ backgroundColor: '#2f3136' }}>
              <Text className="text-xs text-[#7289da] underline">📄 {attachment.filename}</Text>
            </View>
          )}
        </TouchableOpacity>
      ))}
    </View>
  );
}
