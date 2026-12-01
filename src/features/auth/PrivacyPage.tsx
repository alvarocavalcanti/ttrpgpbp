import { Link } from 'react-router-dom'
import { env } from '../../env'
import { DataControllerLine } from './DataController'
import { Seo } from '../../components/Seo'

export function PrivacyPage() {
  return (
    <div className="max-w-3xl mx-auto py-8 px-4 sm:px-6 lg:px-8">
      <Seo path="/privacy" />
      <Link to="/" replace className="inline-flex min-h-11 items-center text-sm text-gray-500 dark:text-gray-400 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors mb-6">
        <svg className="w-4 h-4 mr-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 19l-7-7m0 0l7-7m-7 7h18" />
        </svg>
        Back
      </Link>

      <h1 className="text-3xl font-bold text-gray-900 dark:text-gray-100 mb-6">Privacy Policy</h1>

      <div className="bg-white dark:bg-gray-800 shadow rounded-lg p-6 sm:p-8 space-y-8 text-sm text-gray-700 dark:text-gray-300 leading-relaxed">
        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">What we collect</h2>
          <p>
            Role by Post lets you sign in with Google Sign-In (OAuth) or with a one-time
            email sign-in link. With Google we receive your name, email address, and profile
            picture; with an email link we receive and store the email address you enter. We
            store your display name, avatar, and the
            messages, dice rolls, and channel memberships you create in the app. When you confirm
            you meet the minimum age, we record the date of that confirmation so we can show you
            meet our eligibility requirement. When you accept these terms, we record the date and
            the version of your acceptance.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Data controller</h2>
          <p>
            <span><DataControllerLine /></span>{' For the fastest response, use the self-serve controls in '}
            <span className="font-medium">Account → Account &amp; Data</span> to download or delete your data.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Where data is stored</h2>
          <p>
            Your data is stored in a Supabase-hosted PostgreSQL database, including the
            authentication records used by Google Sign-In. Push notification subscriptions
            (browser endpoints) are stored so we can deliver notifications you opt into.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">How long we keep things</h2>
          <p>
            Uploaded images are kept according to the server&apos;s retention setting — indefinitely by default.
            Uploads are not automatically scanned. Abuse reports and images under review are kept for as long as
            needed for moderation and legal reporting.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">How your messages are stored &amp; who can access them</h2>
          <p>
            Messages are <strong>not end-to-end encrypted.</strong> They are stored on our hosting provider&apos;s database,
            which is encrypted at rest and in transit, but in a form our system administrators
            can read. We access message content only for limited purposes: operating the service, investigating user reports,
            enforcing our Acceptable Use Policy, and responding to lawful requests from
            authorities. We do not sell or share your messages with third parties for advertising.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Data transfers outside Europe</h2>
          <p>
            Your data is processed by our service providers in the United States. Where we transfer personal data from the
            EEA or UK to the United States or other third countries, we rely on appropriate safeguards, including the EU
            Standard Contractual Clauses and equivalent mechanisms, and we have data processing agreements in place with our
            providers (including Supabase and Google).
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Your GDPR rights</h2>
          <p>
            In addition to access/portability and erasure (above), where the GDPR applies you have the right to:
            rectification of inaccurate data, restriction of processing in certain circumstances, objection to processing
            based on legitimate interests, and the right to lodge a complaint with your supervisory authority (in Ireland,
            the Data Protection Commission). Contact the server administrator to exercise any of these rights.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Lawful bases</h2>
          <p>
            We process your data on the following legal bases: performance of our contract with you (operating the service),
            your consent (email updates, which you may withdraw at any time), compliance with legal obligations (e.g., reporting
            unlawful content), and our legitimate interests (safety, security, and improving the service).
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Google OAuth scopes</h2>
          <p>
            Sign-in uses the Google OAuth <code className="text-xs bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">email</code>{' and '}
            <code className="text-xs bg-gray-100 dark:bg-gray-800 px-1 py-0.5 rounded">profile</code> scopes. We do
            not request access to your contacts, calendar, drive, or other Google data. We use this
            information to authenticate you and display your name and profile picture inside the
            application. If you opt in to email updates on the Account page, we also use your email address for
            the purposes listed there — product updates, beta invitations, and replies to feedback or
            reports you submit. Your email is never shared or sold, and you can opt out at any time.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Email updates</h2>
          <p>
            We email you only if you opt in (Account → Profile → Email me about Role by Post), and only about
            product updates, beta invitations, and replies to feedback or reports you submit. Account
            and security notices may be sent without consent. You can opt out at any time on the Account page.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Data Sharing &amp; Third Parties</h2>
          <p>
            We do not sell, rent, or trade your personal information to third parties. We do not
            use your personal information for advertising, and we never send unsolicited marketing:
            the only emails you can receive are those you explicitly opted into (see
            <span className="font-semibold"> Email updates</span> above) or necessary account and
            security notices. Your information is shared only with the services below, and only for the purposes described:
          </p>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <span className="font-semibold">Supabase</span> — our hosting and database provider. We store your account and game data here so the app works.
            </li>
            {env.VITE_GA_MEASUREMENT_ID && (
              <li>
                <span className="font-semibold">Google Analytics</span> — optional page-view statistics so we understand which screens are used. The app asks for your permission before loading it and never loads it if you decline; you can change your choice at any time on the Account page, and turning it off stops all further statistics. If you allow it, it sets first-party cookies. The app sends the page address only, never your search terms, messages, or dice rolls. Google Analytics also records standard browser and device details, session counts, and an approximate location derived from your IP address. It is only available where the operator has configured it.
              </li>
            )}
            {env.VITE_SENTRY_DSN && (
              <li>
                <span className="font-semibold">Sentry</span> — error reports when something goes wrong, used only to find and fix bugs. We also use browser tracing to understand app performance, and may record a screen recording of about 1 in 10 sessions — and of every session where an error occurs — to diagnose problems. Search terms are stripped from the addresses we report, though a screen recording may show the address of the page you were on.
              </li>
            )}
          </ul>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Google API Limited Use Disclosure</h2>
          <p>
            {"Role by Post's use and transfer of information received from Google APIs to any other app will adhere to the "}
            <a
              href="https://developers.google.com/terms/api-services-user-data-policy#limited-use-requirements"
              target="_blank"
              rel="noreferrer"
              className="text-indigo-600 dark:text-indigo-400 hover:underline font-medium"
            >
              Google API Services User Data Policy
            </a>
            , including the Limited Use requirements.
          </p>
        </section>

        <section>
          <h2 className="text-lg font-bold text-gray-900 dark:text-gray-100 mb-2">Your rights</h2>
          <ul className="list-disc pl-5 space-y-1">
            <li>
              <span className="font-semibold">Access / portability:</span>{' use '}
              <span className="font-medium">Account → Account &amp; Data → Download My Data</span>
              {' to export your profile, memberships, authored messages, and campaign notes as JSON.'}
            </li>
            <li>
              <span className="font-semibold">Erasure:</span>{' use '}
              <span className="font-medium">Account → Account &amp; Data → Delete Account</span>
              {' to permanently delete your account and personal data. Your past messages and campaign notes are kept anonymously so chat history for other players is preserved.'}
            </li>
          </ul>
        </section>

        <p className="text-xs text-gray-400 dark:text-gray-400">
          Last updated: September 24, 2026. This policy describes data handling for the Role by Post application. Contact the server
          admin to exercise any of these rights on behalf of an account you cannot access. <span><DataControllerLine /></span>
        </p>
      </div>
    </div>
  )
}
