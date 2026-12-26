import { Item } from '../core/api/drive.models';
import { categoryOf, formatBytes, initials, timeAgo } from './format';

const file = (name: string, mimeType: string | null = null) => ({ name, mimeType }) as Item;

describe('format', () => {
  it('writes sizes like a person', () => {
    expect([0, 1023, 1536, 150 * 1024, 5 * 1024 ** 3].map(formatBytes)).toEqual([
      '0 B',
      '1023 B',
      '1.5 KB',
      '150 KB',
      '5.0 GB',
    ]);
    expect(formatBytes(null)).toBe(''); // a folder has no size
  });

  it('writes how long ago something happened', () => {
    vi.useFakeTimers({ now: new Date('2026-03-10T12:00:00Z') });
    expect(timeAgo('2026-03-10T11:59:30Z')).toBe('just now');
    expect(timeAgo('2026-03-10T11:57:00Z')).toBe('3 min ago');
    expect(timeAgo('2026-03-10T07:00:00Z')).toBe('5 h ago');
    expect(timeAgo('2026-03-09T10:00:00Z')).toBe('yesterday');
    expect(timeAgo('2026-03-06T12:00:00Z')).toBe('4 days ago');
    expect(timeAgo('2026-02-19T12:00:00Z')).toBe('2026-02-19');
    vi.useRealTimers();
  });

  it('finds the category of a file', () => {
    expect(categoryOf(file('photo.png', 'image/png'))).toBe('images');
    expect(categoryOf(file('cv.pdf', 'application/pdf'))).toBe('documents');
    const docx = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    expect(categoryOf(file('letter.docx', docx))).toBe('documents');
    // some browsers send no type for an archive: the name decides
    expect(categoryOf(file('Backup.ZIP', 'application/octet-stream'))).toBe('archives');
    expect(categoryOf(file('unknown.bin'))).toBeNull();
  });

  it('makes initials', () => {
    expect(initials('sara ben ali')).toBe('SB');
    expect(initials(null)).toBe('?');
  });
});
