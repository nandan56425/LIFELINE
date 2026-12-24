import type { User } from '../shared/types';

declare global {
  namespace Express {
    interface Request {
      user?: User;
      sessionHash?: string;
    }
  }
}

export {};
