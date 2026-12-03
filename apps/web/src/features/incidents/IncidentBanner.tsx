import { useCallback, useEffect, useState } from 'react';
import { isCancel } from 'axios';
import type { Incident, IncidentType } from '@discordia/api';
import { publicIncidentService } from '@/shared/api';
import { useLiveRefresh } from '@/shared/hooks/useLiveRefresh';

const INCIDENT_STYLES: Record<IncidentType, { background: string; label: string }> = {
    degraded: { background: '#a16207', label: 'Rendimiento degradado' },
    maintenance: { background: '#1d4ed8', label: 'Mantenimiento' },
    outage: { background: '#b91c1c', label: 'Interrupción del servicio' },
    info: { background: '#15803d', label: 'Información' },
};

export const IncidentBanner = () => {
    const [incidents, setIncidents] = useState<Incident[]>([]);
    const [dismissedIds, setDismissedIds] = useState<string[]>([]);
    const [selectedIncident, setSelectedIncident] = useState<Incident | null>(null);
    const refresh = useCallback(() => {
        const controller = new AbortController();
        publicIncidentService.listOpenIncidents({ limit: 2 }, controller.signal)
            .then(({ data }) => setIncidents(data.filter((incident) => !incident.resolved).slice(0, 2)))
            .catch((error: unknown) => { if (!isCancel(error)) console.error('Failed to refresh incidents', error); });
        return () => controller.abort();
    }, []);

    useEffect(() => refresh(), [refresh]);
    useLiveRefresh({ resources: ['incidents'], refresh: () => { void refresh(); } });

    const visibleIncidents = incidents.filter((incident) => !dismissedIds.includes(incident.id));

    if (visibleIncidents.length === 0 && !selectedIncident) return null;
    return (
        <div>
            {visibleIncidents.map((incident) => {
                const style = INCIDENT_STYLES[incident.type];
                return (
                    <div key={incident.id} role="region" aria-label={`Incidente: ${incident.title}`} className="flex flex-wrap items-center gap-3 px-4 py-2 text-sm text-white" style={{ background: style.background }}>
                        <span className="flex-1 font-bold">{incident.title}</span>
                        <button type="button" onClick={() => setSelectedIncident(incident)} className="cursor-pointer rounded px-3 py-1 font-semibold" style={{ background: 'rgba(255,255,255,0.15)' }}>Ver más</button>
                        <button type="button" onClick={() => setDismissedIds((ids) => [...ids, incident.id])} aria-label={`Cerrar aviso: ${incident.title}`} className="cursor-pointer rounded px-3 py-1 font-semibold" style={{ background: 'rgba(255,255,255,0.15)' }}>Cerrar</button>
                    </div>
                );
            })}
            {selectedIncident && (
                <div className="fixed inset-0 z-50 flex items-center justify-center p-4" style={{ background: 'rgba(0,0,0,0.7)' }} onClick={() => setSelectedIncident(null)}>
                    <section role="dialog" aria-modal="true" aria-labelledby="incident-title" className="w-full max-w-lg rounded-2xl p-6 text-white shadow-2xl" style={{ background: '#36393f' }} onClick={(event) => event.stopPropagation()}>
                        <div className="mb-4 flex items-start justify-between gap-4">
                            <div>
                                <span className="text-xs font-bold uppercase" style={{ color: INCIDENT_STYLES[selectedIncident.type].background }}>{INCIDENT_STYLES[selectedIncident.type].label}</span>
                                <h2 id="incident-title" className="mt-1 text-xl font-bold">{selectedIncident.title}</h2>
                            </div>
                            <button type="button" onClick={() => setSelectedIncident(null)} className="cursor-pointer rounded px-3 py-1 text-sm font-semibold" style={{ background: 'rgba(255,255,255,0.1)' }}>Cerrar</button>
                        </div>
                        <p className="whitespace-pre-wrap text-sm" style={{ color: '#dcddde' }}>{selectedIncident.description}</p>
                        <div className="mt-5">
                            <h3 className="text-xs font-bold uppercase" style={{ color: '#99aab5' }}>Servicios afectados</h3>
                            {selectedIncident.affected_services.length > 0 ? (
                                <ul className="mt-2 flex flex-wrap gap-2">
                                    {selectedIncident.affected_services.map((service) => <li key={service} className="rounded px-2 py-1 text-xs" style={{ background: 'rgba(255,255,255,0.1)' }}>{service}</li>)}
                                </ul>
                            ) : <p className="mt-2 text-sm" style={{ color: '#99aab5' }}>Sin servicios especificados.</p>}
                        </div>
                        <p className="mt-5 text-xs" style={{ color: '#99aab5' }}>Creado: {new Date(selectedIncident.created_at).toLocaleString('es-AR')}</p>
                    </section>
                </div>
            )}
        </div>
    );
};
