import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import { AuthService } from './auth.service';

// The drive pages: any logged-in user
export const authGuard: CanActivateFn = (_route, state) => {
  const auth = inject(AuthService);
  const toLogin = inject(Router).createUrlTree(['/auth/login'], {
    queryParams: { returnUrl: state.url },
  });

  if (auth.isTokenValid()) {
    return true;
  }
  if (!auth.hasRefreshToken()) {
    return toLogin;
  }
  // the access token is too old (the tab was closed for a while): try to get a new one
  return auth.refresh().pipe(
    map(() => true),
    catchError(() => {
      auth.clearTokens();
      return of(toLogin);
    }),
  );
};

// login / register: someone already logged in goes to the drive
export const guestGuard: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.isTokenValid() ? inject(Router).createUrlTree(['/drive']) : true;
};
