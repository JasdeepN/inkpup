import { NextRequest, NextResponse } from 'next/server';
import { Resend } from 'resend';
import { createInquiryWithBinding } from '@/lib/db/inquiries';
import type { InquiryType } from '@/lib/schemas/inquiry';
import { listGalleryImages } from '@/lib/r2-server';
import type { GalleryCategory } from '@/lib/gallery-types';
import { checkPhotoUploads, getPhotoBucket, saveInquiryPhotos } from '@/lib/inquiry-photos';
import { getD1Binding } from '@/lib/db/d1';

/**
 * Find a bookable design's display name from our own gallery.
 * The name is never taken from the submitted form.
 */
async function lookupDesignName(designId: string | null): Promise<string | null> {
  if (!designId) return null;
  const categories: GalleryCategory[] = ['flash', 'available'];
  for (const category of categories) {
    try {
      const result = listGalleryImages(category) as unknown as { asPromise?: () => Promise<{ items: Array<{ id: string; alt?: string }> }> };
      const resolved = typeof result?.asPromise === 'function'
        ? await result.asPromise()
        : await (result as unknown as Promise<{ items: Array<{ id: string; alt?: string }> }>);
      const match = resolved?.items?.find((item) => item.id === designId);
      if (match) return match.alt?.trim() || null;
    } catch {
      // A failed lookup must not block the inquiry
    }
  }
  return null;
}

// Using Resend Email API
// Free tier: 3,000 emails/month, 100 emails/day
// No external account setup needed beyond API key

/**
 * Build redirect URL respecting reverse proxy headers.
 * Uses X-Forwarded-Host and X-Forwarded-Proto to construct correct public URL.
 */
function buildRedirectUrl(request: NextRequest, path: string, params?: Record<string, string>): URL {
  const forwardedHost = request.headers.get('x-forwarded-host');
  const forwardedProto = request.headers.get('x-forwarded-proto');
  const host = forwardedHost || request.headers.get('host') || new URL(request.url).host;
  const proto = forwardedProto || (request.url.startsWith('https') ? 'https' : 'http');

  const url = new URL(path, `${proto}://${host}`);
  if (params) {
    Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));
  }
  return url;
}

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const name = formData.get('name') as string;
    const email = formData.get('email') as string;
    const message = formData.get('message') as string;
    
    // Optional booking-specific fields
    const designId = formData.get('design_id') as string | null;
    const bookingType = formData.get('booking_type') as string | null;
    const phone = formData.get('phone') as string | null;
    const placement = formData.get('placement') as string | null;
    const concept = formData.get('concept') as string | null;
    const placementSize = formData.get('placement_size') as string | null;
    const budget = formData.get('budget') as string | null;

    // Validate required inputs
    if (!name || !email) {
      return NextResponse.json(
        { error: 'Name and email are required' },
        { status: 400 }
      );
    }

    // Email validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return NextResponse.json(
        { error: 'Invalid email address' },
        { status: 400 }
      );
    }

    // Reference photos (flash and custom requests). Checked before anything is stored,
    // so a bad file sends the visitor back to the form with nothing half-saved.
    const photoCheck = await checkPhotoUploads(formData.getAll('reference_photos'));
    if (!photoCheck.ok) {
      const params: Record<string, string> = { error: `photos_${photoCheck.reason}` };
      if (designId) params.design = designId;
      if (bookingType === 'custom') params.type = 'custom';
      return NextResponse.redirect(buildRedirectUrl(request, '/contact', params), 303);
    }
    let photosSaved = 0;

    // Store inquiry in D1 (non-blocking - continues even if D1 fails)
    const inquiryType: InquiryType = designId ? 'flash' : bookingType === 'custom' ? 'custom' : 'contact';
    const fullMessage = concept ? `${concept}${message ? '\n\n' + message : ''}` : message;
    const fullPlacement = placementSize || placement;
    const designName = await lookupDesignName(designId);
    
    try {
      const inquiryResult = await createInquiryWithBinding({
        name,
        email,
        phone,
        inquiry_type: inquiryType,
        design_id: designId,
        design_name: designName,
        message: fullMessage,
        placement: fullPlacement,
        budget,
      });
      
      if (inquiryResult) {
        console.log('📥 Inquiry stored in D1:', { id: inquiryResult.id, type: inquiryType });
        if (photoCheck.photos.length > 0) {
          const db = getD1Binding();
          const bucket = getPhotoBucket();
          if (db && bucket) {
            photosSaved = await saveInquiryPhotos(db, bucket, inquiryResult.id, photoCheck.photos);
          } else {
            console.warn('⚠️ Photo storage not available - reference photos not stored');
          }
        }
      } else {
        console.warn('⚠️ D1 not available - inquiry not stored (email will still send)');
      }
    } catch (d1Error) {
      // Non-blocking: log error but continue with email
      console.error('⚠️ D1 storage error (continuing with email):', d1Error);
    }

    const contactEmail = process.env.CONTACT_EMAIL || 'jasdeepn4@gmail.com';
    const resendApiKey = process.env.RESEND_API_KEY;

    if (!resendApiKey) {
      console.warn('⚠️  RESEND_API_KEY not configured - email will not be sent');
      console.log('📝 Contact form submission (logging only):', { 
        name, email, message, designId, bookingType, phone, placement, concept, placementSize, budget 
      });
      // Continue to success redirect even without email service
      return NextResponse.redirect(buildRedirectUrl(request, '/contact', { success: 'true' }), 303);
    }

    const resend = new Resend(resendApiKey);
    
    // Build email subject based on booking type
    let subject = `New Contact Form Submission from ${name}`;
    if (designId) {
      subject = `🎨 Flash Booking Request - ${designName ?? `Design #${designId}`} - ${name}`;
    } else if (bookingType === 'custom') {
      subject = `✨ Custom Consultation Request - ${name}`;
    }
    
    // Build email body with conditional fields
    let textBody = `Name: ${name}\nEmail: ${email}\n`;
    if (phone) textBody += `Phone: ${phone}\n`;
    if (designId) textBody += `\n🎨 FLASH DESIGN: ${designName ? `${designName} (#${designId})` : `#${designId}`}\n`;
    if (bookingType) textBody += `Booking Type: ${bookingType}\n`;
    if (placement) textBody += `Placement: ${placement}\n`;
    if (concept) textBody += `\nConcept:\n${concept}\n`;
    if (placementSize) textBody += `Placement & Size: ${placementSize}\n`;
    if (budget) textBody += `Budget Range: ${budget}\n`;
    if (message) textBody += `\nMessage:\n${message}`;
    if (photoCheck.photos.length > 0) {
      textBody += `\n\nReference photos: ${photosSaved} of ${photoCheck.photos.length} saved. View them on the inquiry in the admin inbox.`;
    }
    
    // Everything a visitor typed is escaped before it goes into the HTML email
    const esc = (value: string) =>
      value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    const escLines = (value: string) => esc(value).replace(/\n/g, '<br>');
    const designLabel = designName ? `${designName} (#${designId})` : `#${designId}`;

    let htmlBody = `<h2>${designId ? '🎨 Flash Booking Request' : bookingType === 'custom' ? '✨ Custom Consultation Request' : 'Contact Form Submission'}</h2>`;
    htmlBody += `<p><strong>Name:</strong> ${esc(name)}</p>`;
    htmlBody += `<p><strong>Email:</strong> ${esc(email)}</p>`;
    if (phone) htmlBody += `<p><strong>Phone:</strong> ${esc(phone)}</p>`;
    if (designId) htmlBody += `<p><strong>Flash Design:</strong> ${esc(designLabel)}</p>`;
    if (bookingType) htmlBody += `<p><strong>Booking Type:</strong> ${esc(bookingType)}</p>`;
    if (placement) htmlBody += `<p><strong>Placement:</strong> ${esc(placement)}</p>`;
    if (concept) htmlBody += `<p><strong>Concept:</strong></p><p>${escLines(concept)}</p>`;
    if (placementSize) htmlBody += `<p><strong>Placement & Size:</strong> ${esc(placementSize)}</p>`;
    if (budget) htmlBody += `<p><strong>Budget Range:</strong> ${esc(budget)}</p>`;
    if (photoCheck.photos.length > 0) htmlBody += `<p><strong>Reference photos:</strong> ${photosSaved} of ${photoCheck.photos.length} saved. View them on the inquiry in the admin inbox.</p>`;
    if (message) htmlBody += `<p><strong>${designId ? 'Additional Notes' : bookingType === 'custom' ? 'Reference Ideas' : 'Message'}:</strong></p><p>${escLines(message)}</p>`;

    try {
      const { data, error } = await resend.emails.send({
        from: 'InkPup Contact Form <contact@mail.inkpup.ca>',
        to: [contactEmail],
        replyTo: email,
        subject,
        text: textBody,
        html: htmlBody,
      });

      if (error) {
        console.error('❌ Resend API error:', error);
        throw error;
      }

      console.log('✅ Email sent successfully via Resend:', { 
        id: data?.id, name, email, type: bookingType || 'general', designId 
      });
    } catch (emailError) {
      console.error('❌ Email send error:', emailError);
      console.log('📝 Contact form submission (logging only):', { 
        name, email, message, designId, bookingType 
      });
      // Continue to redirect even if email fails
    }

    // Always redirect with success - the message is logged even if email fails
    return NextResponse.redirect(buildRedirectUrl(request, '/contact', { success: 'true' }), 303);
  } catch (error) {
    console.error('Contact form error:', error);
    return NextResponse.redirect(buildRedirectUrl(request, '/contact', { error: 'true' }), 303);
  }
}
