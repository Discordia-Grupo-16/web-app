export interface Role {
    id: string
    server_id: string
    name: string
    is_default: boolean
    /** Bitmask of the role's permissions in the server. */
    permissions: number
    /** The same permissions by name, as the API returns them. */
    permission_names: string[]
    position: number
    created_at: string
}

/** The role list (in the GET order, lowest to highest) and the ETag of that order. */
export interface VersionedRoles {
    roles: Role[]
    /** As it came in the header, with its quotes. */
    etag: string
}
