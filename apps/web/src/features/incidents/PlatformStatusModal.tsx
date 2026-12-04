import { useCallback, useEffect, useState } from 'react';
import { isCancel } from 'axios';
import { getApiErrorMessage, type Incident, type IncidentType } from '@discordia/api';
import { publicIncidentService } from '@/shared/api';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';

const INCIDENT_STYLES: Record<IncidentType, { background: string; label: string }> = {
    degraded: { background: '#a16207', label: 'Rendimiento degradado' },
    maintenance: { background: '#1d4ed8', label: 'Mantenimiento' },
    outage: { background: '#b91c1c', label: 'Interrupción del servicio' },
    info: { background: '#15803d', label: 'Información' },
};

interface PlatformStatusModalProps {
    onClose: () => void;
}

const fetchActiveIncidents = async (signal: AbortSignal): Promise<Incident[]> => {
    const incidents: Incident[] = [];
    let offset = 0;
    let total: number;

    do {
        const page = await publicIncidentService.listOpenIncidents({ limit: 100, offset }, signal);
        incidents.push(...page.data);
        offset += page.data.length;
        total = page.meta.total;
        if (page.data.length === 0) break;
    } while (offset < total);

    return incidents.filter((incident) => !incident.resolved);
};

export const PlatformStatusModal = ({ onClose }: PlatformStatusModalProps) => {
    const [incidents, setIncidents] = useState<Incident[]>([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const refresh = useCallback(() => {
        const controller = new AbortController();
        fetchActiveIncidents(controller.signal)
            .then((activeIncidents) => {
                setIncidents(activeIncidents);
                setError(null);
            })
            .catch((cause: unknown) => {
                if (!isCancel(cause)) setError(getApiErrorMessage(cause));
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, []);

    useEffect(() => refresh(), [refresh]);
    useLiveRefresh({ resources: ['incidents'], refresh: () => { void refresh(); } });

    const status = incidents.some(({ type }) => type === 'degraded' || type === 'outage')
        ? { label: 'Degradado', color: '#ed4245' }
        : incidents.some(({ type }) => type === 'maintenance')
            ? { label: 'En mantenimiento', color: '#7289da' }
            : { label: 'Operativo', color: '#43b581' };

    return (
        <div
            className="fixed inset-0 z-[60] flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.7)' }}
            onClick={onClose}
        >
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="platform-status-title"
                className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6 text-white shadow-2xl"
                style={{ background: '#2c2f33', fontFamily: 'Open Sans, sans-serif' }}
                onClick={(event) => event.stopPropagation()}
            >
                <div className="mb-5 flex items-start justify-between gap-4">
                    <div>
                        <h2 id="platform-status-title" className="text-xl font-black" style={{ fontFamily: 'Nunito, sans-serif' }}>
                            Estado de la plataforma
                        </h2>
                        {!loading && !error && (
                            <p role="status" className="mt-2 text-sm font-bold" style={{ color: status.color }}>
                                ● {status.label}
                            </p>
                        )}
                    </div>
                    <button type="button" onClick={onClose} className="cursor-pointer rounded px-3 py-1 text-sm font-semibold" style={{ background: 'rgba(255,255,255,0.1)' }}>
                        Cerrar
                    </button>
                </div>

                <h3 className="mb-3 text-xs font-bold uppercase tracking-wider" style={{ color: '#99aab5' }}>
                    Incidentes activos
                </h3>
                {loading ? (
                    <p role="status" className="text-sm" style={{ color: '#dcddde' }}>Cargando estado…</p>
                ) : error ? (
                    <p role="alert" className="text-sm text-red-400">{error}</p>
                ) : incidents.length === 0 ? (
                    <p className="text-sm" style={{ color: '#dcddde' }}>No hay incidentes activos.</p>
                ) : (
                    <ul className="space-y-3">
                        {incidents.map((incident) => (
                            <li key={incident.id} className="rounded-xl p-4" style={{ background: '#23272a' }}>
                                <p className="text-xs font-bold uppercase" style={{ color: INCIDENT_STYLES[incident.type].background }}>
                                    {INCIDENT_STYLES[incident.type].label}
                                </p>
                                <h4 className="mt-1 text-base font-bold">{incident.title}</h4>
                                <p className="mt-2 whitespace-pre-wrap text-sm" style={{ color: '#dcddde' }}>{incident.description}</p>
                                <div className="mt-4">
                                    <h5 className="text-xs font-bold uppercase" style={{ color: '#99aab5' }}>Servicios afectados</h5>
                                    {incident.affected_services.length > 0 ? (
                                        <ul className="mt-2 flex flex-wrap gap-2">
                                            {incident.affected_services.map((service) => (
                                                <li key={service} className="rounded px-2 py-1 text-xs" style={{ background: 'rgba(255,255,255,0.1)' }}>
                                                    {service}
                                                </li>
                                            ))}
                                        </ul>
                                    ) : <p className="mt-2 text-sm" style={{ color: '#99aab5' }}>Sin servicios especificados.</p>}
                                </div>
                                <p className="mt-4 text-xs" style={{ color: '#99aab5' }}>
                                    Creado: {new Date(incident.created_at).toLocaleString('es-AR')}
                                </p>
                            </li>
                        ))}
                    </ul>
                )}
            </section>
        </div>
    );
};
