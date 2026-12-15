import { Button } from "./Controls";
import { useState } from "react";
import { motion, useReducedMotion } from "motion/react";
import { Pagination } from "@/components/motion/pagination";
import { MorphingModalView } from "@/components/motion/morphing-modal";
import {
  Breadcrumb,
  BreadcrumbList,
  BreadcrumbItem,
  BreadcrumbSeparator,
  BreadcrumbPage,
} from "@/components/motion/breadcrumb";
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Check,
  KeyRound,
  LockKeyhole,
  Phone,
  PhoneOutgoing,
  Settings2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { Dialog } from "./Common";
import { GuideLink } from "./SetupFields";
import type { guideUrls } from "./setup";

type Scene = {
  title: string;
  path: string[];
  icon: typeof KeyRound;
  rows: [string, string][];
  note: string;
  link: keyof typeof guideUrls;
  action: string;
};
const examples: Record<"openai" | "telnyx", Scene[]> = {
  openai: [
    {
      title: "Choose the project to bill",
      path: ["OpenAI Platform", "Projects"],
      icon: Wallet,
      rows: [
        ["Organization", "Your organization"],
        ["Project", "Switchboard"],
        ["API billing", "Active"],
      ],
      note: "Choose your own project or create a dedicated one. Check its billing and usage limits before making calls. No ChatGPT subscription is required.",
      link: "openaiBilling",
      action: "Open billing",
    },
    {
      title: "Create a key just for Switchboard",
      path: ["OpenAI Platform", "API keys", "Create new secret key"],
      icon: KeyRound,
      rows: [
        ["Owned by", "You"],
        ["Name", "Switchboard"],
        ["Project", "Switchboard"],
      ],
      note: "Keep a copy in a password manager. The project key needs access to model lookup and Live sessions. Never share your key or include it in screenshots.",
      link: "openaiKeys",
      action: "Open API keys",
    },
    {
      title: "Move the key to your device",
      path: ["Switchboard", "OpenAI", "Project key"],
      icon: LockKeyhole,
      rows: [
        ["Clipboard history and sync", "Off"],
        ["Copy project key", "Import"],
        ["Check OpenAI access", "Model visible"],
      ],
      note: "Import reads your current clipboard and tries to clear it after saving. It cannot erase previous clipboard history. This check makes no call.",
      link: "sipDocs",
      action: "Read the SIP guide",
    },
  ],
  telnyx: [
    {
      title: "Get two numbers ready",
      path: ["Mission Control", "Numbers", "My Numbers"],
      icon: Phone,
      rows: [
        ["Voice-enabled line", "+1 (415) 555-0101"],
        ["Phone to ring", "+1 (415) 555-0142"],
        ["Carrier recording", "Off"],
      ],
      note: "Use a Telnyx line for caller ID and your own mobile for the test. On a trial, your mobile must also be verified by Telnyx. Check the account balance and calling permissions.",
      link: "telnyxNumbers",
      action: "Open My Numbers",
    },
    {
      title: "Create a credentials connection",
      path: ["Voice", "SIP Trunking", "Create connection"],
      icon: ArrowRightLeft,
      rows: [
        ["Connection name", "Switchboard"],
        ["Connection type", "Credentials"],
        ["Authentication", "SIP Digest"],
      ],
      note: "Find the SIP username and password under Authentication and Routing. Import each one in Switchboard. Your portal password and a Telnyx API key are never needed.",
      link: "telnyxConnections",
      action: "Open SIP Trunking",
    },
    {
      title: "Check the secure route",
      path: ["SIP Trunking", "Switchboard", "Configuration"],
      icon: ShieldCheck,
      rows: [
        ["Signaling", "TLS · 5061"],
        ["Media", "SDES-SRTP"],
        ["Codec preference", "Opus where available"],
      ],
      note: "Switchboard uses a secure SIP endpoint. Some carrier settings apply only to inbound calls. Confirm outbound secure media support with Telnyx, then check audio on a supervised call.",
      link: "telnyxDocs",
      action: "Read the trunk guide",
    },
    {
      title: "Limit outgoing calls",
      path: ["Voice", "Outbound Voice Profiles"],
      icon: Settings2,
      rows: [
        ["Connection", "Switchboard"],
        ["Destinations", "United States"],
        ["Concurrent calls", "1"],
        ["Daily cap", "$5 per connection"],
      ],
      note: "Attach the connection to the profile. For a first US test, enable only domestic service, set limits where available and leave call recording off. Review pricing before changing your carrier plan.",
      link: "profiles",
      action: "Read the profile guide",
    },
    {
      title: "Match the caller ID",
      path: ["My Numbers", "Your number", "Connection"],
      icon: PhoneOutgoing,
      rows: [
        ["Assigned connection", "Switchboard"],
        ["Outbound caller ID", "+1 (415) 555-0101"],
        ["Switchboard caller ID", "+1 (415) 555-0101"],
      ],
      note: "Use the same authorized number in both places. Reassigning an existing line can change inbound routing. Confirm the route, import both SIP values and check credentials before reviewing a test.",
      link: "telnyxNumbers",
      action: "Open My Numbers",
    },
  ],
};

export function PortalTour({
  source,
  start,
  close,
}: {
  source: keyof typeof examples;
  start: number;
  close: () => void;
}) {
  const [index, set] = useState(start);
  const reduced = useReducedMotion();
  const pages = examples[source];
  const frame = pages[index];
  const Icon = frame.icon;
  const last = index === pages.length - 1;
  return (
    <Dialog
      wide
      heading={(source === "openai" ? "OpenAI" : "Telnyx") + " setup examples"}
      close={close}
    >
      <div className="tour-pages">
        <Pagination
          className="tour-meter"
          aria-label="Setup examples"
          page={index + 1}
          totalPages={pages.length}
          getPageLabel={(n) => "Example " + n + " · " + pages[n - 1].title}
          showArrows={false}
          onPageChange={(n) => set(n - 1)}
        />
        <div className="tour-stack" aria-live="polite">
          <MorphingModalView className="tour-scene" viewId={frame.title}>
            <div role="region" aria-label={frame.title}>
              <h3>{frame.title}</h3>
              <Breadcrumb className="tour-route" aria-label="Portal path">
                <BreadcrumbList maxItems={Infinity}>
                  {frame.path.map((item, i) => (
                    <BreadcrumbItem key={item}>
                      {i > 0 && <BreadcrumbSeparator />}
                      {i === frame.path.length - 1 ? (
                        <BreadcrumbPage>{item}</BreadcrumbPage>
                      ) : (
                        <span>{item}</span>
                      )}
                    </BreadcrumbItem>
                  ))}
                </BreadcrumbList>
              </Breadcrumb>
              <div className="example-values">
                <div>
                  <Icon />
                  Example settings
                  <span>
                    {index + 1} / {pages.length}
                  </span>
                </div>
                <dl>
                  {frame.rows.map(([k, v], i) => (
                    <motion.div
                      key={k}
                      initial={{ y: reduced ? 0 : 5 }}
                      animate={{ y: 0 }}
                      transition={{
                        duration: reduced ? 0 : 0.2,
                        delay: reduced ? 0 : 0.055 * i,
                      }}
                    >
                      <dt>{k}</dt>
                      <dd>{v}</dd>
                    </motion.div>
                  ))}
                </dl>
              </div>
              <p>{frame.note}</p>
              <GuideLink page={frame.link}>{frame.action}</GuideLink>
            </div>
          </MorphingModalView>
        </div>
      </div>
      <div className="actions">
        {index > 0 && (
          <Button onClick={() => set(index - 1)}>
            <ArrowLeft />
            Previous
          </Button>
        )}
        <Button
          className="primary"
          onClick={() => (last ? close() : set(index + 1))}
        >
          {last ? (
            <>
              <Check />
              Back to setup
            </>
          ) : (
            <>
              Next example
              <ArrowRight />
            </>
          )}
        </Button>
      </div>
    </Dialog>
  );
}
