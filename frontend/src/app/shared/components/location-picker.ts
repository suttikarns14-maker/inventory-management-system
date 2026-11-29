import { ChangeDetectionStrategy, Component, computed, effect, input, model, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { LookupItem } from '../models/lookup';

/**
 * D23: type-to-search storage room (the list is long). `locations` = every room, so a closed one still
 * shows its name; only open rooms can be picked. Bind with [(value)]; null = none picked.
 */
@Component({
  selector: 'app-location-picker',
  imports: [ReactiveFormsModule, MatFormFieldModule, MatInputModule, MatAutocompleteModule],
  template: `
    <mat-form-field [subscriptSizing]="subscript()">
      <mat-label>{{ label() }}</mat-label>
      <input
        matInput
        [formControl]="control"
        [matAutocomplete]="auto"
        (input)="text.set(typed($event))"
        [placeholder]="placeholder()"
      />
      <mat-autocomplete #auto="matAutocomplete" [displayWith]="nameOf" requireSelection (optionSelected)="text.set('')">
        @if (placeholder()) {
          <mat-option [value]="null">{{ placeholder() }}</mat-option>
        }
        @for (l of options(); track l.id) {
          <mat-option [value]="l.id">{{ l.name }}</mat-option>
        }
      </mat-autocomplete>
      @if (error()) {
        <mat-hint class="text-danger">{{ error() }}</mat-hint>
      }
    </mat-form-field>
  `,
  styles: `
    mat-form-field {
      width: 100%;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LocationPicker {
  readonly locations = input.required<readonly LookupItem[]>();
  readonly value = model<string | null>(null);
  readonly label = input('สถานที่เก็บ');
  /** Shown when nothing is picked, and offered as the "none" option. Empty = a room is needed. */
  readonly placeholder = input('');
  readonly error = input<string | null>(null);
  readonly subscript = input<'fixed' | 'dynamic'>('dynamic');

  protected readonly control = new FormControl<string | null>(null);
  protected readonly text = signal('');
  protected readonly typed = (e: Event) => (e.target as HTMLInputElement).value.trim().toLowerCase();
  protected readonly options = computed(() =>
    this.locations().filter((l) => l.isActive && l.name.toLowerCase().includes(this.text())),
  );
  protected readonly nameOf = (id: string | null) => this.locations().find((l) => l.id === id)?.name ?? '';

  constructor() {
    // Written again when the names arrive too: displayWith runs only when the value is written.
    effect(() => {
      this.locations();
      this.control.setValue(this.value(), { emitEvent: false });
    });
    this.control.valueChanges.pipe(takeUntilDestroyed()).subscribe((v) => this.value.set(v));
  }
}
