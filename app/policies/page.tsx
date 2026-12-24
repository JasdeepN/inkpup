import Link from 'next/link';
import { createPageMetadata } from '../../lib/site-metadata';

export async function generateMetadata() {
  return createPageMetadata({
    title: 'Booking Policies & FAQ — InkPup Tattoos',
    description:
      'How booking works at InkPup Tattoos: inquiries, deposits, rescheduling, touch-ups, age and ID, and aftercare.',
  });
}

// DRAFT: wording comes from the studio's own email templates. The owner should confirm
// the deposit amount, the cancellation window and the touch-up period before go-live.
const FAQ: Array<{ q: string; a: React.ReactNode }> = [
  {
    q: 'How do I book?',
    a: (
      <>
        Send a request through the <Link href="/contact">contact form</Link>, for a{' '}
        <Link href="/flash">flash design</Link> or a <Link href="/custom-design">custom piece</Link>. I&apos;ll get
        back to you to talk through the idea, size and placement. Once we&apos;ve settled on the details, I&apos;ll
        offer you appointment times. You don&apos;t pick a slot online.
      </>
    ),
  },
  {
    q: 'How much will it cost?',
    a: (
      <>
        It depends on size, detail, colour and placement. The <Link href="/pricing">price estimator</Link> gives a
        rough range, and I&apos;ll give you a quote once I&apos;ve seen your idea.
      </>
    ),
  },
  {
    q: 'Do I need a deposit?',
    a: 'Yes. A deposit holds your appointment, and it comes off the final price of your tattoo. I\u2019ll send the amount and how to pay once we\u2019ve agreed on the design and time.',
  },
  {
    q: 'What if I need to reschedule or cancel?',
    a: 'With at least 48 hours\u2019 notice, your deposit moves to your new date. With less than 48 hours\u2019 notice, or if you don\u2019t show up, the deposit is kept.',
  },
  {
    q: 'Are touch-ups included?',
    a: 'Touch-ups are free within 3 months of your session. Book them ahead like any other appointment.',
  },
  {
    q: 'Is there an age requirement?',
    a: 'You must be 18 or older, and bring valid photo ID to your appointment.',
  },
  {
    q: 'Where is the studio?',
    a: 'The studio is by appointment only. I\u2019ll send you the exact address 24 hours before your appointment.',
  },
  {
    q: 'What should I bring?',
    a: 'Valid ID, and snacks or a drink for sessions over 2 hours. Please arrive 10 to 15 minutes early.',
  },
];

const AFTERCARE = [
  { title: 'First 24 hours', items: ['Leave the bandage on for 2 to 4 hours.', 'Wash gently with unscented soap.', 'Pat it dry. Don\u2019t rub.'] },
  {
    title: 'Days 1 to 14',
    items: [
      'Apply a thin layer of unscented lotion 2 to 3 times a day.',
      'Don\u2019t scratch or pick at scabs.',
      'Avoid swimming, hot tubs and direct sun.',
    ],
  },
  { title: 'Healing time', items: ['The surface heals in 2 to 3 weeks.', 'Full healing takes 4 to 6 weeks.'] },
];

export default function PoliciesPage() {
  return (
    <section className="container max-w-3xl mx-auto space-y-10 py-8 policies-page">
      <header className="space-y-3">
        <h1 className="text-4xl font-bold">Booking Policies &amp; FAQ</h1>
        <p className="text-muted text-lg">
          Everything to know before you book, in one place. Questions? Ask in your booking request or DM me on Instagram.
        </p>
      </header>

      <div className="space-y-3" id="faq">
        {FAQ.map(({ q, a }) => (
          <details key={q} className="glass-panel p-5 policies-page__item">
            <summary className="font-semibold cursor-pointer">{q}</summary>
            <div className="text-muted mt-2 leading-relaxed">{a}</div>
          </details>
        ))}
      </div>

      <div className="space-y-4" id="aftercare">
        <h2 className="text-2xl font-semibold">Aftercare</h2>
        <div className="grid gap-4 sm:grid-cols-3">
          {AFTERCARE.map(({ title, items }) => (
            <div key={title} className="glass-panel p-5">
              <h3 className="font-semibold mb-2">{title}</h3>
              <ul className="list-disc pl-5 space-y-1 text-muted text-sm">
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <p>
        <Link href="/contact" className="btn btn--primary">
          Send a booking request
        </Link>
      </p>
    </section>
  );
}
