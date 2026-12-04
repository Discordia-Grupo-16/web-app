import type { User } from "@discordia/api";
import { useAuth, type ManualPresenceState } from "@discordia/core";
import { PresenceDot } from "@/shared/ui/PresenceDot";
import { PresenceSelector } from "./PresenceSelector";

export const ProfilePopup = ({ user, presence, onClose, onEditProfile, onOpenSecurity, onOpenPlatformStatus }: { user: User; presence: ManualPresenceState; onClose: () => void; onEditProfile: () => void; onOpenSecurity?: () => void; onOpenPlatformStatus: () => void }) => {
    const { signOut } = useAuth();

    return (
        <>
            <div
                className="fixed inset-0 z-40"
                onClick={onClose}
            />
            <div
                className="absolute bottom-16 left-2 z-50 w-72 max-h-[calc(100dvh-5rem)] rounded-2xl overflow-x-hidden overflow-y-auto shadow-2xl"
                style={{ background: '#18191c', border: '1px solid rgba(255,255,255,0.08)' }}
            >
                <div
                    className="h-20 w-full relative"
                    style={{ background: 'linear-gradient(135deg, #7289da 0%, #5b6eae 50%, #4e5d94 100%)' }}
                >
                    <div className="absolute" style={{ bottom: '-32px', left: '16px' }}>
                        <div
                            className="flex items-center justify-center font-extrabold text-white overflow-hidden"
                            style={{
                                width: '64px',
                                height: '64px',
                                borderRadius: '50%',
                                border: '4px solid #18191c',
                                background: user.avatarUrl ? 'transparent' : '#7289da',
                                fontSize: '24px',
                                fontFamily: 'Nunito, sans-serif',
                            }}
                        >
                            {user.avatarUrl ? (
                                <img
                                    src={user.avatarUrl}
                                    alt={user.name}
                                    className="w-full h-full object-cover"
                                />
                            ) : (
                                user.name[0].toUpperCase()
                            )}
                        </div>
                        <PresenceDot status={presence.status} ring="#18191c" size="lg" />
                    </div>
                </div>

                <div className="px-4 pt-10 pb-4">
                    <div className="mb-1">
                        <p
                            className="text-base font-black leading-tight"
                            style={{ fontFamily: 'Nunito, sans-serif', color: '#ffffff' }}
                        >
                            {user?.name}
                        </p>
                    </div>

                    <div className="my-3 h-px" style={{ background: 'rgba(255,255,255,0.07)' }} />
                    <PresenceSelector presence={presence} />

                    {user.bio && (<div className="mb-2">
                        <div className="my-3 h-px" style={{ background: 'rgba(255,255,255,0.07)' }} />
                        <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: '#72767d' }}>
                            Sobre mí
                        </p>
                        <p className="text-sm leading-relaxed" style={{ color: '#dcddde', fontFamily: 'Open Sans, sans-serif' }}>
                            {user.bio}
                        </p>
                    </div>)}

                    {user.createdAt && (
                        <div className="mb-3">
                            <div className="my-3 h-px" style={{ background: 'rgba(255,255,255,0.07)' }} />
                            <p className="text-xs font-semibold uppercase tracking-wider mb-1" style={{ color: '#72767d' }}>
                                Miembro desde
                            </p>
                            <p className="text-sm leading-relaxed" style={{ color: '#dcddde', fontFamily: 'Open Sans, sans-serif' }}>
                                {new Date(user.createdAt).toLocaleDateString('es-AR', {
                                    year: 'numeric',
                                    month: 'long',
                                    day: 'numeric'
                                })}
                            </p>
                        </div>)}

                    <button
                        onClick={() => { onClose(); onEditProfile() }}
                        className="mt-3 w-full py-2 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer"
                        style={{ background: 'rgba(114,137,218,0.15)', color: '#7289da', border: '1px solid rgba(114,137,218,0.25)' }}
                        onMouseEnter={e => { e.currentTarget.style.background = 'rgba(114,137,218,0.25)' }}
                        onMouseLeave={e => { e.currentTarget.style.background = 'rgba(114,137,218,0.15)' }}
                    >
                        Editar perfil
                    </button>

                    {onOpenSecurity && (
                        <button
                            onClick={() => { onClose(); onOpenSecurity() }}
                            className="mt-2 w-full py-2 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer"
                            style={{ background: 'rgba(114,137,218,0.15)', color: '#7289da', border: '1px solid rgba(114,137,218,0.25)' }}
                        >
                            Seguridad
                        </button>
                    )}

                    <button
                        type="button"
                        onClick={onOpenPlatformStatus}
                        className="mt-2 w-full py-2 rounded-lg text-xs font-semibold transition-colors duration-150 cursor-pointer"
                        style={{ background: 'rgba(114,137,218,0.15)', color: '#7289da', border: '1px solid rgba(114,137,218,0.25)' }}
                    >
                        Estado de la plataforma
                    </button>

                    {/* Without a token ProtectedRoute redirects to the login, so no manual navigation. */}
                    <button
                        onClick={() => { void signOut() }}
                        className="mt-2 w-full py-2 rounded-lg text-xs font-semibold text-white transition-colors duration-150 cursor-pointer"
                        style={{ background: '#ed4245' }}
                    >
                        Cerrar sesión
                    </button>
                </div>
            </div>
        </>
    )
}