// The public demo account (role VIEWER): it can open and download, but cannot change anything.
// The backend creates it when app.demo.enabled=true. Its password is public on purpose.
export const DEMO_ACCOUNT = {
  email: 'demo@demo.com',
  password: 'demo1234',
};
