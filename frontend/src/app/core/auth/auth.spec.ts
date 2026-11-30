import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { User } from '../../shared/models/user';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

/** Stands in for the browser's channel: records what is sent, and tests call onmessage themselves. */
class FakeChannel {
  static all: FakeChannel[] = [];
  posted: unknown[] = [];
  onmessage: ((e: { data: unknown }) => void) | null = null;
  constructor(readonly name: string) {
    FakeChannel.all.push(this);
  }
  postMessage(data: unknown) {
    this.posted.push(data);
  }
  close() {}
}
beforeEach(() => {
  FakeChannel.all = [];
  vi.stubGlobal('BroadcastChannel', FakeChannel);
});
afterEach(() => vi.unstubAllGlobals());

const me: User = {
  id: 'u1',
  username: 'somsri',
  fullName: 'สมศรี',
  role: 'STAFF',
  isActive: true,
  createdAt: '',
  updatedAt: '',
};

function setup(user: User | null = me) {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(withInterceptors([authInterceptor])), provideHttpClientTesting(), provideRouter([{ path: 'login', children: [] }])],
  });
  const auth = TestBed.inject(AuthService);
  auth.user.set(user);
  const channel = FakeChannel.all[0]!;
  const hear = (data: unknown) => channel.onmessage!({ data });
  return { auth, channel, hear, http: TestBed.inject(HttpClient), ctrl: TestBed.inject(HttpTestingController) };
}

describe('stale tabs (D27)', () => {
  it('sends the account this tab holds, only to the API', () => {
    const { auth, http, ctrl } = setup();
    const header = (method: string, url: string) => {
      http.request(method, url).subscribe();
      return ctrl.expectOne(url).request.headers.get('X-Session-User');
    };
    expect(header('GET', '/api/v1/a')).toBe('u1:STAFF');
    expect(header('POST', '/api/v1/b')).toBe('u1:STAFF');
    expect(header('GET', '/assets/x')).toBeNull();
    expect(header('GET', '/api/v10/x')).toBeNull();
    auth.user.set(null);
    expect(header('GET', '/api/v1/c')).toBeNull();
  });

  it('SESSION_CHANGED stops the tab for good; other conflicts do not', () => {
    const { auth, http, ctrl } = setup();
    const fail = (status: number, code: string) => {
      let error: unknown;
      http.post('/api/v1/x', {}).subscribe({ error: (e: unknown) => (error = e) });
      ctrl
        .expectOne('/api/v1/x')
        .flush({ success: false, error: { code, message: 'x' } }, { status, statusText: 'x' });
      return error;
    };
    fail(409, 'IN_USE');
    expect(auth.sessionChanged()).toBe(false);
    expect(fail(409, 'SESSION_CHANGED')).toMatchObject({ status: 409 });
    expect(auth.sessionChanged()).toBe(true);
    fail(401, 'UNAUTHORIZED');
    expect(auth.sessionChanged()).toBe(true);
  });

  // Excel templates are downloaded as blobs, so their error bodies are blobs too.
  it('SESSION_CHANGED on a file download also stops the tab; other conflicts do not', async () => {
    const { auth, http, ctrl } = setup();
    const fail = (code: string) => {
      const failed = new Promise<unknown>((done) =>
        http.get('/api/v1/file', { responseType: 'blob' }).subscribe({ error: done }),
      );
      const body = JSON.stringify({ success: false, error: { code, message: 'x' } });
      ctrl.expectOne('/api/v1/file').flush(new Blob([body]), { status: 409, statusText: 'x' });
      return failed;
    };
    await fail('IN_USE');
    await new Promise((r) => setTimeout(r, 50)); // long enough for a blob to be read
    expect(auth.sessionChanged()).toBe(false);
    expect(await fail('SESSION_CHANGED')).toMatchObject({ status: 409 });
    await vi.waitFor(() => expect(auth.sessionChanged()).toBe(true));
  });

  it('tells other tabs about login and logout, with no personal data', () => {
    const { auth, channel, ctrl } = setup(null);
    expect(channel.name).toBe('ims-session');

    auth.login('somsri', 'wrong').subscribe({ error: () => undefined });
    ctrl.expectOne('/api/v1/auth/login').flush({}, { status: 401, statusText: 'x' });
    expect(channel.posted).toEqual([]);

    auth.login('somsri', 'secret').subscribe();
    ctrl.expectOne('/api/v1/auth/login').flush({ success: true, data: me });
    auth.logout().subscribe();
    ctrl.expectOne('/api/v1/auth/logout').flush({ success: true, data: null });
    expect(channel.posted).toEqual([{ id: 'u1', role: 'STAFF' }, null]);
  });

  it.each([
    ['another account', { id: 'u2', role: 'STAFF' }],
    ['another role', { id: 'u1', role: 'USER' }],
    ['a logout', null],
  ])('stops when another tab reports %s', (_what, message) => {
    const { auth, hear } = setup();
    hear(message);
    expect(auth.sessionChanged()).toBe(true);
  });

  it('ignores its own account and messages on the login page', () => {
    const { auth, hear } = setup(null);
    hear({ id: 'u2', role: 'STAFF' });
    hear(null);
    expect(auth.sessionChanged()).toBe(false);

    auth.user.set(me);
    hear({ id: 'u1', role: 'STAFF' });
    expect(auth.sessionChanged()).toBe(false);

    hear(null);
    hear({ id: 'u1', role: 'STAFF' }); // logging back in elsewhere does not revive this tab
    expect(auth.sessionChanged()).toBe(true);
  });
});
