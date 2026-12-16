import { IconName } from '../shared/icon/icon.component';

export interface MenuLink {
  label: string;
  icon: IconName;
  path: string;
  // the drive page shows each view through ?view=
  query?: Record<string, string>;
}

export interface MenuSection {
  title: string;
  items: MenuLink[];
}

export const MENU: MenuSection[] = [
  {
    title: 'Drive',
    items: [
      { label: 'My Drive', icon: 'hard-drive', path: '/drive' },
      { label: 'Shared with me', icon: 'customers', path: '/drive', query: { view: 'shared' } },
      { label: 'Recent', icon: 'clock', path: '/drive', query: { view: 'recent' } },
      { label: 'Starred', icon: 'star', path: '/drive', query: { view: 'starred' } },
      { label: 'Trash', icon: 'trash', path: '/drive', query: { view: 'trash' } },
    ],
  },
  {
    title: 'Team',
    items: [{ label: 'Activity', icon: 'activity', path: '/activity' }],
  },
];
