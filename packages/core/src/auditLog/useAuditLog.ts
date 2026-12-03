import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AuditLogEntry, PublicUser } from '@discordia/api';
import { usePublicProfileSource } from '../profiles/PublicProfilesProvider';
import { useAuth } from '../session/AuthProvider';
import { classifyAuditLogError } from './errors';
import { mergeAuditEntries, uniqueNewestFirst } from './merge';
import type { AuditLog, AuditLogFailure, AuditPerson, UseAuditLogOptions } from './types';
import { toAuditEntryView } from './views';

const peopleIn = (entries: readonly AuditLogEntry[]): string[] => {
    const ids = new Set<string>();
    for (const entry of entries) {
        ids.add(entry.actor_id);
        if (entry.target_user_id) ids.add(entry.target_user_id);
    }
    return [...ids];
};

/**
 * The audit log of a server, newest first (Ver registro de auditoría de moderación).
 *
 * The entries come from community with ids only; the names and photos come from identity through
 * the shared profile source. Its usual hook does not tell "loading" from "failed", so this one asks
 * the source directly: a person whose request failed shows as not available, and is asked again on
 * the next refresh. The own user comes from the session, so a change of name shows at once.
 *
 * `refresh` reads the newest page again and merges it on top; each app calls it on the `auditLog`
 * notice, on reconnecting and on the backup refresh. A 403 empties the list and tells the app to
 * read the server again; a 404 tells it the server is gone.
 */
export const useAuditLog = ({ source, serverId, enabled, onAccessLost, onServerGone }: UseAuditLogOptions): AuditLog => {
    const profileSource = usePublicProfileSource();
    const { user } = useAuth();

    const [raw, setRaw] = useState<AuditLogEntry[]>([]);
    const [hasMore, setHasMore] = useState(false);
    const [loading, setLoading] = useState(false);
    const [failure, setFailure] = useState<AuditLogFailure | null>(null);
    const [loadingMore, setLoadingMore] = useState(false);
    const [loadMoreFailure, setLoadMoreFailure] = useState<AuditLogFailure | null>(null);
    const [profiles, setProfiles] = useState<ReadonlyMap<string, PublicUser | null>>(new Map());
    const [failedProfiles, setFailedProfiles] = useState<ReadonlySet<string>>(new Set());

    const generation = useRef(0);
    const rawRef = useRef(raw);
    rawRef.current = raw;
    const askingProfiles = useRef(new Set<string>());
    const callbacks = useRef({ onAccessLost, onServerGone });
    callbacks.current = { onAccessLost, onServerGone };

    const active = enabled && !!serverId;

    // A 403 or a 404 empties the list; anything else keeps what was loaded.
    const fail = useCallback((error: unknown): AuditLogFailure => {
        const kind = classifyAuditLogError(error);
        if (kind === 'forbidden' || kind === 'suspended' || kind === 'server-gone') {
            setRaw([]);
            setHasMore(false);
            if (kind === 'server-gone') callbacks.current.onServerGone?.();
            else callbacks.current.onAccessLost?.();
        }
        return kind;
    }, []);

    const load = useCallback(async () => {
        const mine = ++generation.current;
        setRaw([]);
        setHasMore(false);
        setFailure(null);
        setLoadMoreFailure(null);
        setLoadingMore(false);
        if (!active || !serverId) {
            setLoading(false);
            return;
        }
        setLoading(true);
        try {
            const page = await source.getAuditLog(serverId);
            if (mine !== generation.current) return;
            setRaw(page.data);
            setHasMore(page.meta.has_more);
        } catch (error) {
            if (mine !== generation.current) return;
            setFailure(fail(error));
        } finally {
            if (mine === generation.current) setLoading(false);
        }
    }, [source, serverId, active, fail]);

    useEffect(() => {
        void load();
    }, [load]);

    const refresh = useCallback(() => {
        if (!active || !serverId) return;
        const mine = generation.current;
        // The people that could not be resolved are asked again with this read.
        setFailedProfiles(new Set());
        source.getAuditLog(serverId).then(
            page => {
                if (mine !== generation.current) return;
                const loadedIds = new Set(rawRef.current.map(entry => entry.id));
                const overlaps = page.data.some(entry => loadedIds.has(entry.id));
                setRaw(previous => mergeAuditEntries(previous, page.data));
                // Replaced because nothing overlapped: whether there is more is the page's.
                if (!overlaps) setHasMore(page.meta.has_more);
                setFailure(null);
            },
            error => {
                if (mine !== generation.current) return;
                setFailure(fail(error));
            },
        );
    }, [source, serverId, active, fail]);

    const loadMore = useCallback(() => {
        const last = rawRef.current[rawRef.current.length - 1];
        if (!active || !serverId || !hasMore || loadingMore || !last) return;
        const mine = generation.current;
        setLoadingMore(true);
        setLoadMoreFailure(null);
        source.getAuditLog(serverId, last.id).then(
            page => {
                if (mine !== generation.current) return;
                setRaw(previous => uniqueNewestFirst([...previous, ...page.data]));
                setHasMore(page.meta.has_more);
                setLoadingMore(false);
            },
            error => {
                if (mine !== generation.current) return;
                setLoadingMore(false);
                const kind = fail(error);
                if (kind === 'network' || kind === 'service') setLoadMoreFailure(kind);
                else setFailure(kind);
            },
        );
    }, [source, serverId, active, hasMore, loadingMore, fail]);

    const retry = useCallback(() => {
        if (loadMoreFailure) loadMore();
        else if (rawRef.current.length > 0) refresh();
        else void load();
    }, [loadMoreFailure, loadMore, refresh, load]);

    // Asks identity for the people not resolved yet. The own user never goes: it is the session's.
    const missing = useMemo(
        () =>
            peopleIn(raw)
                .filter(id => id !== user?.id && !profiles.has(id) && !failedProfiles.has(id))
                .sort()
                .join(','),
        [raw, user?.id, profiles, failedProfiles],
    );

    useEffect(() => {
        const ids = missing ? missing.split(',').filter(id => !askingProfiles.current.has(id)) : [];
        if (ids.length === 0) return;
        ids.forEach(id => askingProfiles.current.add(id));
        profileSource.getPublicProfiles(ids).then(
            found => {
                ids.forEach(id => askingProfiles.current.delete(id));
                setProfiles(previous => {
                    const next = new Map(previous);
                    // An id the answer leaves out is an account that does not come back.
                    for (const id of ids) next.set(id, found.get(id) ?? null);
                    return next;
                });
            },
            () => {
                ids.forEach(id => askingProfiles.current.delete(id));
                setFailedProfiles(previous => new Set([...previous, ...ids]));
            },
        );
    }, [missing, profileSource]);

    const entries = useMemo(() => {
        const people = new Map<string, AuditPerson>();
        for (const id of peopleIn(raw)) {
            if (user && id === user.id) {
                people.set(id, { status: 'ready', name: user.name, avatarUrl: user.avatarUrl ?? null });
                continue;
            }
            const profile = profiles.get(id);
            if (profile) people.set(id, { status: 'ready', name: profile.name, avatarUrl: profile.avatarUrl });
            else if (profile === null || failedProfiles.has(id)) people.set(id, { status: 'unavailable' });
        }
        return raw.map(entry => toAuditEntryView(entry, people));
    }, [raw, profiles, failedProfiles, user]);

    return { entries, loading, failure, hasMore, loadingMore, loadMoreFailure, loadMore, refresh, retry };
};
