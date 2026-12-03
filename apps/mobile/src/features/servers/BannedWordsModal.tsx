import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { getErrorDetail, type BannedWord } from '@discordia/api';
import { bannedWordsService } from '@/shared/api';

interface Props {
  serverId: string;
  onClose: () => void;
}

const PAGE_SIZE = 20;

export function BannedWordsModal({ serverId, onClose }: Props) {
  const [words, setWords] = useState<BannedWord[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [newWord, setNewWord] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadWords = useCallback(async (pageOffset: number) => {
    setLoading(true);
    setError(null);
    try {
      const page = await bannedWordsService.list(serverId, PAGE_SIZE, pageOffset);
      setWords(page.data);
      setTotal(page.meta.total);
      setOffset(page.meta.offset);
    } catch (err) {
      setError(getErrorDetail(err) || 'No se pudieron cargar las palabras baneadas');
    } finally {
      setLoading(false);
    }
  }, [serverId]);

  useEffect(() => {
    let cancelled = false;
    bannedWordsService
      .list(serverId, PAGE_SIZE, 0)
      .then(page => {
        if (cancelled) return;
        setWords(page.data);
        setTotal(page.meta.total);
        setOffset(page.meta.offset);
      })
      .catch(err => {
        if (!cancelled) {
          setError(getErrorDetail(err) || 'No se pudieron cargar las palabras baneadas');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [serverId]);

  const banWord = async (word: string) => {
    setSaving(true);
    setError(null);
    try {
      await bannedWordsService.ban(serverId, word);
      setNewWord('');
      await loadWords(0);
    } catch (err) {
      setError(getErrorDetail(err) || 'No se pudo banear la palabra');
    } finally {
      setSaving(false);
    }
  };

  const confirmBan = () => {
    const word = newWord.trim();
    if (!word) return;
    Alert.alert(
      'Banear palabra',
      `¿Confirmás banear "${word}" en este servidor?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Banear', onPress: () => void banWord(word) },
      ],
    );
  };

  const unbanWord = async (word: BannedWord) => {
    setSaving(true);
    setError(null);
    try {
      await bannedWordsService.unban(serverId, word.id);
      const nextOffset = Math.max(0, offset - (words.length === 1 ? PAGE_SIZE : 0));
      await loadWords(nextOffset);
    } catch (err) {
      setError(getErrorDetail(err) || 'No se pudo desbanear la palabra');
    } finally {
      setSaving(false);
    }
  };

  const confirmUnban = (word: BannedWord) => {
    Alert.alert(
      'Desbanear palabra',
      `¿Confirmás desbanear "${word.word}"?`,
      [
        { text: 'Cancelar', style: 'cancel' },
        { text: 'Desbanear', style: 'destructive', onPress: () => void unbanWord(word) },
      ],
    );
  };

  const disabled = loading || saving;

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      testID="banned-words-modal"
      onRequestClose={() => {
        if (!saving) onClose();
      }}
    >
      <View className="flex-1 justify-end bg-black/60">
        <View className="max-h-[85%] rounded-t-2xl bg-[#36393f] p-6">
          <View className="mb-1 flex-row items-center justify-between">
            <Text className="text-white font-black text-xl">Palabras baneadas</Text>
            <TouchableOpacity
              onPress={onClose}
              disabled={saving}
              accessibilityRole="button"
              accessibilityLabel="Cerrar"
              hitSlop={12}
            >
              <Text className="text-[#99aab5] text-2xl">×</Text>
            </TouchableOpacity>
          </View>
          <Text className="mb-5 text-sm text-[#99aab5]">
            Administrá las palabras que no se permiten en este servidor.
          </Text>

          <View className="mb-4 flex-row gap-2">
            <TextInput
              value={newWord}
              onChangeText={setNewWord}
              editable={!saving}
              maxLength={20}
              placeholder="Nueva palabra"
              placeholderTextColor="#72767d"
              accessibilityLabel="Nueva palabra baneada"
              returnKeyType="done"
              onSubmitEditing={confirmBan}
              className="min-w-0 flex-1 rounded-lg bg-[#23272a] px-4 py-3 text-white"
            />
            <TouchableOpacity
              onPress={confirmBan}
              disabled={!newWord.trim() || saving}
              className="items-center justify-center rounded-lg bg-[#7289da] px-4 py-3"
              style={{ opacity: !newWord.trim() || saving ? 0.6 : 1 }}
              accessibilityRole="button"
              accessibilityState={{ disabled: !newWord.trim() || saving }}
            >
              <Text className="font-bold text-white">Banear</Text>
            </TouchableOpacity>
          </View>

          {error ? <Text className="mb-3 text-sm text-[#ed4245]">{error}</Text> : null}

          <View className="max-h-72 rounded-lg bg-[#2f3136]">
            {loading ? (
              <View className="items-center p-5">
                <ActivityIndicator color="#7289da" />
              </View>
            ) : words.length === 0 ? (
              <Text className="p-4 text-sm text-[#99aab5]">
                No hay palabras baneadas en este servidor.
              </Text>
            ) : (
              <ScrollView keyboardShouldPersistTaps="handled">
                {words.map(word => (
                  <View
                    key={word.id}
                    className="flex-row items-center justify-between gap-3 border-b border-[#202225] px-4 py-3"
                  >
                    <Text className="flex-1 text-sm text-white">{word.word}</Text>
                    <TouchableOpacity
                      onPress={() => confirmUnban(word)}
                      disabled={saving}
                      className="rounded px-3 py-1"
                      style={{ opacity: saving ? 0.6 : 1 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Desbanear ${word.word}`}
                      accessibilityState={{ disabled: saving }}
                    >
                      <Text className="font-semibold text-[#ed4245]">Desbanear</Text>
                    </TouchableOpacity>
                  </View>
                ))}
              </ScrollView>
            )}
          </View>

          <View className="mt-4 flex-row items-center justify-between">
            <Text className="text-xs text-[#99aab5]">
              {total} palabra{total === 1 ? '' : 's'}
            </Text>
            <View className="flex-row gap-2">
              <TouchableOpacity
                onPress={() => void loadWords(Math.max(0, offset - PAGE_SIZE))}
                disabled={disabled || offset === 0}
                className="rounded-lg bg-[#4f545c] px-3 py-2"
                style={{ opacity: disabled || offset === 0 ? 0.5 : 1 }}
                accessibilityRole="button"
              >
                <Text className="text-sm font-semibold text-white">Anterior</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => void loadWords(offset + PAGE_SIZE)}
                disabled={disabled || offset + words.length >= total}
                className="rounded-lg bg-[#4f545c] px-3 py-2"
                style={{ opacity: disabled || offset + words.length >= total ? 0.5 : 1 }}
                accessibilityRole="button"
              >
                <Text className="text-sm font-semibold text-white">Siguiente</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </View>
    </Modal>
  );
}
