import { useState } from "react";
import {
  Globe2,
  Link2,
  PanelsTopLeft,
  Wallet,
  Phone,
  Smartphone,
  ShieldCheck,
  LockKeyhole,
} from "lucide-react";
import { Button } from "./Controls";
import type { Config } from "./model";
import { PortalTour } from "./PortalTour";
import {
  CallerNumber,
  Credentials,
  GuideLink,
  RoutingConfirmation,
} from "./SetupFields";
import { SetupFilm } from "./SetupFilm";
import { SetupPages } from "./SetupPages";
import {
  international,
  telnyxSteps,
  type Connection,
  type TelnyxStep,
} from "./setup";

const labels = {
  telnyx: "Number",
  sip: "SIP",
  security: "Security",
  outbound: "Outbound",
  callerId: "Caller ID",
};
const pages = {
  telnyx: {
    heading: "Find your number",
    lead: "You’ll need one Telnyx line and a separate phone to answer your test call.",
    page: "telnyxNumbers",
    action: "Open My Numbers",
    example: 0,
  },
  sip: {
    heading: "Connect your line",
    lead: "A SIP connection lets Switchboard use your Telnyx number.",
    page: "telnyxConnections",
    action: "Open SIP Trunking",
    example: 1,
  },
  security: {
    heading: "Protect your calls",
    lead: "Turn on audio encryption for calls from your Telnyx line.",
    page: "telnyxConnections",
    action: "Open SIP Trunking",
    example: 2,
  },
  outbound: {
    heading: "Allow outgoing calls",
    lead: "A voice profile tells Telnyx where this line can call and how much it can spend.",
    page: "telnyxProfiles",
    action: "Open Outbound Voice Profiles",
    example: 3,
  },
  callerId: {
    heading: "Set your caller ID",
    lead: "Use the Telnyx number you want people to see when your assistant calls.",
    page: "telnyxNumbers",
    action: "Open My Numbers",
    example: 4,
  },
} as const;

type Props = {
  stage: TelnyxStep;
  config: Config;
  change: (value: Partial<Config>) => void;
  connection: Connection;
  blocked: boolean;
  move: (step: TelnyxStep) => void;
};

export function TelnyxSetup({
  stage,
  config,
  change,
  connection,
  blocked,
  move,
}: Props) {
  const [tour, show] = useState(false);
  const page = pages[stage];
  const caller = international(config.caller);
  return (
    <>
      <div className="stage-intro">
        <SetupPages
          title="Telnyx setup"
          pages={telnyxSteps}
          labels={labels}
          current={stage}
          blocked={blocked}
          move={move}
        />
        <h1>{page.heading}</h1>
        <p>{page.lead}</p>
        <div className="instructions">
          <SetupFilm name={stage} suspended={tour} />
          <div className="portal-actions">
            <GuideLink page={page.page}>{page.action}</GuideLink>
            <Button className="text-action" onClick={() => show(true)}>
              <PanelsTopLeft /> See examples
            </Button>
          </div>
          {tour && (
            <PortalTour
              source="telnyx"
              start={page.example}
              close={() => show(false)}
            />
          )}
        </div>
      </div>
      <div className="guide-form">
        {stage === "telnyx" && (
          <>
            <h2>Two numbers, two jobs</h2>
            <ul className="carrier-route">
              <li>
                <Phone aria-hidden />
                <div className="carrier-copy">
                  <strong>Your outgoing line</strong>
                  <p>
                    In <strong>Numbers → My Numbers</strong>, look for an active
                    number with the phone icon. Keep it handy for Caller ID.
                  </p>
                </div>
              </li>
              <li>
                <Smartphone aria-hidden />
                <div className="carrier-copy">
                  <strong>Your personal phone</strong>
                  <p>
                    On a trial, add the phone you’ll answer to{" "}
                    <strong>Verified Numbers</strong> and enter the code in
                    Telnyx.
                  </p>
                  <GuideLink page="telnyxVerifiedNumbers">
                    Verified Numbers
                  </GuideLink>
                </div>
              </li>
            </ul>
            <details className="carrier-help">
              <summary>New to Telnyx or waiting for verification?</summary>
              <p>
                Check your balance and complete any requests in Account Levels.
                Your account and your phone are verified separately.
              </p>
              <p>
                Choose <strong>Save and exit</strong> to resume here from
                Settings → Setup guide.
              </p>
              <div className="portal-actions">
                <GuideLink page="telnyxLevels">Account Levels</GuideLink>
                <GuideLink page="telnyxVerification">
                  Verification help
                </GuideLink>
              </div>
            </details>
          </>
        )}
        {stage === "sip" && (
          <>
            <div className="carrier-copy">
              <h2>SIP credentials</h2>
              <p>
                In <strong>Voice → SIP Trunking</strong>, open a Credentials
                connection or create one named Switchboard.
              </p>
              <p>
                Under <strong>Authentication and routing</strong>, save your
                changes. Import each value here, then check the credentials.
              </p>
            </div>
            <Credentials service="sip" connection={connection} />
            <details className="carrier-help">
              <summary>Which password should I use?</summary>
              <p>
                Use the password for this SIP connection. Your Telnyx sign-in
                stays in Mission Control. The credential check tests
                authentication without placing a call.
              </p>
              <GuideLink page="telnyxDocs">Telnyx setup guide</GuideLink>
            </details>
          </>
        )}
        {stage === "security" && (
          <>
            <h2>In your SIP connection</h2>
            <ul className="carrier-route">
              <li>
                <ShieldCheck aria-hidden />
                <div className="carrier-copy">
                  <strong>Encrypt the audio</strong>
                  <p>
                    Click the pencil beside your connection. In{" "}
                    <strong>Outbound</strong>, enable{" "}
                    <strong>Encrypted Media</strong> and save. Choose SDES-SRTP
                    if prompted.
                  </p>
                </div>
              </li>
              <li>
                <LockKeyhole aria-hidden />
                <div className="carrier-copy">
                  <strong>Protect the connection</strong>
                  <p>
                    Switchboard uses TLS on port 5061 automatically. You can
                    leave the Inbound tab alone.
                  </p>
                </div>
              </li>
            </ul>
            <details className="carrier-help">
              <summary>Can’t find Encrypted Media?</summary>
              <p>
                Confirm with Telnyx that this line supports outbound SDES-SRTP.
                The SIP credential check only tests sign-in.
              </p>
              <GuideLink page="telnyxSecurity">
                Telnyx encryption guide
              </GuideLink>
            </details>
          </>
        )}
        {stage === "outbound" && (
          <>
            <h2>Outbound Voice Profiles</h2>
            <ol className="carrier-route">
              <li>
                <Wallet aria-hidden />
                <span>
                  Open a profile or choose <strong>Add New Profile</strong>. In{" "}
                  <strong>Configuration</strong>, try one channel and a $5 daily
                  limit per connection where available.
                </span>
              </li>
              <li>
                <Globe2 aria-hidden />
                <span>
                  Under <strong>Allowed Destinations</strong>, select only the
                  countries you’ll call.
                </span>
              </li>
              <li>
                <Link2 aria-hidden />
                <span>
                  In <strong>Connections and applications</strong>, choose{" "}
                  <strong>Assign connection/app</strong>. Select your SIP
                  connection and save.
                </span>
              </li>
            </ol>
            <GuideLink page="profiles">Profile settings guide</GuideLink>
          </>
        )}
        {stage === "callerId" && (
          <>
            <div className="carrier-copy">
              <h2>Match the number in Telnyx</h2>
              <p>
                In <strong>My Numbers</strong>, check the SIP connection beside
                your line. Copy that number here and leave carrier recording
                off.
              </p>
              <p className="muted">
                Reassigning an existing line can redirect incoming calls.
              </p>
            </div>
            <CallerNumber config={config} change={change} />
            <div className="carrier-review">
              {caller && (
                <RoutingConfirmation config={config} change={change} />
              )}
              {connection.checks.sip?.status !== "verified" && (
                <div>
                  <Button
                    className="link-button"
                    disabled={blocked}
                    onClick={() => move("sip")}
                  >
                    Return to SIP credentials
                  </Button>
                </div>
              )}
            </div>
            <details className="carrier-help">
              <summary>Does Telnyx override my caller ID?</summary>
              <p>
                Open your SIP connection’s <strong>Outbound</strong> tab. If a{" "}
                <strong>Caller ID Override</strong> applies to normal calls,
                check that it matches the number above.
              </p>
              <div className="portal-actions">
                <GuideLink page="telnyxConnections">
                  Open SIP Trunking
                </GuideLink>
                <GuideLink page="telnyxOutbound">
                  Outbound settings guide
                </GuideLink>
              </div>
            </details>
          </>
        )}
      </div>
    </>
  );
}
