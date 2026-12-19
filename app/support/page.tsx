import type { Metadata } from "next";
import { LegalPage, type DocSection } from "../legal-page";

const SUPPORT_EMAIL = "neel@xanom.co";

export const metadata: Metadata = {
  title: "Support · College Forge",
  description: "How to sign in to College Forge, connect portals and AI, share with family, delete your account, and get help.",
  alternates: { canonical: "/support" },
};

const GITHUB_ISSUES = "https://github.com/neelsatyavolu/college-forge/issues";
const mail = <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>;

const SECTIONS: DocSection[] = [
  {
    id: "what",
    title: "What Forge is",
    body: (
      <p>
        College Forge is a free workspace for high school students applying to college. It holds your college list,
        essays against each school’s real prompts, every deadline and decision date, and the status of each application
        portal. A copilot can help if you connect your own AI account, and everything also works by hand. Forge never
        submits anything for you.
      </p>
    ),
  },
  {
    id: "sign-in",
    title: "Signing in",
    body: (
      <>
        <p>
          Forge uses a Xanom account, the same one as Mullwell, Lodestar and Tare. Tap <strong>Continue with
          Xanom</strong>; if you don’t have an account yet, you can create one on the next screen.
        </p>
        <p>
          The iPhone app asks you to sign in. On the web you can start without an account and sign in later from
          Settings; anything you started in that browser comes with you. Once you’re signed in, the same workspace
          shows up on every device.
        </p>
      </>
    ),
  },
  {
    id: "portals",
    title: "Connecting application portals",
    body: (
      <>
        <p>
          Open <strong>Portals</strong>, pick a school, and save the username and password you use for its applicant
          portal. Forge signs in on your check schedule, up to three times a day, and shows what the portal received and
          what’s still missing. A posted decision stays covered until you choose to open it.
        </p>
        <p>
          Haven’t set up a portal yet? Use <strong>Forward a setup email</strong> to get a private address, then forward
          the school’s setup email (the one with a PIN or activation link) there. Forge sets the portal up and saves the
          login. If a school uses Duo, the school shows <strong>Verify with Duo</strong>; approve the push on your phone
          once and later checks skip it.
        </p>
        <p>Passwords are encrypted and used only to read your portals.</p>
      </>
    ),
  },
  {
    id: "ai",
    title: "AI providers",
    body: (
      <>
        <p>
          In Settings (on the iPhone, More → AI), sign in with your ChatGPT or Grok account. The copilot then runs on
          that account and its subscription, and can read your transcript, fill in your profile and build your plan. If
          it says the connection couldn’t be refreshed, sign in again from the same place.
        </p>
        <p>
          You can also go the other way: add Forge as a connector in Claude, ChatGPT or Grok and ask them about your
          applications. They can read your essays but never your portal passwords. Disconnect them from Settings.
        </p>
      </>
    ),
  },
  {
    id: "share",
    title: "Sharing with a parent or counselor",
    body: (
      <>
        <p>
          Open <strong>Share &amp; export</strong>. Invite a parent, counselor or writing coach by email and pick how
          much they see; they accept with their own Xanom account and can follow along on the web or in the iPhone app.
          Counselors can leave notes, and coaches can comment on essays. Or make a read-only share link to send to
          anyone.
        </p>
        <p>
          You can change what someone sees, remove them, or turn a link off at any time. Nobody you share with sees
          your portal logins or a decision you haven’t opened.
        </p>
      </>
    ),
  },
  {
    id: "notifications",
    title: "Notifications",
    body: (
      <p>
        When an automatic check finds something new on a portal, Forge emails you and, if you allowed it, sends a push to
        your iPhone. Turn the emails off with the switch on Portals or the link at the bottom of any email. Turn pushes
        off in iPhone Settings → Notifications → College Forge.
      </p>
    ),
  },
  {
    id: "delete",
    title: "Deleting your account",
    body: (
      <p>
        In the iPhone app, go to More → Delete account. On the web, go to Settings. Either removes your Forge account
        and its data. If you can’t sign in, email {mail} from the address on your account and we’ll delete it for you.
        The <a href="/privacy#delete">privacy page</a> lists what is removed and what other services keep.
      </p>
    ),
  },
  {
    id: "contact",
    title: "Contact",
    body: (
      <>
        <p>
          Email {mail} for anything: a portal that won’t check, a missing school, a sign-in problem, or a question about
          your data. Say which school or page it’s about, and whether you’re on the iPhone or the web.
        </p>
        <p>
          Forge is open source, so you can also report a bug on <a href={GITHUB_ISSUES}>GitHub</a>. Issues there are
          public: leave out your name, grades, logins and anything else personal.
        </p>
      </>
    ),
  },
];

export default function SupportPage() {
  return (
    <LegalPage
      title="Support"
      lede={
        <p>
          Help with College Forge on the web and on iPhone. If your question isn’t answered here, email {mail}.
        </p>
      }
      sections={SECTIONS}
    />
  );
}
