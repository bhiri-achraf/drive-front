import { Injectable, signal } from '@angular/core';

// "the drive changed somewhere else" (an invitation accepted from the bell...):
// the file manager reloads when this number moves
@Injectable({ providedIn: 'root' })
export class DriveEvents {
  readonly changed = signal(0);

  notify(): void {
    this.changed.update((n) => n + 1);
  }
}
