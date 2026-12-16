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
          <p className="muted text-sm">Template for the project. Review with a qualified person before public launch, including obligations under India’s Digital Personal Data Protection Act, 2023.</p>
          <H>What we collect</H>
          <ul className="list-disc pl-6"><li>Account: name, email, password hash (bcrypt), optional Google ID</li><li>Locations you choose to save; GPS only on request</li><li>Preferences, favorites, alerts, search history (can be turned off and cleared)</li><li>Expenses you enter or import into Meal Lens</li><li>Security logs (IP, user agent) for abuse prevention</li></ul>
          <H>What we never collect</H>
          <p>Delivery-app passwords, OTPs, payment card numbers or private tokens. We don’t track location in the background and don’t sell personal data.</p>
          <H>AI assistant</H>
          <p>Messages you send to Scout, and the area name of your delivery location, are sent to Google Gemini to write the reply. MealScout uses Gemini’s free service, so Google may use these chats to improve its products and human reviewers may read them. We don’t send your name, email or account details; please don’t type personal or sensitive information. The assistant is for people aged 18 or over and is not offered in the European Economic Area, Switzerland or the United Kingdom. Saved chats are deleted after 90 days without activity, or whenever you delete them.</p>
          <H>Your controls</H>
          <p>Export your data, clear history, disable personalisation, delete saved addresses, or delete your account at any time from your Profile.</p>
          <H>Retention</H>
          <p>Sessions expire automatically (TTL). Deleted accounts are removed with their personal records immediately; aggregated anonymous search counts may remain.</p>
        </Page>
      );
    case 'terms':
      return (
        <Page title="Terms of use">
          <p className="muted text-sm">Project template; not legal advice.</p>
          <p>MealScout provides comparisons for information only. Prices, fees, coupons, ratings, delivery times and availability may differ on the platform at checkout. Always verify before ordering. Don’t misuse the service (scraping, abuse, attempts to bypass security). MealScout is not affiliated with Swiggy, Zomato, EatClub, EatSure or Toing; trademarks belong to their owners.</p>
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
