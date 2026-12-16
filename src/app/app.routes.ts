import { Routes } from '@angular/router';
import { AuthLayoutComponent } from './layout/auth-layout.component';
import { DriveLayoutComponent } from './layout/drive-layout.component';
import { authGuard, guestGuard } from './core/auth/auth.guards';

export const routes: Routes = [
  {
    path: 'auth',
    component: AuthLayoutComponent,
    canActivate: [guestGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'login' },
      {
        path: 'login',
        title: 'Log in · Drive',
        loadComponent: () => import('./auth/login/login.component').then((m) => m.LoginComponent),
      },
      {
        path: 'register',
        title: 'Create an account · Drive',
        loadComponent: () =>
          import('./auth/register/register.component').then((m) => m.RegisterComponent),
      },
    ],
  },
  {
    path: '',
    component: DriveLayoutComponent,
    canActivate: [authGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'drive' },
      {
        // one page for every view: ?view=recent|starred|shared|trash, ?folder=12, ?type=images, ?q=...
        path: 'drive',
        title: 'Drive',
        loadComponent: () =>
          import('./features/drive/file-manager.component').then((m) => m.FileManagerComponent),
      },
      {
        path: 'activity',
        title: 'Activity · Drive',
        loadComponent: () =>
          import('./features/activity/activity.component').then((m) => m.ActivityComponent),
      },
    ],
  },
  { path: '**', redirectTo: 'drive' },
];
