import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'medipass:isPublic';

/** Marks a route as publicly accessible (no authentication required). */
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
