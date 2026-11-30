import { ChangeDetectionStrategy, Component, effect, inject } from '@angular/core';
import { MatDialog } from '@angular/material/dialog';
import { RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth/auth.service';
import { SessionChanged } from './core/auth/session-changed';

/** Set by `ng serve --configuration sandbox` (angular.json define). */
declare const IMS_SANDBOX: boolean | undefined;
const SANDBOX = typeof IMS_SANDBOX !== 'undefined' && IMS_SANDBOX;

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, SessionChanged],
  template: `
    @if (sessionChanged()) {
      <app-session-changed />
    } @else {
      <router-outlet />
    }
    @if (sandbox) {
      <div class="sandbox-frame" role="note">
        <span>โหมดทดลอง · ไม่กระทบระบบจริง</span>
      </div>
    }
  `,
  styles: `
    .sandbox-frame {
      position: fixed;
      inset: 0;
      z-index: 10000;
      border: 4px solid #f57c00;
      pointer-events: none;
      display: flex;
      justify-content: center;
      align-items: flex-end;
    }
    .sandbox-frame span {
      background: #f57c00;
      color: #fff;
      font-weight: 600;
      padding: 2px 16px;
      border-radius: 8px 8px 0 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  protected readonly sandbox = SANDBOX;
  protected readonly sessionChanged = inject(AuthService).sessionChanged;

  constructor() {
    const dialog = inject(MatDialog);
    // D27: dialogs live outside the router outlet, so removing the page does not close them.
    effect(() => {
      if (this.sessionChanged()) dialog.closeAll();
    });
  }
}
