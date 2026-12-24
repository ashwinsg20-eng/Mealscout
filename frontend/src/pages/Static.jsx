import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Puzzle, ShieldCheck, Globe } from 'lucide-react';
import { api, errMsg } from '../services/api.js';
import { Notice } from '../components/ui.jsx';

const Page = ({ title, children }) => (
  <div className="container-wide grid grid-cols-[minmax(0,1fr)] gap-x-16 gap-y-6 pb-24 pt-8 sm:pt-14 lg:grid-cols-[1fr_1.6fr]">
    <h1 className="text-[2.8rem] leading-[1.02] text-ms-ink sm:text-6xl lg:sticky lg:top-28 lg:self-start xl:text-7xl">{title}</h1>
    <div className="max-w-[68ch] space-y-4 text-base leading-relaxed text-ms-ink sm:text-[17px]">{children}</div>
  </div>
);
const H = ({ children }) => <h2 className="pt-6 text-3xl text-ms-ink">{children}</h2>;

function Contact() {
  const [f, setF] = useState({ kind: 'accuracy', message: '' });
  const [msg, setMsg] = useState(null);
  const send = async (e) => {
    e.preventDefault();
    try {
      await api.post('/feedback', f);
      setMsg({ tone: 'ok', text: 'Thanks! Your feedback was recorded.' });
      setF({ ...f, message: '' });
    } catch (err) {
      setMsg({ tone: 'error', text: errMsg(err) });
    }
  };
  return (
    <Page title="Contact and feedback">
      <p>Spotted a wrong price, a bad match or a bug? Tell us. Please don’t include passwords, OTPs or payment details.</p>
      <form onSubmit={send} className="card space-y-4 p-5 sm:p-8">
        <select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} aria-label="Feedback type">
          <option value="accuracy">Price / data accuracy</option>
          <option value="bug">Bug</option>
          <option value="idea">Idea</option>
          <option value="other">Other</option>
        </select>
        <textarea className="input min-h-[120px]" maxLength={1000} required value={f.message} onChange={(e) => setF({ ...f, message: e.target.value })} aria-label="Message" />
        {msg && <Notice tone={msg.tone}>{msg.text}</Notice>}
        <button className="btn-primary min-h-[48px] px-8">Send</button>
      </form>
    </Page>
  );
}

export default function Static({ page }) {
  switch (page) {
    case 'extension':
      return (
        <Page title="MealScout browser extension">
          <div className="card flex items-start gap-4 p-6"><Puzzle className="h-9 w-9 shrink-0 text-ms-accent" strokeWidth={1.5} aria-hidden /><p>Open a dish or restaurant page on a supported delivery website, click the MealScout icon, and compare that food across all five platforms, with the full bill, coupons, history and alerts.</p></div>
          <H>Features</H>
          <ul className="list-disc space-y-1 pl-6"><li>One-click compare from the current page (reads only the visible dish / restaurant name, on your click)</li><li>Coupon finder, price history and watch-price</li><li>AI alternatives and an “Open MealScout” deep link</li><li>Manual search and link-sharing fallback when a page isn’t recognised</li></ul>
          <H>Install (developer mode)</H>
          <ol className="list-decimal space-y-1 pl-6"><li>Open <code>chrome://extensions</code> (or <code>edge://extensions</code>)</li><li>Turn on <strong>Developer mode</strong></li><li>Click <strong>Load unpacked</strong> and select the <code>extension/</code> folder of this project</li><li>Pin MealScout and open its options to set the API URL if it isn’t <code>http://localhost:5000</code></li></ol>
          <H>Compatibility</H>
          <p className="flex items-center gap-2"><Globe className="h-4 w-4" /> Chrome & Edge (Manifest V3). The extension cannot read native mobile apps; on phones, use the PWA and “Share → MealScout”.</p>
          <H>Privacy</H>
          <p className="flex items-start gap-2"><ShieldCheck className="mt-1 h-4 w-4 shrink-0 text-leaf dark:text-sage" /> Permissions are limited to <code>activeTab</code>, <code>scripting</code> and <code>storage</code>. It never reads passwords, OTPs, payment details or cookies of delivery sites, never edits your cart or places orders, and never swaps affiliate links.</p>
        </Page>
      );
    case 'about':
      return (
        <Page title="About MealScout">
          <p><strong>MealScout</strong> is an AI-powered food price comparison and savings platform: <em>One Search. Five Platforms. Smarter Food Savings.</em> It does for food delivery what price-comparison tools do for online shopping.</p>
          <H>How it works</H>
          <ol className="list-decimal space-y-2 pl-6">
            <li><strong>Location</strong>: GPS (with permission) or locality / PIN. We find nearby outlets with geospatial queries and the Haversine distance, and estimate serviceability (nearby ≠ guaranteed delivery).</li>
            <li><strong>Matching</strong>: names are normalised, then compared with fuzzy matching (RapidFuzz) and sentence embeddings (cosine similarity). Attribute rules make sure veg/non-veg, half/full and single/combo are never treated as identical.</li>
            <li><strong>Final bill</strong>: item total + delivery + platform + packaging + taxes + small-order + other − eligible discount, in integer paise. Unknown charges make a bill “estimated”.</li>
            <li><strong>Coupons</strong>: every coupon’s eligibility (expiry, minimum, caps, first order, membership, payment) is checked and the bill is recomputed to find the lowest total.</li>
            <li><strong>Ranking</strong>: score = 50% price + 25% rating + 25% delivery time (you can change the weights), with an explanation for the recommendation.</li>
          </ol>
          <H>Data sources</H>
          <p>No delivery platform currently offers an open price feed for comparison apps. MealScout uses admin-curated and licensed observations and authorised partner integrations where approved, and shows each price’s source and collection time. See the <Link to="/disclaimer" className="underline">disclaimer</Link>.</p>
        </Page>
      );
    case 'faq':
      return (
        <Page title="FAQ">
          {[
            ['Are these live prices?', 'Each price shows its source and when it was collected. Live data appears only from authorised integrations; other prices can differ from the app at checkout.'],
            ['Why is a bill marked “estimated”?', 'At least one charge (e.g. packaging or delivery) is unknown for that listing. We never treat unknown as ₹0, and estimated bills are never labelled “cheapest”.'],
            ['Can MealScout apply coupons or order for me?', 'No. MealScout shows the best code and its conditions; you copy it and order on the official platform.'],
            ['Why are two outlets of the same brand listed separately?', 'Different kitchens can have different prices and quality. Same outlet across platforms = exact match; another outlet = equivalent.'],
            ['Do you track my location?', 'Only when you click “Use my current location”. Manual entry always works.'],
            ['How do I delete my data?', 'Open your Profile and go to “Privacy and data”. You can download everything or delete your account there.'],
          ].map(([q, a]) => (
            <details key={q} className="!mt-0 border-b border-ms-border"><summary className="min-h-[56px] cursor-pointer py-4 text-lg font-semibold">{q}</summary><p className="pb-5 text-ms-slate">{a}</p></details>
          ))}
        </Page>
      );
    case 'privacy':
      return (
        <Page title="Privacy policy">
          <p className="muted text-sm">Last updated 24 December 2026. MealScout is an independent student project (Computer Engineering, AI). Questions or requests: use the <Link to="/contact" className="underline">contact form</Link>.</p>
          <H>Who this covers</H>
          <p>This policy explains what MealScout (mealscout-seven.vercel.app) collects, why, where it is stored and what you can do about it. You can search, compare prices, scan a bill and plan meals without an account; the account features below are optional.</p>
          <H>What we collect</H>
          <ul className="list-disc pl-6">
            <li><strong>Account:</strong> your name and email address, and a password hash (bcrypt) if you register with a password. We never store the password itself.</li>
            <li><strong>Security:</strong> for each signed-in session, the browser’s user agent and IP address and when it was last used, so you can see and end your sessions; a count of failed sign-ins; and, if you turn on two-factor authentication, its secret, stored encrypted.</li>
            <li><strong>What you choose to save:</strong> delivery locations, taste preferences, favourites, price alerts, group-planner sessions, saved bill-scan results, Meal Lens expenses and budgets, and search history (which you can turn off and clear).</li>
            <li><strong>Feedback</strong> you send through the contact form.</li>
            <li><strong>Location:</strong> only the area you type or pick. Your device’s GPS is read once, and only when you tap “use my location”; we never track location in the background.</li>
          </ul>
          <H>Signing in with Google</H>
          <p>If you choose “Continue with Google”, Google sends MealScout a signed sign-in token. From it we use only your Google account ID, your email address (and that Google has verified it) and your name, to create or find your MealScout account and sign you in. We do not receive your Google password, and we do not access your Gmail, contacts, Drive, calendar or any other Google data. We do not sell Google user data, use it for advertising, or share it with anyone except as needed to run the service described here. MealScout’s use of information received from Google APIs follows the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer" className="underline">Google API Services User Data Policy</a>, including its Limited Use requirements. You can unlink Google by deleting your MealScout account; you can also remove MealScout’s access at any time in your Google Account under Security → Third-party connections.</p>
          <H>Bill scanner</H>
          <p>A bill photo you upload is sent to our text-recognition (OCR) service to read the dish names and amounts, then discarded: the image is not stored. We hide email addresses, phone numbers, PIN codes, order IDs and card digits in the text we read. If you are signed in and save a scan, we keep only the restaurant, dishes, amounts and the comparison result, up to your latest 50 scans, and you can delete them at any time.</p>
          <H>AI assistant</H>
          <p>Messages you send to Scout, and the area name of your delivery location, are sent to Google Gemini to write the reply. MealScout uses Gemini’s free service, so Google may use these chats to improve its products and human reviewers may read them. We don’t send your name, email or account details; please don’t type personal or sensitive information. The assistant is for people aged 18 or over and is not offered in the European Economic Area, Switzerland or the United Kingdom. Saved chats are deleted after 90 days without activity, or whenever you delete them.</p>
          <H>Food prices are simulated</H>
          <p>Prices, fees, coupons, ratings and delivery times shown in this deployment are demonstration (simulated) data, labelled as such. MealScout does not connect to your Swiggy, Zomato, EatClub, EatSure or Toing account, and does not collect delivery-app passwords, OTPs, payment card numbers or private tokens.</p>
          <H>Cookies and browser storage</H>
          <p>We use only cookies that the service needs: secure, HTTP-only sign-in cookies (a 15-minute access cookie and a refresh cookie that lasts one day, or 30 days if you choose “remember me”), a security (CSRF) cookie, a short-lived cookie during email verification, and an anonymous ID that lets guests use the assistant. Your browser also keeps your theme, chosen area, recent searches and cart on your device. There are no advertising or analytics trackers.</p>
          <H>Where data is stored and who processes it</H>
          <ul className="list-disc pl-6">
            <li><strong>Vercel</strong> hosts the website and its servers (functions run in Mumbai, India).</li>
            <li><strong>MongoDB Atlas</strong> stores the database, in Mumbai, India.</li>
            <li><strong>Google</strong>: Google Sign-In (if you use it), Gemini for the assistant, and Gmail to send account emails (verification, password reset and price alerts you set up).</li>
            <li>Recipe videos open on <strong>YouTube</strong>, and “order” links open the delivery platform’s own website; their own privacy policies apply there.</li>
          </ul>
          <p>Data is encrypted in transit (HTTPS). We do not sell or rent personal data.</p>
          <H>Retention</H>
          <p>Sessions end when they expire or when you sign out; verification links work for 24 hours and password-reset links for 30 minutes. Saved items stay until you delete them or your account. Deleting your account removes it and its personal records immediately; anonymous aggregate search counts may remain.</p>
          <H>Your controls and rights</H>
          <p>From your <Link to="/profile" className="underline">Profile</Link> you can download all your data, clear history, turn off personalisation, delete saved addresses and delete your account. You can also ask us, through the contact form, to access, correct or erase your data, in line with India’s Digital Personal Data Protection Act, 2023.</p>
          <H>Children</H>
          <p>MealScout is not directed at children under 13. The AI assistant is for people aged 18 or over.</p>
          <H>Changes</H>
          <p>If this policy changes, we will update this page and the date at the top.</p>
        </Page>
      );
    case 'terms':
      return (
        <Page title="Terms of use">
          <p className="muted text-sm">Last updated 24 December 2026. By using MealScout you agree to these terms; if you don’t agree, please don’t use the service.</p>
          <H>What MealScout is</H>
          <p>MealScout is a free, independent student project that compares food prices, fees and offers, scans food bills and helps plan meals. It is provided for information only.</p>
          <H>Prices are simulated</H>
          <p>Prices, fees, coupons, ratings, delivery times and availability shown in this deployment are demonstration (simulated) data, labelled as such, and are not live quotes from any platform. Coupons are conditional and not guaranteed. Always check the price on the platform before you order. See the <Link to="/disclaimer" className="underline">accuracy disclaimer</Link>.</p>
          <H>Not affiliated</H>
          <p>MealScout is not affiliated with, endorsed by or sponsored by Swiggy, Zomato, EatClub, EatSure or Toing. Their names and trademarks belong to their owners. Orders, payments, deliveries and refunds are between you and the platform or restaurant; MealScout takes no orders or payments.</p>
          <H>Your account</H>
          <p>Give accurate details, keep your password safe and tell us if you think your account has been misused. You can sign in with Google; doing so is also subject to Google’s terms. You can delete your account at any time from your Profile.</p>
          <H>Acceptable use</H>
          <p>Don’t misuse the service: no scraping or automated bulk access, no attempts to bypass security or rate limits, no uploading of malicious files or content that isn’t yours to share, and no use that breaks the law or harms others. We may suspend accounts that do.</p>
          <H>AI and bill scanning</H>
          <p>The assistant’s answers and the bill scanner’s readings are generated automatically and can be wrong. Check important details yourself, and don’t share personal or sensitive information in chats. Health scores and nutrition figures are estimates, not medical advice.</p>
          <H>Privacy</H>
          <p>How we handle your data is explained in the <Link to="/privacy" className="underline">privacy policy</Link>.</p>
          <H>No warranty; limits</H>
          <p>The service is provided “as is”, without warranties, and may change, pause or stop at any time. To the extent the law allows, MealScout is not liable for losses arising from its use, including decisions made on the basis of the prices or information shown.</p>
          <H>Changes and law</H>
          <p>We may update these terms; the date at the top shows the latest version. These terms are governed by the laws of India. Questions: use the <Link to="/contact" className="underline">contact form</Link>.</p>
        </Page>
      );
    case 'disclaimer':
      return (
        <Page title="Accuracy and affiliation">
          <p>Each price shows whether it is live, licensed, curated or user-provided, with its collection time. Delivery time and serviceability are estimates unless confirmed by a platform. Coupons are conditional and not guaranteed. MealScout is an independent project and is not affiliated with, endorsed by or sponsored by any delivery platform.</p>
        </Page>
      );
    case 'contact':
      return <Contact />;
    default:
      return (
        <Page title="Page not found">
          <p>That page doesn’t exist, or it has moved.</p>
          <p className="flex flex-wrap gap-2 pt-2"><Link to="/" className="btn-primary min-h-[48px]">Go home</Link><Link to="/deals?tab=discover" className="btn-outline min-h-[48px]">Browse dishes</Link></p>
        </Page>
      );
  }
}
