import { notFound, redirect, unstable_rethrow } from 'next/navigation';
import { cookies, headers } from 'next/headers';
import { isAdminEnabled, verifySessionToken, getSessionCookieOptions } from '../../lib/admin-auth';
import { isAdminHost } from '../../lib/admin-hosts';
import AdminNav from '../../components/admin/AdminNav';
import type { ReactNode } from 'react';

// Force dynamic rendering - auth checks must happen at runtime
export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  try {
    const adminEnabled = isAdminEnabled();
    
    if (!adminEnabled) {
      notFound();
    }
    
    const headerStore = await headers();
    const hostHeader = headerStore.get('host');
    
    if (!hostHeader || !isAdminHost(hostHeader)) {
      notFound();
    }
    
    const cookieStore = await cookies();
    const { name: sessionCookieName } = getSessionCookieOptions();
    const sessionToken = cookieStore.get(sessionCookieName)?.value ?? null;
    
    const authenticated = verifySessionToken(sessionToken);
    
    if (!authenticated) {
      redirect('/admin');
    }
    
    return (
      <>
        <AdminNav />
        {children}
      </>
    );
  } catch (error) {
    // redirect() and notFound() work by throwing; let Next.js handle them
    unstable_rethrow(error);
    console.error('[AdminLayout] ERROR:', error);
    return (
      <div className="admin-shell">
        <div className="admin-card" style={{ background: 'rgba(239,68,68,0.1)', padding: '2rem' }}>
          <h2 style={{ color: '#ef4444' }}>Something went wrong</h2>
          <p>The admin area could not load. Check the Worker logs for details.</p>
        </div>
      </div>
    );
  }
}
