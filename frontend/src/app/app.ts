import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/** Set by `ng serve --configuration sandbox` (angular.json define). */
declare const IMS_SANDBOX: boolean | undefined;
const SANDBOX = typeof IMS_SANDBOX !== 'undefined' && IMS_SANDBOX;

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `
    <router-outlet />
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
}
