const cookieGet = jest.fn();
jest.mock('next/headers', () => ({
  cookies: jest.fn(async () => ({ get: cookieGet })),
}));

const verifySessionToken = jest.fn();
const isAdminEnabled = jest.fn();
jest.mock('./admin-auth', () => ({
  getSessionCookieOptions: () => ({ name: 'ink-admin-session' }),
  isAdminEnabled: () => isAdminEnabled(),
  verifySessionToken: (token: string | null) => verifySessionToken(token),
}));

import { assertAdminSession, hasAdminSession, AdminAuthError } from './admin-session';

describe('admin session guard', () => {
  beforeEach(() => {
    cookieGet.mockReset();
    verifySessionToken.mockReset();
    isAdminEnabled.mockReset().mockReturnValue(true);
  });

  it('rejects a request with no session cookie', async () => {
    cookieGet.mockReturnValue(undefined);
    verifySessionToken.mockReturnValue(false);
    await expect(assertAdminSession()).rejects.toBeInstanceOf(AdminAuthError);
    expect(verifySessionToken).toHaveBeenCalledWith(null);
  });

  it('rejects a bad session cookie', async () => {
    cookieGet.mockReturnValue({ value: 'forged' });
    verifySessionToken.mockReturnValue(false);
    await expect(assertAdminSession()).rejects.toThrow('Not authorized');
  });

  it('allows a valid session', async () => {
    cookieGet.mockReturnValue({ value: 'good' });
    verifySessionToken.mockReturnValue(true);
    await expect(assertAdminSession()).resolves.toBeUndefined();
    expect(await hasAdminSession()).toBe(true);
  });

  it('rejects everything when the admin portal is not configured', async () => {
    isAdminEnabled.mockReturnValue(false);
    cookieGet.mockReturnValue({ value: 'good' });
    verifySessionToken.mockReturnValue(true);
    expect(await hasAdminSession()).toBe(false);
  });
});

describe('every admin server action checks the session', () => {
  const fs = require('fs');
  const path = require('path');
  const files = [
    'admin-actions-customers.ts',
    'admin-actions-deposits.ts',
    'admin-actions-inquiries.ts',
    'admin-actions-pricing.ts',
    'admin-actions-templates.ts',
  ];

  it.each(files)('%s', (file) => {
    const source: string = fs.readFileSync(path.join(__dirname, file), 'utf8');
    const ts = require('typescript');
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true);
    const unguarded: string[] = [];
    sf.forEachChild((node: any) => {
      if (
        ts.isFunctionDeclaration(node) &&
        node.body &&
        node.modifiers?.some((m: any) => m.kind === ts.SyntaxKind.ExportKeyword)
      ) {
        const first = node.body.statements[0]?.getText(sf) ?? '';
        if (!first.includes('assertAdminSession')) unguarded.push(node.name?.getText(sf) ?? '(anonymous)');
      }
    });
    expect(unguarded).toEqual([]);
  });
});
