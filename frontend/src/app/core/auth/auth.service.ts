import { HttpClient } from '@angular/common/http';
import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { firstValueFrom, tap } from 'rxjs';
import { ApiSuccess } from '../../shared/models/api';
import { PasswordChangeInput, Role, User } from '../../shared/models/user';
import { API, unwrap } from '../../shared/utils/http';

/** D27: what tabs tell each other after a login (an account) or a logout (null). Nothing personal. */
type SessionMessage = Pick<User, 'id' | 'role'> | null;

/** D27: the account as the server compares it (X-Session-User). */
export const sessionKey = ({ id, role }: Pick<User, 'id' | 'role'>): string => `${id}:${role}`;

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  readonly user = signal<User | null>(null);
  readonly role = computed(() => this.user()?.role ?? null);
  /** D27: this tab no longer matches the session. Never goes back to false: only a reload helps. */
  readonly sessionChanged = signal(false);
  /** Other tabs of this site share the session cookie. */
  private readonly channel = new BroadcastChannel('ims-session');

  constructor() {
    this.channel.onmessage = ({ data }: MessageEvent<SessionMessage>) => {
      const mine = this.user();
      if (mine && (!data || sessionKey(data) !== sessionKey(mine))) this.sessionChanged.set(true);
    };
    inject(DestroyRef).onDestroy(() => this.channel.close());
  }

  /** Called by every successful login and logout; a new login method must call it too. */
  private setSession(user: User | null): void {
    this.user.set(user);
    this.channel.postMessage((user && { id: user.id, role: user.role }) satisfies SessionMessage);
  }

  /** Called once at startup (provideAppInitializer). A 401 simply means "not logged in". */
  async loadMe(): Promise<void> {
    try {
      this.user.set(await firstValueFrom(this.http.get<ApiSuccess<User>>(`${API}/auth/me`).pipe(unwrap())));
    } catch {
      this.user.set(null);
    }
  }

  login(username: string, password: string) {
    return this.http
      .post<ApiSuccess<User>>(`${API}/auth/login`, { username, password })
      .pipe(unwrap(), tap((user) => this.setSession(user)));
  }

  logout() {
    return this.http.post<ApiSuccess<null>>(`${API}/auth/logout`, {}).pipe(tap(() => this.setSession(null)));
  }

  /** Any role changes their own password. The session stays signed in. */
  changePassword(input: PasswordChangeInput) {
    return this.http.put<ApiSuccess<null>>(`${API}/auth/password`, input);
  }

  hasRole(...roles: Role[]): boolean {
    const role = this.role();
    return role !== null && roles.includes(role);
  }
}

/** Where each role lands after login (spec §1). */
export const homeFor = (role: Role | null): string =>
  role === 'USER' ? '/materials' : '/dashboard';
