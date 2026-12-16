import { SetMetadata } from '@nestjs/common';

export const ROLES_KEY = 'medipass:roles';

/**
 * Restricts a route to the given roles. Enforced by RolesGuard on the server.
 */
export const Roles = (...roles: string[]) => SetMetadata(ROLES_KEY, roles);
