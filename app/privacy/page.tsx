import type { Metadata } from "next";
import { LegalPage, type DocSection } from "../legal-page";

const SUPPORT_EMAIL = "neel@xanom.co";

export const metadata: Metadata = {
  title: "Privacy · College Forge",
  description: "What College Forge stores, who it shares it with, and how to delete it.",
  alternates: { canonical: "/privacy" },
};

const UPDATED = "December 19, 2026";
const mail = <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;

const SECTIONS: DocSection[] = [
  {
    id: "short",
    title: "The short version",
    body: (
      <ul>
        <li>Your workspace is private to you. Nobody else sees it unless you send them a link or an invite.</li>
        <li>Forge has no ads, doesn’t sell or rent your data, and doesn’t track you across other apps or sites.</li>
        <li>The copilot runs on an AI account you connect yourself (ChatGPT or Grok), so your messages go to that company under your account.</li>
        <li>Portal passwords and other saved logins are encrypted and kept apart from your workspace. Share links, exports and the AI never see them.</li>
        <li>Forge never submits anything to a college or to the Common App.</li>
        <li>You can delete your account and its data at any time.</li>
      </ul>
    ),
  },
  {
    id: "who",
    title: "Who can use Forge",
    body: (
      <>
        <p>
          Forge is for high school students planning college applications, and for the parents, counselors and writing
          coaches a student invites. You must be at least 13 years old to use it. If you are under 13, please don’t use
          Forge. If we learn that an account belongs to a child under 13, we delete it and its data.
        </p>
        <p>
          If you are under 18, we encourage you to go over this page with a parent or guardian, especially before you
          connect an AI account or save portal logins.
        </p>
      </>
    ),
  },
  {
    id: "collect",
    title: "What Forge stores",
    body: (
      <>
        <p>Forge only holds what you enter, upload or connect. Here is all of it.</p>
        <dl>
          <div>
            <dt>Your account</dt>
            <dd>
              Your name, email address and Xanom account ID, from signing in with Xanom, plus when you joined and last
              signed in. On the web you can also use Forge without signing in; your workspace is then tied to a cookie in
              that browser.
            </dd>
          </div>
          <div>
            <dt>Your workspace</dt>
            <dd>
              Your profile (grades, test scores, activities, honors, intended majors), high school and dual-enrollment
              transcript, college list, each application’s status, round, deadlines and decision, essays and drafts,
              recommenders, financial aid details (such as a rough family income, for aid estimates), scholarships, to-dos, notes, and your calendar and notification
              settings.
            </dd>
          </div>
          <div>
            <dt>Uploads</dt>
            <dd>
              When you upload a PDF, Word or text file (a transcript, for example), Forge keeps the text it reads from
              the file. The original file is not kept.
            </dd>
          </div>
          <div>
            <dt>Copilot chats</dt>
            <dd>Your conversations with the copilot, so you can reopen them. Only the latest 50 are kept.</dd>
          </div>
          <div>
            <dt>Portal logins and results</dt>
            <dd>
              The usernames and passwords you save for application portals, an optional shared password, any “remember
              this device” approval a school’s Duo sign-in gives, a birthdate if you add one for portals that ask, and
              the decision letters a check reads. All of these are encrypted. What each check finds (status, missing
              items, a posted decision) is saved in your workspace.
            </dd>
          </div>
          <div>
            <dt>Connected accounts</dt>
            <dd>
              Sign-ins you choose to connect: ChatGPT or Grok, GPTZero or Pangram (email and password), and Scoir or Maia.
              Details for each are under “Who Forge shares data with”.
            </dd>
          </div>
          <div>
            <dt>iPhone app</dt>
            <dd>A push notification token for each iPhone you sign in on, if you allow notifications.</dd>
          </div>
          <div>
            <dt>Abuse limits</dt>
            <dd>
              For a few endpoints, such as college search and assistant sign-up, Forge counts requests per IP address.
              It stores a one-way hash of the address with the times of recent requests, never the address itself.
            </dd>
          </div>
        </dl>
        <p>
          Forge doesn’t ask for your Social Security number or any payment details. The iPhone app has no analytics, advertising or crash-reporting SDKs.
        </p>
      </>
    ),
  },
  {
    id: "where",
    title: "Where it’s kept",
    body: (
      <>
        <p>
          Forge runs on Vercel. Workspaces and everything else above are stored in private Vercel Blob storage, which
          isn’t reachable from the internet without Forge’s server key. Everything travels over HTTPS.
        </p>
        <p>
          Portal logins, GPTZero and Pangram logins and decision letters are encrypted with AES-256-GCM
          under keys that only Forge’s server holds, and each is sealed to your workspace so it can’t be moved to another.
          Your ChatGPT, Grok, Scoir and Maia sign-ins are encrypted the same way whenever they are stored on the server.
          Forge’s code is open source, so you can read exactly how this works on{" "}
          <a href="https://github.com/neelsatyavolu/college-forge">GitHub</a>.
        </p>
        <p>Vercel also keeps short-lived request logs, such as IP address and the page requested, as any web host does.</p>
      </>
    ),
  },
  {
    id: "share",
    title: "Who Forge shares data with",
    body: (
      <>
        <p>Forge sends data to other services only to do something you set up or asked for.</p>
        <dl>
          <div>
            <dt>Your AI provider</dt>
            <dd>
              When you use the copilot or setup research, Forge sends your messages, and the parts of your workspace the
              copilot needs to answer (including uploaded files it reads), to OpenAI (ChatGPT) or xAI (Grok), whichever you connected, under your own
              account. That company’s privacy policy covers what it does with them. Your sign-in stays on your device (in
              cookies, on the web). While background research runs, Forge keeps an encrypted copy on its server so the work can finish
              after you close the tab; it stops being used when the run ends and expires after 24 hours at most. If you haven’t
              connected an account, the copilot is off; everything else works by hand.
            </dd>
          </div>
          <div>
            <dt>Web search</dt>
            <dd>
              When the copilot looks something up, its search terms (usually a college name and a question, such as a
              deadline) go to Exa or TinyFish, and the pages it opens are fetched through them or a Firecrawl server run
              for Forge. Your workspace isn’t sent.
            </dd>
          </div>
          <div>
            <dt>Assistants you connect</dt>
            <dd>
              If you add Forge as a connector in Claude, ChatGPT, Grok or another assistant, that assistant can read and
              update your applications, and read your essays and past copilot chats, after you approve it with your Xanom
              sign-in. It can’t see portal passwords. You can disconnect it from Settings.
            </dd>
          </div>
          <div>
            <dt>Application portals</dt>
            <dd>
              To check a portal, Forge signs in with the login you saved and reads your status, checklist and any posted
              decision. The sign-in runs on College Apps, a checking service from the same developer, which gets one
              login at a time for the check and keeps nothing. Emails you forward to your private setup address are
              received by that same service, read for the school’s setup details, and not kept.
            </dd>
          </div>
          <div>
            <dt>GPTZero and Pangram</dt>
            <dd>
              When you run an AI writing check on an essay, the draft goes to GPTZero or Pangram under your own account,
              using the login you saved.
            </dd>
          </div>
          <div>
            <dt>Scoir and Maia</dt>
            <dd>
              If you connect one, Forge uses your sign-in to look up scattergrams for colleges. The sign-in expires
              after 30 days at most and is deleted when you press Disconnect or delete your account.
            </dd>
          </div>
          <div>
            <dt>College Apps import</dt>
            <dd>
              If you move from College Apps, your College Apps password is used once to copy your schools and logins, and
              is never saved.
            </dd>
          </div>
          <div>
            <dt>Email and push</dt>
            <dd>
              Emails (portal news, setup confirmations, and invites you send to a parent or counselor) go out through
              Resend. Push notifications go through Apple’s push service with your device token, the school’s name and
              what changed.
            </dd>
          </div>
          <div>
            <dt>Sign-in</dt>
            <dd>Xanom accounts (accounts.xanom.co) handles signing in and tells Forge your name and email.</dd>
          </div>
          <div>
            <dt>Page views</dt>
            <dd>
              The website loads a page-view counter from analytics.n3el.dev, run by Forge’s developer. It sets no cookies
              and keeps no identifiers. It sends the site name, the page path without its query string, and the page
              you came from. On share pages, only the first part of the path is sent, so share tokens are never counted.
            </dd>
          </div>
        </dl>
        <p>Forge doesn’t send your data to colleges, the Common App, advertisers or data brokers.</p>
      </>
    ),
  },
  {
    id: "people",
    title: "People you share with",
    body: (
      <>
        <ul>
          <li>
            <strong>Share links.</strong> A progress link shows your applications; a full link shows your whole
            workspace. Both are read-only, though the person can leave notes. Anyone holding the link can open it, so
            send it only to people you trust. You can turn a link off at any time in Share &amp; export.
          </li>
          <li>
            <strong>Parent, counselor and coach invites.</strong> The person signs in with their own Xanom account and
            sees what the level you picked allows. Writing coaches see only essays. Nobody you invite sees portal
            logins, uploads, or a decision you haven’t opened yet. You can change a level or remove someone at any time.
          </li>
          <li>
            <strong>Calendar feed and exports.</strong> A calendar subscription link carries your dates to the calendar
            app you add it to. Exports are files you download and handle yourself.
          </li>
        </ul>
        <p>
          Forge’s developer can open a student’s workspace read-only to fix a problem. That view can’t change anything
          and leaves out uploads, portal logins, decision letters, share and calendar links, and copilot chats.
        </p>
      </>
    ),
  },
  {
    id: "cookies",
    title: "Cookies",
    body: (
      <>
        <p>Forge uses cookies only to make the site work. None are for advertising or tracking.</p>
        <ul>
          <li><code>forge_session</code>: keeps you signed in, for up to 180 days.</li>
          <li><code>cf_workspace</code>: finds your workspace when you haven’t signed in, for up to a year.</li>
          <li><code>codex_session</code> and <code>grok_session</code>: your ChatGPT or Grok sign-in, for up to 30 days.</li>
          <li>Short-lived cookies used while signing in or while background research runs.</li>
        </ul>
        <p>Your light or dark theme and accent color are saved in your browser’s local storage.</p>
      </>
    ),
  },
  {
    id: "delete",
    title: "Keeping and deleting your data",
    body: (
      <>
        <p>
          Your workspace is kept until you delete it. Some things are removed sooner on their own: copilot chats past the
          latest 50 and decision letters past the latest 10 for a school. AI sign-ins held for background research expire
          after 24 hours, and Scoir or Maia sign-ins after 30 days.
        </p>
        <p>
          <strong>To delete your account,</strong> go to More → Delete account in the iPhone app, or Settings on the web.
          This removes your Forge account and its data. You can also email {mail} and we will delete it for you. Data
          that you sent to your AI provider, GPTZero, Pangram, Scoir or Maia under your own account is kept by them under
          their policies; delete it there. Your Xanom account itself is managed at accounts.xanom.co.
        </p>
        <p>
          You can also export your workspace from Share &amp; export, correct anything by editing it, turn off portal
          emails on the Portals page or with the link in any email, and turn off push notifications in iPhone Settings.
        </p>
      </>
    ),
  },
  {
    id: "changes",
    title: "Changes and contact",
    body: (
      <p>
        When this policy changes, the date at the top changes with it. If a change affects what Forge collects or who it
        shares data with, we will also say so in Forge. Questions or requests go to {mail}.
      </p>
    ),
  },
];

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy"
      lede={
        <>
          <p>
            College Forge is made by Xanom. This page covers the website at forge.xanom.co and the College Forge iPhone
            app: what they store, who else gets it, and how to delete it.
          </p>
          <p className="lg-meta">Last updated {UPDATED}</p>
        </>
      }
      sections={SECTIONS}
    />
  );
}
