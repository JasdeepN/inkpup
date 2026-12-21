import { isAdminHost } from '../../lib/admin-hosts';
import { verifySessionToken, getSessionCookieOptions, isAdminEnabled } from '../../lib/admin-auth';
import { cookies, headers } from 'next/headers';
import { redirect, unstable_rethrow } from 'next/navigation';
import LoginForm from '../../components/admin/LoginForm';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  try {
    // Check if admin is enabled
    const adminEnabled = isAdminEnabled();
    
    if (!adminEnabled) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-gray-50">
          <div className="max-w-md p-8 bg-white rounded-lg shadow-md">
            <h2 className="text-2xl font-bold text-red-600 mb-4">Admin Not Configured</h2>
            <p className="text-gray-700">
              The admin portal requires ADMIN_PORTAL_PASSWORD and ADMIN_SESSION_SECRET environment variables.
            </p>
          </div>
        </div>
      );
    }
    
    // Check if we're on an admin host
    const headersList = await headers();
    const host = headersList.get('host');
    
    if (!isAdminHost(host)) {
      redirect('/');
    }

    // Check if already authenticated
    const cookieStore = await cookies();
    const { name: cookieName } = getSessionCookieOptions();
    const sessionToken = cookieStore.get(cookieName)?.value;
    
    const isAuthenticated = sessionToken ? verifySessionToken(sessionToken) : false;

    if (isAuthenticated) {
      redirect('/dashboard');
    }

    return <LoginForm />;
  } catch (error) {
    // redirect() and notFound() work by throwing; let Next.js handle them
    unstable_rethrow(error);
    console.error('[AdminPage] ERROR:', error);
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: '#1a1a1a' }}>
        <div className="max-w-lg p-8 rounded-lg" style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid #ef4444' }}>
          <h2 style={{ color: '#ef4444', fontSize: '1.5rem', marginBottom: '1rem' }}>Something went wrong</h2>
          <p style={{ color: '#fff' }}>The sign-in page could not load. Check the Worker logs for details.</p>
        </div>
      </div>
    );
  }
}
