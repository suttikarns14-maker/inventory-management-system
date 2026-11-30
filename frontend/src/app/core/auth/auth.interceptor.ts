import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { apiError } from '../../shared/utils/api-error';
import { API } from '../../shared/utils/http';
import { AuthService, sessionKey } from './auth.service';

/**
 * The session cookie is sent by the browser. This adds the account this tab shows, so the server
 * can refuse when another tab has switched accounts (D27), and reacts to a lost or changed session.
 */
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  // What this tab remembers, never a fresh answer from the server: that would always match.
  const user = auth.user();
  const sent = user && req.url.startsWith(`${API}/`) ? req.clone({ setHeaders: { 'X-Session-User': sessionKey(user) } }) : req;
  return next(sent).pipe(
    catchError((err: unknown) => {
      const stop = (e: unknown) => {
        if (apiError(e)?.code === 'SESSION_CHANGED') auth.sessionChanged.set(true);
      };
      stop(err);
      // A file download (responseType 'blob') gets its JSON error as a blob too.
      if (err instanceof HttpErrorResponse && err.status === 409 && err.error instanceof Blob) {
        err.error
          .text()
          .then((text) => stop(new HttpErrorResponse({ status: err.status, error: JSON.parse(text) })))
          .catch(() => undefined); // not JSON, so not one of our errors
      }
      const isAuthCall = req.url.endsWith('/auth/me') || req.url.endsWith('/auth/login');
      if (err instanceof HttpErrorResponse && err.status === 401 && !isAuthCall) {
        auth.user.set(null);
        router.navigate(['/login']);
      }
      return throwError(() => err);
    }),
  );
};
