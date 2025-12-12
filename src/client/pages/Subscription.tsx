import { Link } from "react-router-dom";

export function Subscription() {
  return (
    <div className="container mx-auto px-4 py-8">
      <div className="text-center mb-12">
        <h1 className="text-4xl font-bold mb-4">Choose Your Plan</h1>
        <p className="text-base-content/70 max-w-2xl mx-auto">
          Unlock premium features to create more stunning GitHub profile cards.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto">
        {/* Free Plan */}
        <div className="card bg-base-200 border border-base-300">
          <div className="card-body">
            <h2 className="card-title text-2xl">Free</h2>
            <p className="text-4xl font-bold mt-4">$0<span className="text-base font-normal text-base-content/70">/month</span></p>

            <ul className="mt-6 space-y-3">
              <li className="flex items-center gap-2">
                <span className="text-success">✓</span>
                <span>3 Card Templates</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-success">✓</span>
                <span>Basic GitHub Stats</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-success">✓</span>
                <span>PNG Export</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-base-content/40">×</span>
                <span className="text-base-content/40">AI Description</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-base-content/40">×</span>
                <span className="text-base-content/40">Custom Background</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="text-base-content/40">×</span>
                <span className="text-base-content/40">Priority Support</span>
              </li>
            </ul>

            <div className="card-actions justify-center mt-8">
              <Link to="/git-card" className="btn btn-outline btn-block">
                Current Plan
              </Link>
            </div>
          </div>
        </div>

        {/* Pro Plan */}
        <div className="card bg-primary text-primary-content border-2 border-primary">
          <div className="card-body">
            <div className="flex justify-between items-center">
              <h2 className="card-title text-2xl">Pro</h2>
              <span className="badge badge-secondary">Popular</span>
            </div>
            <p className="text-4xl font-bold mt-4">$9<span className="text-base font-normal opacity-70">/month</span></p>

            <ul className="mt-6 space-y-3">
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>All Card Templates</span>
              </li>
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>Advanced GitHub Analytics</span>
              </li>
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>PNG & SVG Export</span>
              </li>
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>AI-Powered Description</span>
              </li>
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>Custom Backgrounds</span>
              </li>
              <li className="flex items-center gap-2">
                <span>✓</span>
                <span>Priority Support</span>
              </li>
            </ul>

            <div className="card-actions justify-center mt-8">
              <button className="btn btn-secondary btn-block">
                Upgrade Now
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* FAQ Section */}
      <div className="mt-16 max-w-2xl mx-auto">
        <h2 className="text-2xl font-bold text-center mb-8">Frequently Asked Questions</h2>

        <div className="space-y-4">
          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" defaultChecked />
            <div className="collapse-title font-medium">
              Can I cancel anytime?
            </div>
            <div className="collapse-content">
              <p>Yes, you can cancel your subscription at any time. Your Pro features will remain active until the end of your billing period.</p>
            </div>
          </div>

          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" />
            <div className="collapse-title font-medium">
              What payment methods do you accept?
            </div>
            <div className="collapse-content">
              <p>We accept all major credit cards through Stripe, including Visa, Mastercard, and American Express.</p>
            </div>
          </div>

          <div className="collapse collapse-arrow bg-base-200">
            <input type="radio" name="faq" />
            <div className="collapse-title font-medium">
              Is there a refund policy?
            </div>
            <div className="collapse-content">
              <p>Yes, we offer a 7-day money-back guarantee. If you're not satisfied, contact us for a full refund.</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
