import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { tap } from 'rxjs';
import { ApiSuccess } from '../models/api';
import { IssuedLink, PasswordReset } from '../models/password-reset';
import { API, toParams, unwrap, unwrapPage } from '../utils/http';

const URL = `${API}/password-resets`;

/** D34: asking for a new password (public) and issuing the one-time links (ADMIN). */
@Injectable({ providedIn: 'root' })
export class PasswordResetService {
  private http = inject(HttpClient);
  /** ADMIN: requests that need a link, as of the last WAITING list. Shown in the menu. */
  readonly waiting = signal(0);

  request(username: string) {
    return this.http.post<ApiSuccess<null>>(`${API}/auth/forgot-password`, { username });
  }

  use(token: string, password: string) {
    return this.http.post<ApiSuccess<null>>(`${API}/auth/reset-password`, { token, password });
  }

  list(query: { status: 'WAITING' | 'OPEN' | 'CLOSED'; page?: number; limit?: number }) {
    return this.http.get<ApiSuccess<PasswordReset[]>>(URL, { params: toParams(query) }).pipe(
      unwrapPage(),
      tap((page) => {
        if (query.status === 'WAITING') this.waiting.set(page.meta.total);
      }),
    );
  }

  issue(id: string) {
    return this.http.post<ApiSuccess<IssuedLink>>(`${URL}/${id}/issue`, {}).pipe(unwrap());
  }

  reject(id: string) {
    return this.http.post<ApiSuccess<null>>(`${URL}/${id}/reject`, {});
  }
}
