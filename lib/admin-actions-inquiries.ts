'use server';

import { assertAdminSession } from './admin-session';

import { revalidatePath } from 'next/cache';
import { getD1Binding } from './db/d1';
import {
  getInquiries,
  getInquiryById,
  updateInquiryStatus,
  updateInquiryNotes,
  updateInquiryAppointment,
  deleteInquiry,
  getUnreadCount,
} from './db/inquiries';
import { getTemplates, getTemplateById } from './db/email-templates';
import { createInquiryEmail, getEmailsByInquiryId } from './db/inquiry-emails';
import {
  InquiryStatusSchema,
  renderTemplate,
  type InquiryStatus,
  type Inquiry,
  type InquiryEmail,
  type EmailTemplate,
} from './schemas/inquiry';
import { Resend } from 'resend';
import { listInquiryPhotos, deleteInquiryPhotoFiles, getPhotoBucket } from './inquiry-photos';

// ============================================
// Types
// ============================================

export type ActionState = {
  error?: string;
  success?: string;
  fieldErrors?: Record<string, string[]>;
} | null;

export type InquiryWithEmails = Inquiry & {
  emails: InquiryEmail[];
};

// ============================================
// Read Actions
// ============================================

/**
 * Get all inquiries with optional status filter
 */
export async function getInquiriesAction(
  status?: InquiryStatus | 'all'
): Promise<{ inquiries: Inquiry[]; error?: string }> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) {
    return { inquiries: [], error: 'Database not available' };
  }

  const inquiries = await getInquiries(db, status);
  return { inquiries };
}

/**
 * Get a single inquiry with its email history
 */
export async function getInquiryAction(
  id: number
): Promise<{ inquiry: InquiryWithEmails | null; error?: string }> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) {
    return { inquiry: null, error: 'Database not available' };
  }

  const inquiry = await getInquiryById(db, id);
  if (!inquiry) {
    return { inquiry: null, error: 'Inquiry not found' };
  }

  const emails = await getEmailsByInquiryId(db, id);
  return { inquiry: { ...inquiry, emails } };
}

/**
 * Get unread inquiry count for badge
 */
export async function getUnreadCountAction(): Promise<number> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) return 0;
  return getUnreadCount(db);
}

/**
 * Get all templates for reply dropdown
 */
export async function getTemplatesForReplyAction(): Promise<EmailTemplate[]> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) return [];
  return getTemplates(db);
}

// ============================================
// Update Actions
// ============================================

/**
 * Update inquiry status
 */
export async function updateInquiryStatusAction(
  id: number,
  status: InquiryStatus
): Promise<ActionState> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) {
    return { error: 'Database not available' };
  }

  // Validate status
  const parsed = InquiryStatusSchema.safeParse(status);
  if (!parsed.success) {
    return { error: 'Invalid status' };
  }

  const success = await updateInquiryStatus(db, id, parsed.data);
  if (!success) {
    return { error: 'Failed to update status' };
  }

  revalidatePath('/dashboard/inquiries');
  return { success: 'Status updated' };
}

/**
 * Update inquiry notes
 */
export async function updateInquiryNotesAction(
  id: number,
  notes: string
): Promise<ActionState> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) {
    return { error: 'Database not available' };
  }

  const success = await updateInquiryNotes(db, id, notes);
  if (!success) {
    return { error: 'Failed to update notes' };
  }

  revalidatePath('/dashboard/inquiries');
  return { success: 'Notes updated' };
}

/**
 * Save the appointment time agreed with the client (or clear it with an empty value).
 * Expects a local date-time from an <input type="datetime-local">: YYYY-MM-DDTHH:mm.
 */
export async function updateInquiryAppointmentAction(
  id: number,
  appointmentAt: string
): Promise<ActionState> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) {
    return { error: 'Database not available' };
  }

  const value = appointmentAt.trim();
  if (value && !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) {
    return { error: 'Pick a date and time' };
  }

  const success = await updateInquiryAppointment(db, id, value || null);
  if (!success) {
    return { error: 'Failed to save the appointment' };
  }

  revalidatePath('/dashboard/inquiries');
  return { success: value ? 'Appointment saved' : 'Appointment cleared' };
}

/**
 * List the reference photos a client attached. Returns ids only; the images
 * themselves are served by the admin-only /api/admin/inquiry-photo/<id> route.
 */
export async function getInquiryPhotosAction(
  inquiryId: number
): Promise<Array<{ id: number; content_type: string; size: number }>> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) return [];
  const photos = await listInquiryPhotos(db, inquiryId);
  return photos.map(({ id, content_type, size }) => ({ id, content_type, size }));
}

/**
 * Delete an inquiry
 */
export async function deleteInquiryAction(id: number): Promise<ActionState> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) {
    return { error: 'Database not available' };
  }

  // Remove the client's reference photos from storage along with the inquiry
  const bucket = getPhotoBucket();
  if (bucket) await deleteInquiryPhotoFiles(db, bucket, id);

  const success = await deleteInquiry(db, id);
  if (!success) {
    return { error: 'Failed to delete inquiry' };
  }

  revalidatePath('/dashboard/inquiries');
  return { success: 'Inquiry deleted' };
}

// ============================================
// Reply Actions
// ============================================

/**
 * Send a reply email to an inquiry
 */
export async function sendReplyAction(
  inquiryId: number,
  templateId: number | null,
  subject: string,
  body: string,
  variables?: Record<string, string>
): Promise<ActionState> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) {
    return { error: 'Database not available' };
  }

  // Get the inquiry
  const inquiry = await getInquiryById(db, inquiryId);
  if (!inquiry) {
    return { error: 'Inquiry not found' };
  }

  // Render template variables
  const inquiryVars: Record<string, string> = {
    name: inquiry.name,
    email: inquiry.email,
    design: inquiry.design_name || inquiry.design_id || 'your design',
    ...variables,
  };

  const renderedSubject = renderTemplate(subject, inquiryVars);
  const renderedBody = renderTemplate(body, inquiryVars);

  // Send email via Resend
  const resendApiKey = process.env.RESEND_API_KEY;
  if (!resendApiKey) {
    return { error: 'Email service not configured' };
  }

  try {
    const resend = new Resend(resendApiKey);
    const { error: sendError } = await resend.emails.send({
      from: 'InkPup <contact@mail.inkpup.ca>',
      to: [inquiry.email],
      subject: renderedSubject,
      text: renderedBody,
    });

    if (sendError) {
      console.error('❌ Resend error:', sendError);
      return { error: 'Failed to send email' };
    }

    // Log the sent email (outbound from admin)
    await createInquiryEmail(db, {
      inquiry_id: inquiryId,
      template_id: templateId,
      subject: renderedSubject,
      body: renderedBody,
      direction: 'outbound',
    });

    // Update inquiry status to replied
    await updateInquiryStatus(db, inquiryId, 'replied');

    console.log('✅ Reply sent to:', inquiry.email);
    revalidatePath('/dashboard/inquiries');
    return { success: 'Reply sent successfully' };
  } catch (error) {
    console.error('❌ Send reply error:', error);
    return { error: 'Failed to send email' };
  }
}

/**
 * Send a reply using a template
 */
export async function sendTemplateReplyAction(
  inquiryId: number,
  templateId: number,
  customVariables?: Record<string, string>
): Promise<ActionState> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) {
    return { error: 'Database not available' };
  }

  // Get the template
  const template = await getTemplateById(db, templateId);
  if (!template) {
    return { error: 'Template not found' };
  }

  return sendReplyAction(
    inquiryId,
    templateId,
    template.subject,
    template.body,
    customVariables
  );
}

// ============================================
// Customer Linking Actions
// ============================================

import { linkInquiryToCustomer } from './db/inquiries';
import { getOrCreateCustomer, getCustomerById } from './db/customers';
import type { Customer } from './schemas/customer';

/**
 * Create a customer from inquiry details and link them
 */
export async function createCustomerFromInquiryAction(
  inquiryId: number
): Promise<{ customer: Customer | null; error?: string }> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) {
    return { customer: null, error: 'Database not available' };
  }

  // Get the inquiry
  const inquiry = await getInquiryById(db, inquiryId);
  if (!inquiry) {
    return { customer: null, error: 'Inquiry not found' };
  }

  // Check if already linked to a customer
  if (inquiry.customer_id) {
    const existing = await getCustomerById(inquiry.customer_id, db);
    if (existing) {
      return { customer: existing, error: 'Inquiry already linked to a customer' };
    }
  }

  // Create or get existing customer (copy notes from inquiry)
  const customer = await getOrCreateCustomer(
    inquiry.email,
    inquiry.name,
    inquiry.phone,
    inquiry.notes,
    db
  );

  if (!customer) {
    return { customer: null, error: 'Failed to create customer' };
  }

  // Link inquiry to customer (also sets status to customer_created)
  const linked = await linkInquiryToCustomer(db, inquiryId, customer.id);
  if (!linked) {
    return { customer: null, error: 'Failed to link inquiry to customer' };
  }

  revalidatePath('/dashboard/inquiries');
  revalidatePath(`/dashboard/inquiries/${inquiryId}`);
  revalidatePath('/dashboard/customers');

  return { customer };
}

/**
 * Get customer linked to an inquiry
 */
export async function getCustomerForInquiryAction(
  inquiryId: number
): Promise<{ customer: Customer | null; error?: string }> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) {
    return { customer: null, error: 'Database not available' };
  }

  const inquiry = await getInquiryById(db, inquiryId);
  if (!inquiry || !inquiry.customer_id) {
    return { customer: null };
  }

  const customer = await getCustomerById(inquiry.customer_id, db);
  return { customer };
}

/**
 * Save unified notes - saves to customer if linked, otherwise to inquiry
 */
export async function saveUnifiedNotesAction(
  inquiryId: number,
  notes: string
): Promise<ActionState> {
  await assertAdminSession();
  const db = getD1Binding();
  if (!db) {
    return { error: 'Database not available' };
  }

  // Get inquiry to check if linked to customer
  const inquiry = await getInquiryById(db, inquiryId);
  if (!inquiry) {
    return { error: 'Inquiry not found' };
  }

  if (inquiry.customer_id) {
    // Save to customer (unified notes)
    const { updateCustomer } = await import('./db/customers');
    const customer = await updateCustomer(inquiry.customer_id, { notes }, db);
    if (!customer) {
      return { error: 'Failed to save notes' };
    }
    revalidatePath(`/dashboard/customers/${inquiry.customer_id}`);
  } else {
    // Save to inquiry (no customer linked yet)
    const success = await updateInquiryNotes(db, inquiryId, notes);
    if (!success) {
      return { error: 'Failed to save notes' };
    }
  }

  revalidatePath(`/dashboard/inquiries/${inquiryId}`);
  return { success: 'Notes saved' };
}
