import type { AuthUser } from '../common/decorators/current-user.decorator';

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser;
  }
}

export {};
