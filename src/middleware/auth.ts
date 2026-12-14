import type { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { isTokenBlockedByAccountDeletion } from '../db/usuarios.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
}

const DEFAULT_ADMIN_EMAIL = 'guilherme.o.marques159@gmail.com';

export function getAdminEmail(): string {
  const configured = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
  return configured || DEFAULT_ADMIN_EMAIL;
}

export function isAdminEmail(email?: string | null): boolean {
  if (!email || typeof email !== 'string') {
    return false;
  }
  return email.trim().toLowerCase() === getAdminEmail();
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ ok: false, error: 'Não autorizado: token ausente.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ ok: false, error: 'Não autorizado: token inválido.' });
    return;
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    const signInProvider = String(decodedToken.firebase?.sign_in_provider || '').toLowerCase();
    const tokenEmail = typeof decodedToken.email === 'string' ? decodedToken.email.trim() : '';
    if (signInProvider === 'anonymous' || !tokenEmail) {
      res.status(401).json({
        ok: false,
        code: 'ACCOUNT_REQUIRED',
        error: 'Entre ou crie uma conta com e-mail válido para acessar o aplicativo.',
      });
      return;
    }
    const blocked = await isTokenBlockedByAccountDeletion(
      decodedToken.uid,
      typeof decodedToken.auth_time === 'number' ? decodedToken.auth_time : undefined,
      decodedToken.email
    );
    if (blocked) {
      res.status(401).json({
        ok: false,
        code: 'ACCOUNT_DELETED',
        error: 'Sua conta foi excluída. Faça login novamente com seu e-mail.',
      });
      return;
    }
    req.user = decodedToken;
    next();
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
    res.status(401).json({ ok: false, error: 'Sessão expirada ou inválida. Faça login novamente.' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.user || !isAdminEmail(req.user.email)) {
    res.status(403).json({ ok: false, error: 'Acesso restrito ao administrador.' });
    return;
  }
  next();
};
