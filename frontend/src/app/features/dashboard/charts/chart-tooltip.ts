import { Directive, ElementRef, inject, input, OnDestroy } from '@angular/core';

/** One tooltip element for every chart on the page (fixed position, never steals the pointer). */
let tipEl: HTMLDivElement | null = null;
function tooltip(): HTMLDivElement {
  if (!tipEl) {
    tipEl = document.createElement('div');
    tipEl.className = 'chart-tip';
    tipEl.setAttribute('role', 'tooltip');
    document.body.appendChild(tipEl);
  }
  return tipEl;
}

/**
 * `[appChartTip]="'line 1\nline 2'"`: shows the text beside the pointer on hover and beside the element
 * on keyboard focus. The first line is bold. Values shown here must also be in the card's table.
 */
@Directive({
  selector: '[appChartTip]',
  host: {
    tabindex: '0',
    '[attr.aria-label]': 'appChartTip()',
    '(mouseenter)': 'show($event)',
    '(mousemove)': 'show($event)',
    '(mouseleave)': 'hide()',
    '(focus)': 'show()',
    '(blur)': 'hide()',
  },
})
export class ChartTooltip implements OnDestroy {
  readonly appChartTip = input.required<string>();
  private readonly host = inject<ElementRef<Element>>(ElementRef);

  protected show(event?: MouseEvent): void {
    const tip = tooltip();
    const [title = '', ...rest] = this.appChartTip().split('\n');
    tip.replaceChildren();
    const b = document.createElement('b');
    b.textContent = title;
    tip.append(b, ...rest.flatMap((line) => [document.createElement('br'), line]));
    tip.style.opacity = '1';
    const box = event ? null : this.host.nativeElement.getBoundingClientRect();
    const x = event ? event.clientX + 14 : box!.left + box!.width / 2;
    const y = event ? event.clientY + 14 : box!.bottom + 8;
    tip.style.left = `${Math.max(8, Math.min(x, innerWidth - tip.offsetWidth - 8))}px`;
    tip.style.top = `${Math.min(y, innerHeight - tip.offsetHeight - 8)}px`;
  }

  protected hide(): void {
    if (tipEl) tipEl.style.opacity = '0';
  }

  ngOnDestroy(): void {
    this.hide();
  }
}
