import { useCallback, useEffect, useState } from 'react';
import { SecurityModal } from '../components/SecurityModal';
import { PresenceSelector } from '../components/PresenceSelector';
import { View, Text, Image, TouchableOpacity, ScrollView, ActivityIndicator } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import type { ManualPresence, User } from '@discordia/api';
import { PRESENCE_LABELS, useAuth, useManualPresence } from '@discordia/core';
import { LinearGradient } from 'expo-linear-gradient';
import { presenceService } from '@/shared/api';
import { readManualPresence, saveManualPresence } from '@/shared/session/manualPresence';
import { PresenceDot } from '@/shared/ui/PresenceDot';

// The manual status is what the phone remembered (`chat` has no endpoint to read it back), and it
// is read from storage before the selector is drawn, so it starts on the right option.
export function ProfileScreen({ onOpenPlatformStatus }: { onOpenPlatformStatus: () => void }) {
    const { user } = useAuth();
    const userId = user?.id;
    const [initial, setInitial] = useState<ManualPresence | undefined>(undefined);

    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        void readManualPresence(userId).then((saved) => {
            if (!cancelled) setInitial(saved);
        });
        return () => {
            cancelled = true;
        };
    }, [userId]);

    if (!user) return null;
    if (initial === undefined) {
        return (
            <View className="flex-1 items-center justify-center bg-[#23272a]">
                <ActivityIndicator color="#7289da" />
            </View>
        );
    }
    return <ProfileContent user={user} initial={initial} onOpenPlatformStatus={onOpenPlatformStatus} />;
}

function ProfileContent({ user, initial, onOpenPlatformStatus }: { user: User; initial: ManualPresence; onOpenPlatformStatus: () => void }) {
    const { signOut } = useAuth();
    const router = useRouter();
    const [securityOpen, setSecurityOpen] = useState(false);

    const rememberPresence = useCallback(
        (manual: ManualPresence) => {
            void saveManualPresence(user.id, manual);
        },
        [user.id],
    );
    // There is no server open on this screen, so there is no status published by `chat` to correct
    // it with: the own status shown here is what the user chose.
    const presence = useManualPresence({
        initial,
        observed: null,
        save: presenceService.setManual,
        remember: rememberPresence,
    });
    const statusLabel = presence.manual === 'invisible' ? 'Invisible' : PRESENCE_LABELS[presence.status];

    return (
        <ScrollView className="flex-1 bg-[#23272a]">
            <SecurityModal visible={securityOpen} onClose={() => setSecurityOpen(false)} />
            <Stack.Screen
                options={{
                    title: 'Perfil',
                    headerStyle: { backgroundColor: '#18191c' },
                }}
            />

            <View className="m-4 rounded-2xl overflow-hidden bg-[#18191c]" style={{ borderWidth: 1, borderColor: 'rgba(255,255,255,0.08)' }}>
                <LinearGradient
                    colors={['#7289da', '#5b6eae', '#4e5d94']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    className="h-28 w-full"
                />


                <View className="self-center mt-10 z-20">
                    <View className="w-[110px] h-[110px] rounded-full border-[6px] border-[#18191c] bg-[#7289da] items-center justify-center overflow-hidden">
                        {user.avatarUrl ? (
                            <Image
                                source={{ uri: user.avatarUrl }}
                                className="w-full h-full object-cover"
                            />
                        ) : (
                            <Text className="text-white text-3xl font-bold">
                                {user.name ? user.name[0].toUpperCase() : '?'}
                            </Text>
                        )}
                    </View>
                    <PresenceDot status={presence.status} ring="#18191c" size="lg" />
                </View>

                <View className="px-4 pt-14 pb-4">

                    <Text className="text-white text-xl font-bold">
                        {user.name}
                    </Text>
                    <Text className="text-[#b9bbbe] text-xs mb-4">{statusLabel}</Text>

                    <View className="h-[1px] bg-white/10 mb-3" />
                    <View className="mb-4">
                        <PresenceSelector presence={presence} />
                    </View>

                    {user.bio && (
                        <View className="mb-4">
                            <View className="h-[1px] bg-white/10 mb-3" />
                            <Text className="text-[#72767d] text-xs font-bold uppercase tracking-wider mb-1">
                                Sobre mí
                            </Text>
                            <Text className="text-[#dcddde] text-sm leading-5">
                                {user.bio}
                            </Text>
                        </View>
                    )}

                    {user.createdAt && (
                        <View className="mb-4">
                            <View className="h-[1px] bg-white/10 mb-3" />
                            <Text className="text-[#72767d] text-xs font-bold uppercase tracking-wider mb-1">
                                Miembro desde
                            </Text>
                            <Text className="text-[#dcddde] text-sm">
                                {new Date(user.createdAt).toLocaleDateString('es-AR', {
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric'
                                })}
                            </Text>
                        </View>
                    )}

                    <View className="mt-2">
                        <TouchableOpacity
                            onPress={() => router.push('/edit-profile')}
                            className="w-full py-2.5 rounded-lg border border-[#7289da]/40 bg-[#7289da]/15 items-center"
                        >
                            <Text className="text-[#7289da] font-bold text-sm">
                                Editar perfil
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={() => setSecurityOpen(true)}
                            className="w-full py-2.5 rounded-lg border border-[#7289da]/40 bg-[#7289da]/15 items-center mt-3"
                        >
                            <Text className="text-[#7289da] font-bold text-sm">
                                Seguridad
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={onOpenPlatformStatus}
                            className="w-full py-2.5 rounded-lg border border-[#7289da]/40 bg-[#7289da]/15 items-center mt-3"
                        >
                            <Text className="text-[#7289da] font-bold text-sm">
                                Estado de la plataforma
                            </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                            onPress={() => {
                                if (signOut) signOut();
                            }}
                            className="w-full py-2.5 rounded-lg bg-[#ed4245] items-center mt-3"
                        >
                            <Text className="text-white font-bold text-sm">
                                Cerrar sesión
                            </Text>
                        </TouchableOpacity>
                    </View>

                </View>
            </View>
        </ScrollView>
    );
}