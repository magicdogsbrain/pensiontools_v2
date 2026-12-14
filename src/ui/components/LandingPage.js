/**
 * Landing Page component
 * Shown to unauthenticated visitors before sign-in.
 * Explains the app's value proposition and encourages account creation.
 */

import { guestHasData } from '../../firebase/FirestoreService.js';
import { GUEST_RULE } from '../../services/GuestMeter.js';
import { LAYOUT } from '../../appLayout.js';
import { CLASSIC_NAME } from '../classicName.js';

/** The quick questions offered here (src/ui/quickQuestions.js QUICK: the same ids and titles). */
export const QUICK_LIST = Object.freeze([
  { id: 'retireIn', title: 'Can I retire in X years?' },
  { id: 'whenStop', title: 'When can I stop?' },
  { id: 'howMuch', title: 'How much do I need?' },
  { id: 'payIn', title: 'How much should I be paying in?' },
  { id: 'lasts', title: 'Will it last from here?' }
]);

let landingPageElement = null;

/**
 * Initialize the landing page
 * @param {HTMLElement} container - Container element
 * @param {Object} callbacks - { onGetStarted, onSignIn, onTryGuest, onLookAround }
 */
export function initLandingPage(container, callbacks) {
  landingPageElement = container;
  renderLandingPage(callbacks);
}

/**
 * Render the landing page content
 */
function renderLandingPage({ onGetStarted, onSignIn, onTryGuest, onLookAround, onQuickQuestion }) {
  if (!landingPageElement) return;
  // A tab that already holds plans made without an account (from a V7 answer, or earlier in the tab): the button carries
  // on with them (index.html → NewPlanFromSeed tryWithoutAccount) and says so — "nothing saved" would read as "gone".
  let tabHolds = false;
  try { tabHolds = guestHasData(); } catch (e) { tabHolds = false; }

  landingPageElement.innerHTML = `
    <div class="landing-page">
      <div class="landing-content">

        <!-- Hero -->
        <div class="landing-hero">
          <h1>${CLASSIC_NAME}</h1>
          <p class="landing-tagline">Plan your retirement with confidence</p>
          <p class="landing-subtitle">Free tools to work out what your retirement will actually cost, stress-test whether your pension can pay for it, and decide where to draw from each month.</p>
        </div>

        <!-- Quick questions (7.16.0): answers in a couple of minutes, no account, no plan made until asked -->
        <div class="landing-section landing-quick" data-testid="landingQuick">
          <h2>Quick questions</h2>
          <p>A few boxes each, an answer in a sentence, and what would change it. No account needed, and no plan is made until you ask for one.</p>
          <div class="landing-quick-list">
            ${QUICK_LIST.map((q) => '<button type="button" class="landing-btn secondary" data-quick="' + q.id + '">' + q.title + '</button>').join('')}
          </div>
          <p class="landing-tools-line" style="margin-top:10px;"><button type="button" class="landing-btn secondary" data-tools="1" data-testid="landingTools">Tools: an annuity quote, a gilt ladder priced, the kinds of investment</button></p>
        </div>

        <!-- The flow in one line -->
        <p class="landing-flow">What will it cost? <span>&#8594;</span> Will the money last? <span>&#8594;</span> What do I draw this month?</p>

        <!-- Tools overview -->
        <div class="landing-tools">
          <div class="landing-tool-card">
            <div class="landing-step-badge">Step 1</div>
            <div class="landing-tool-icon">&#x1F9FE;</div>
            <h3>Budget Planner</h3>
            <p class="landing-tool-question">"What will retirement actually cost?"</p>
            <p>A guided walk-through of your real spending — bills to holidays to the car you'll replace every few years — with typical UK figures when you're unsure. Couples can split who pays what. When you are ready, one button uses it as your plan's spending.</p>
          </div>

          <div class="landing-tool-card">
            <div class="landing-step-badge">Step 2</div>
            <div class="landing-tool-icon">&#x1F4CA;</div>
            <h3>Stress Tester</h3>
            <p class="landing-tool-question">"Can I afford to retire?"</p>
            <p>Run 1,000 simulations using real historical market data. See how your pension holds up under crashes, inflation, and different spending levels.</p>
          </div>

          <div class="landing-tool-card">
            <div class="landing-step-badge">Step 3</div>
            <div class="landing-tool-icon">&#x1F4B7;</div>
            <h3>Monthly Decisions</h3>
            <p class="landing-tool-question">"Which pot could this month's money come from?"</p>
            <p>Each month, see what taking it from shares, bonds or cash does to your tax and your pots.</p>
          </div>
        </div>

        <div class="landing-section">
          <h2>Still saving? There's a tool for that too</h2>
          <p>The <strong>Saving</strong> tab works the same net-first way for the years before you stop:
          when you stop, what you spend, what you pay in and how sure you want to be. Fix the others and
          it works one out, with what would change it most.</p>
        </div>

        <!-- Why use this -->
        <div class="landing-section">
          <h2>What you'll need</h2>
          <p>Just a few basic numbers — your ages, roughly what you spend, and your pension fund values. Everything works in take-home terms: you say what you want in your pocket each month and the tax is handled for you. No gross-salary puzzles, and no sensitive data like account numbers or passwords.</p>
        </div>

        <div class="landing-section">
          <h2>Your data stays private</h2>
          <p>Your settings are stored securely in the cloud (Google Firebase) and only you can access them. Nothing is shared, sold, or visible to anyone else. Sign in from any device to pick up where you left off.</p>
        </div>

        <div class="landing-section">
          <h2>Beta — a work in progress</h2>
          <p>Built and run by Usefulish Ltd, and still changing week to week. Numbers move as the models improve; nothing here is financial advice. If something looks wrong, it may well be.</p>
        </div>
        <div class="landing-feature">
          <h2>Completely free</h2>
          <p>All tools are free to use. No ads, no premium tier, no catch. We built it to help people make better pension decisions.</p>
        </div>

        <!-- CTA -->
        <div class="landing-cta">
          <button class="landing-btn primary" id="landingGetStarted">Get Started — Create Free Account</button>
          <button class="landing-btn secondary" id="landingSignIn">Already have an account? Sign In</button>
          ${tabHolds
            ? '<button class="landing-btn secondary" id="landingTryGuest" title="The plans you made in this browser window without an account are still here until you close it">Carry on with the plans in this window — no account</button>'
            : '<button class="landing-btn secondary" id="landingTryGuest" title="Start your own plan with no account. ' + GUEST_RULE + '">Just try it — no account needed</button>'}
          <button class="landing-btn secondary" id="landingLookAround" title="A finished example plan to look around: £1M, £40,000 a year. It cannot be changed.">Look around an example</button>
          <p class="landing-guest-note">Without an account: ${GUEST_RULE}</p>
        </div>

        <div class="landing-footer">
          <p><a href="${LAYOUT.classic.privacy}" target="_blank" rel="noopener">Privacy Policy</a> &middot; Usefulish Ltd</p>
        </div>

      </div>
    </div>
  `;

  // Attach listeners
  document.getElementById('landingGetStarted').addEventListener('click', onGetStarted);
  document.getElementById('landingSignIn').addEventListener('click', onSignIn);
  const g = document.getElementById('landingTryGuest'); if (g && onTryGuest) g.addEventListener('click', onTryGuest);
  const ex = document.getElementById('landingLookAround'); if (ex && onLookAround) ex.addEventListener('click', onLookAround);
  if (onQuickQuestion) landingPageElement.querySelectorAll('[data-quick]').forEach((b) => b.addEventListener('click', () => onQuickQuestion(b.getAttribute('data-quick'))));
  // Tools (7.23.0, src/ui/toolsUi.js): the planner's Tools page in a dialog, with no plan
  landingPageElement.querySelectorAll('[data-tools]').forEach((b) => b.addEventListener('click', () => { if (typeof window !== 'undefined' && typeof window.openToolsDialog === 'function') window.openToolsDialog(); }));
}

/**
 * Hide the landing page
 */
export function hideLandingPage() {
  if (landingPageElement) {
    landingPageElement.style.display = 'none';
  }
}

/**
 * Show the landing page
 */
export function showLandingPage() {
  if (landingPageElement) {
    landingPageElement.style.display = 'block';
  }
}

/**
 * Get landing page styles
 */
export function getLandingPageStyles() {
  return `
    .landing-page {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: var(--bg);
      z-index: 999;
      overflow-y: auto;
      display: flex;
      justify-content: center;
      padding: 40px 20px;
    }

    .landing-content {
      max-width: 680px;
      width: 100%;
    }


    .landing-quick-list { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
    .landing-quick-list .landing-btn { flex: 1 1 220px; }

    .landing-guest-note {
      font-size: 13px;
      color: var(--text-muted);
      margin: 4px 0 0;
      max-width: 380px;
    }

    .landing-hero {
      text-align: center;
      margin-bottom: 48px;
    }

    .landing-hero h1 {
      font-size: 36px;
      color: var(--primary);
      margin-bottom: 12px;
    }

    .landing-tagline {
      font-size: 20px;
      color: var(--text);
      margin-bottom: 12px;
      font-weight: 500;
    }

    .landing-subtitle {
      font-size: 15px;
      color: var(--text-muted);
      line-height: 1.6;
      max-width: 520px;
      margin: 0 auto;
    }

    .landing-flow {
      text-align: center;
      font-size: 15px;
      color: var(--text-muted);
      margin: 0 0 18px;
    }

    .landing-flow span { color: var(--primary); font-weight: 700; padding: 0 4px; }

    .landing-step-badge {
      display: inline-block;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.5px;
      text-transform: uppercase;
      color: var(--primary);
      border: 1px solid var(--primary);
      border-radius: 999px;
      padding: 2px 10px;
      margin-bottom: 10px;
    }

    .landing-tools {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      gap: 20px;
      margin-bottom: 40px;
    }

    .landing-tool-card {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 12px;
      padding: 24px;
    }

    .landing-tool-icon {
      font-size: 32px;
      margin-bottom: 12px;
    }

    .landing-tool-card h3 {
      font-size: 16px;
      color: var(--primary);
      margin-bottom: 6px;
    }

    .landing-tool-question {
      font-style: italic;
      color: var(--text);
      font-size: 14px;
      margin-bottom: 10px;
    }

    .landing-tool-card p:last-child {
      font-size: 13px;
      color: var(--text-muted);
      line-height: 1.6;
    }

    .landing-section {
      margin-bottom: 28px;
      padding: 0 4px;
    }

    .landing-section h2 {
      font-size: 16px;
      color: var(--text);
      margin-bottom: 8px;
      font-weight: 500;
    }

    .landing-section p {
      font-size: 14px;
      color: var(--text-muted);
      line-height: 1.6;
    }

    .landing-cta {
      text-align: center;
      margin-top: 40px;
      margin-bottom: 40px;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 12px;
    }

    .landing-footer {
      text-align: center;
      margin-bottom: 24px;
      font-size: 13px;
      color: var(--text-muted);
    }

    .landing-footer a {
      color: var(--text-muted);
      text-decoration: underline;
    }

    .landing-btn {
      padding: 16px 32px;
      border: none;
      border-radius: 10px;
      font-size: 15px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s;
      width: 100%;
      max-width: 380px;
    }

    .landing-btn.primary {
      background: linear-gradient(135deg, var(--primary) 0%, #5a9aba 100%);
      color: var(--bg);
    }

    .landing-btn.primary:hover {
      opacity: 0.9;
    }

    .landing-btn.secondary {
      background: transparent;
      color: var(--text-muted);
      border: 1px solid var(--border);
    }

    .landing-btn.secondary:hover {
      color: var(--text);
      border-color: var(--text-muted);
    }

    @media (max-width: 600px) {
      .landing-page {
        padding: 24px 16px;
      }

      .landing-hero h1 {
        font-size: 28px;
      }

      .landing-tagline {
        font-size: 17px;
      }

      .landing-tools {
        grid-template-columns: 1fr;
      }
    }
  `;
}
