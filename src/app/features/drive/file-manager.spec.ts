import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Item } from '../../core/api/drive.models';
import { UserRole } from '../../core/auth/auth.models';
import { FileManagerComponent } from './file-manager.component';

const item = (id: number, type: Item['type'], name: string, day: number, mimeType?: string) =>
  ({ id, type, name, mimeType: mimeType ?? null, createdAt: `2026-03-0${day}T10:00:00Z` }) as Item;

const ITEMS = [
  item(1, 'FILE', 'old.pdf', 1, 'application/pdf'),
  item(2, 'FILE', 'new.zip', 3, 'application/zip'),
  item(3, 'FOLDER', 'Invoices', 2),
];

describe('file manager', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<FileManagerComponent>;

  function open(role: UserRole, inputs: Record<string, string> = {}, access = 'OWNER'): void {
    localStorage.clear();
    localStorage.setItem('drive.layout', 'list');
    const payload = btoa(JSON.stringify({ sub: '1', role, exp: Date.now() / 1000 + 60 }));
    localStorage.setItem('drive.access_token', `header.${payload}.signature`);
    TestBed.configureTestingModule({
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(FileManagerComponent);
    for (const [name, value] of Object.entries(inputs)) {
      fixture.componentRef.setInput(name, value);
    }
    fixture.detectChanges();
    for (const call of http.match(() => true)) {
      if (call.request.url === '/api/me') {
        call.flush({ storageUsedBytes: 1, storageQuotaBytes: 10 });
      } else if (/^\/api\/items\/\d+$/.test(call.request.url)) {
        call.flush({ item: item(9, 'FOLDER', 'Team', 1), path: [], access });
      } else {
        call.flush({ items: ITEMS, page: 0, size: 100, totalItems: 3, totalPages: 1 });
      }
    }
    fixture.detectChanges();
  }

  const page = () => fixture.nativeElement as HTMLElement;
  const names = () =>
    [...page().querySelectorAll('input[aria-label^="Select "]')].map((box) =>
      box.getAttribute('aria-label')!.replace('Select ', ''),
    );
  const button = (text: string) =>
    [...page().querySelectorAll('button')].find((b) => b.textContent!.includes(text))!;

  it('shows the folders first, then the newest files', () => {
    open('USER');
    expect(names()).toEqual(['Invoices', 'new.zip', 'old.pdf']);
  });

  it('shows only one kind of file with ?type=', () => {
    open('USER', { type: 'archives' });
    expect(names()).toEqual(['new.zip']);
  });

  it('lets me add files only where I may', () => {
    open('USER');
    expect(button('Upload New File').disabled).toBe(false);
    expect(button('New folder').disabled).toBe(false);
  });

  it('does not let me add files in a folder that I can only read', () => {
    open('USER', { folder: '9' }, 'VIEWER');
    expect(button('Upload New File').disabled).toBe(true);
  });

  it('never lets the demo account add files', () => {
    open('VIEWER');
    expect(button('Upload New File').disabled).toBe(true);
    expect(button('New folder').disabled).toBe(true);
  });
});
