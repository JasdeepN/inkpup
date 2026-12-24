import { NextResponse } from 'next/server';
import { hasAdminSession } from '@/lib/admin-session';
import { getD1Binding } from '@/lib/db/d1';
import { findInquiryPhoto, getPhotoBucket } from '@/lib/inquiry-photos';

/**
 * Serves one client reference photo to the signed-in admin only.
 * The photos sit in a private bucket, so this is the only way to see them.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await hasAdminSession())) {
    return new NextResponse('Not found', { status: 404 });
  }

  const { id: rawId } = await params;
  const id = Number(rawId);
  if (!Number.isInteger(id) || id <= 0) {
    return new NextResponse('Not found', { status: 404 });
  }

  const db = getD1Binding();
  const bucket = getPhotoBucket();
  if (!db || !bucket) {
    return new NextResponse('Photo storage is not available', { status: 503 });
  }

  const photo = await findInquiryPhoto(db, id);
  if (!photo) {
    return new NextResponse('Not found', { status: 404 });
  }

  const object = await bucket.get(photo.r2_key);
  if (!object) {
    return new NextResponse('Not found', { status: 404 });
  }

  return new NextResponse(object.body, {
    headers: {
      'Content-Type': photo.content_type,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': 'inline',
    },
  });
}
