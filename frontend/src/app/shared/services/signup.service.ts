import { HttpClient } from '@angular/common/http';
import { inject, Injectable, signal } from '@angular/core';
import { tap } from 'rxjs';
import { ApiSuccess } from '../models/api';
import { SignupInput, SignupOptions, SignupRequest } from '../models/signup';
import { Role } from '../models/user';
import { API, toParams, unwrap, unwrapPage } from '../utils/http';

const URL = `${API}/signup-requests`;

/** D31: signing up (public) and deciding on signups (ADMIN). */
@Injectable({ providedIn: 'root' })
export class SignupService {
  private http = inject(HttpClient);
  /** ADMIN: signups waiting for a decision, as of the last PENDING list. Shown in the menu. */
  readonly pending = signal(0);

  options() {
    return this.http.get<ApiSuccess<SignupOptions>>(`${API}/auth/signup-options`).pipe(unwrap());
  }

  signUp(input: SignupInput) {
    return this.http.post<ApiSuccess<null>>(`${API}/auth/signup`, input);
  }

  list(query: { status: 'PENDING' | 'DECIDED'; page?: number; limit?: number }) {
    return this.http.get<ApiSuccess<SignupRequest[]>>(URL, { params: toParams(query) }).pipe(
      unwrapPage(),
      tap((page) => {
        if (query.status === 'PENDING') this.pending.set(page.meta.total);
      }),
    );
  }

  approve(id: string, role: Role) {
    return this.http.post<ApiSuccess<SignupRequest>>(`${URL}/${id}/approve`, { role }).pipe(unwrap());
  }

  reject(id: string, reason: string) {
    return this.http.post<ApiSuccess<SignupRequest>>(`${URL}/${id}/reject`, { reason }).pipe(unwrap());
  }
}
