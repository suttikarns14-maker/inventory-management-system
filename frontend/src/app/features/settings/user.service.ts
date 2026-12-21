import { HttpClient } from '@angular/common/http';
import { inject, Injectable } from '@angular/core';
import { ApiSuccess } from '../../shared/models/api';
import { CreateUserInput, EmailLog, ListedUser, PasswordChangeInput, Role, UpdateUserInput, User } from '../../shared/models/user';
import { API, toParams, unwrap, unwrapPage } from '../../shared/utils/http';

@Injectable({ providedIn: 'root' })
export class UserService {
  private http = inject(HttpClient);

  list(query: { search?: string; role?: Role; page?: number; limit?: number }) {
    return this.http
      .get<ApiSuccess<ListedUser[]>>(`${API}/users`, { params: toParams(query) })
      .pipe(unwrapPage());
  }

  create(input: CreateUserInput) {
    return this.http.post<ApiSuccess<User>>(`${API}/users`, input).pipe(unwrap());
  }

  update(id: string, input: UpdateUserInput) {
    return this.http.put<ApiSuccess<User>>(`${API}/users/${id}`, input).pipe(unwrap());
  }

  emailLogs(id: string) {
    return this.http.get<ApiSuccess<EmailLog[]>>(`${API}/users/${id}/email-logs`).pipe(unwrap());
  }

  /** D32: 409 IN_USE once anything names the account. */
  delete(id: string) {
    return this.http.delete<ApiSuccess<null>>(`${API}/users/${id}`);
  }

  resetPassword(id: string, input: PasswordChangeInput) {
    return this.http.put<ApiSuccess<null>>(`${API}/users/${id}/password`, input);
  }
}
