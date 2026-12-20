import {
  Check,
  ChevronDown,
  Copy,
  Hash,
  MousePointer2,
  Pencil,
  Phone,
  Plus,
} from "lucide-react";
import type { ReactNode } from "react";
import type { TelnyxStep } from "./setup";

// All portal content is illustrative. This component never receives account data.
const number = "+1 415 555 0101";
const mint = "var(--mint)";
const faint = "#bdc1ca";
const line = "#44474f";
const ink = "#16171c";
const clamp = (t: number) => Math.max(0, Math.min(1, t));
const ease = (t: number) => 1 - (1 - clamp(t)) ** 3;

function Pointer({ t, x, y }: { t: number; x: number; y: number }) {
  const travel = 1 - ease((t - 0.08) / 0.42);
  const tap = clamp((t - 0.46) / 0.24);
  const press = Math.sin(tap * Math.PI);
  return (
    <g opacity={Math.min(ease(t * 9), ease((1 - t) * 8))}>
      <circle
        cx={x}
        cy={y}
        r={5 + tap * 22}
        fill="none"
        stroke={mint}
        strokeWidth={2}
        opacity={press}
      />
      <g
        transform={`translate(${x - 4 + travel * (x > 260 ? -74 : 72)} ${y - 4 + (y > 120 ? -42 : 40) * travel}) scale(${1 - press * 0.14})`}
      >
        <MousePointer2
          size={27}
          fill="white"
          color="#141416"
          strokeWidth={1.4}
        />
      </g>
    </g>
  );
}

type Scene = { caption: string; draw: (t: number) => ReactNode };
function menu(
  section: "Voice" | "Numbers",
  page: string,
  caption: string,
): Scene {
  const Icon = section === "Voice" ? Phone : Hash;
  const trial = page === "Verified Numbers";
  return {
    caption,
    draw: (t) => {
      const active = ease((t - 0.41) * 7);
      return (
        <>
          <path
            d="M29 14H232V181H29Q16 181 16 168V27Q16 14 29 14"
            fill="#1b1c21"
          />
          <path d="M232 14V181" stroke={line} />
          <text
            x={34}
            y={49}
            fill={mint}
            fontSize={23}
            letterSpacing={-1}
            fontWeight={600}
          >
            telnyx
          </text>
          <Icon x={34} y={72} size={16} color={faint} />
          <text x={60} y={86}>
            {section}
          </text>
          <ChevronDown x={191} y={72} size={17} color={faint} />
          <rect x={24} y={104} width={200} height={40} rx={7} fill="#32353b" />
          <rect
            x={24}
            y={110}
            width={3}
            height={28}
            rx={1.5}
            fill={mint}
            opacity={active}
          />
          <text x={38} y={129} fontSize={15} fontWeight={550}>
            {page}
          </text>
          <g
            transform={`translate(${(1 - active) * 6} 0)`}
            opacity={0.65 + active * 0.35}
          >
            <text x={248} y={50} fill={faint} fontSize={13}>
              Mission Control · Example
            </text>
            <path d="M248 65H446" stroke={line} />
            {section === "Numbers" ? (
              <>
                <text x={248} y={105} fontWeight={550}>
                  {trial ? "+1 415 555 0142" : number}
                </text>
                <circle cx={254} cy={135} r={4} fill={mint} />
                <text x={268} y={140} fill={mint}>
                  {trial ? "Verified" : "Active"}
                </text>
              </>
            ) : (
              <>
                <text x={248} y={104} fontSize={16} fontWeight={550}>
                  {page === "SIP Trunking"
                    ? "SIP Connections"
                    : "Outbound Voice Profiles"}
                </text>
                <Action
                  top={120}
                  pressed={false}
                  width={page === "SIP Trunking" ? 184 : 150}
                >
                  {page === "SIP Trunking"
                    ? "Create SIP Connection"
                    : "Add New Profile"}
                </Action>
              </>
            )}
          </g>
          <Pointer t={t} x={185} y={137} />
        </>
      );
    },
  };
}

function panel(
  caption: string,
  title: string,
  x: number,
  y: number,
  body: (done: boolean, t: number) => ReactNode,
): Scene {
  return {
    caption,
    draw: (t) => (
      <>
        <text x={36} y={50} fontSize={18} fontWeight={560}>
          {title}
        </text>
        <path d="M16 68H464" stroke={line} />
        {body(t >= 0.5, t)}
        <Pointer x={x} y={y} t={t} />
      </>
    ),
  };
}
function Action({
  children,
  width,
  pressed,
  top = 26,
}: {
  children: string;
  width: number;
  pressed: boolean;
  top?: number;
}) {
  return (
    <g transform={`translate(${445 - width} ${top})`}>
      <rect
        width={width}
        height={32}
        rx={7}
        fill={pressed ? "#7ad8b9" : mint}
      />
      <text
        x={width / 2}
        y={21.5}
        textAnchor="middle"
        fontSize={15}
        fill={ink}
        fontWeight={600}
      >
        {children}
      </text>
    </g>
  );
}
function Field({
  x,
  y,
  width,
  selected,
  children,
}: {
  x: number;
  y: number;
  width: number;
  selected: boolean;
  children: string;
}) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <rect
        width={width}
        height={36}
        rx={7}
        fill={ink}
        stroke={selected ? mint : line}
      />
      <text x={12} y={24} fontSize={16}>
        {children}
      </text>
    </g>
  );
}

const numberScenes: Scene[] = [
  menu("Numbers", "My Numbers", "Open Numbers, then My Numbers."),
  panel(
    "Look for Active and the phone icon.",
    "My Numbers",
    405,
    143,
    (done) => (
      <>
        <text x={36} y={98} fill={faint} fontSize={14}>
          Number
        </text>
        <text x={242} y={98} fill={faint} fontSize={14}>
          Status
        </text>
        <text x={363} y={98} fill={faint} fontSize={14}>
          Features
        </text>
        <text x={36} y={142} fontWeight={550}>
          {number}
        </text>
        <circle cx={247} cy={136} r={4} fill={mint} />
        <text x={258} y={142}>
          Active
        </text>
        <rect
          x={377}
          y={118}
          width={36}
          height={36}
          rx={8}
          fill={done ? "#305046" : "none"}
        />
        <Phone x={385} y={126} color={mint} size={20} />
      </>
    ),
  ),
  menu(
    "Numbers",
    "Verified Numbers",
    "On a trial, verify the phone you’ll call.",
  ),
];

const sipScenes: Scene[] = [
  menu("Voice", "SIP Trunking", "Open Voice, then SIP Trunking."),
  panel(
    "Open a connection or create one.",
    "SIP Connections",
    416,
    53,
    (done) => (
      <>
        <Action pressed={done} width={183}>
          Create SIP Connection
        </Action>
        <text x={36} y={100} fill={faint} fontSize={14}>
          Name
        </text>
        <text x={254} y={100} fill={faint} fontSize={14}>
          Type
        </text>
        <text x={36} y={143}>
          Switchboard
        </text>
        <text x={254} y={143}>
          Credentials
        </text>
        <Pencil x={420} y={128} size={16} color={faint} />
      </>
    ),
  ),
  panel(
    "Name it and choose Credentials.",
    "Create SIP Connection",
    303,
    142,
    (done, t) => (
      <>
        <text x={36} y={97} fill={faint} fontSize={14}>
          Name
        </text>
        <Field x={36} y={113} width={181} selected={false}>
          {"Switchboard".slice(0, Math.floor(11 * clamp(t / 0.42)))}
        </Field>
        <text x={245} y={97} fill={faint} fontSize={14}>
          Type
        </text>
        <circle
          cx={255}
          cy={131}
          r={9}
          fill={ink}
          stroke={done ? mint : faint}
        />
        {done && <circle cx={255} cy={131} r={5} fill={mint} />}
        <text x={275} y={137}>
          Credentials
        </text>
        <Action pressed={done} width={83}>
          Create
        </Action>
      </>
    ),
  ),
  panel(
    "Save the SIP username and password.",
    "Authentication and routing",
    420,
    50,
    (done) => (
      <>
        <Action pressed={done} width={78}>
          Next
        </Action>
        <text x={36} y={102} fill={faint}>
          Username
        </text>
        <text x={36} y={148} fill={faint}>
          Password
        </text>
        <Field x={157} y={79} width={286} selected={false}>
          ••••••••••
        </Field>
        <Field x={157} y={124} width={286} selected={false}>
          •••••••••••••••
        </Field>
      </>
    ),
  ),
  panel(
    "Import each value in Switchboard.",
    "Switchboard · Example",
    398,
    147,
    (done) => (
      <>
        {[0, 1].map((i) => (
          <g key={i} transform={`translate(0 ${i * 46})`}>
            <text x={36} y={103} fontSize={15}>
              {i ? "SIP password" : "SIP username"}
            </text>
            <Field x={164} y={79} width={280} selected={!!i && !done}>
              •••••••••
            </Field>
            {i && !done ? (
              <Action width={79} top={81} pressed={false}>
                Import
              </Action>
            ) : (
              <Check x={408} y={87} size={20} color={mint} />
            )}
          </g>
        ))}
      </>
    ),
  ),
  panel(
    "Check the credentials without dialing.",
    "Switchboard · Example",
    211,
    132,
    (done) => (
      <>
        <rect
          x={36}
          y={103}
          width={211}
          height={39}
          rx={8}
          fill="#303138"
          stroke={done ? mint : "#565861"}
        />
        <circle
          cx={56}
          cy={123}
          r={7}
          fill="none"
          stroke={faint}
          strokeWidth={1.5}
        />
        <text x={73} y={128} fontSize={16} fontWeight={500}>
          Check SIP credentials
        </text>
        {done && (
          <text x={270} y={128} fill={mint} fontSize={15}>
            Checking…
          </text>
        )}
      </>
    ),
  ),
];

const profileScenes: Scene[] = [
  menu(
    "Voice",
    "Outbound Voice Profiles",
    "Find Outbound Voice Profiles in Voice.",
  ),
  panel(
    "Open a profile or add one.",
    "Outbound Voice Profiles",
    420,
    49,
    (done) => (
      <>
        <Action width={146} pressed={done}>
          Add New Profile
        </Action>
        <text x={36} y={99} fontSize={14} fill={faint}>
          Profile name
        </text>
        <text x={36} y={142}>
          Switchboard
        </text>
        <Pencil x={419} y={126} color={faint} size={18} />
      </>
    ),
  ),
  panel(
    "Set carrier limits where available.",
    "Configuration",
    371,
    140,
    (done) => (
      <>
        <text x={36} y={99} fill={faint} fontSize={14}>
          Channel limit
        </text>
        <text x={212} y={99} fill={faint} fontSize={14}>
          Daily limit per connection
        </text>
        <Field x={36} y={113} width={154} selected={false}>
          1
        </Field>
        <Field x={212} y={113} width={232} selected={done}>
          {done ? "$5.00" : "$"}
        </Field>
      </>
    ),
  ),
  panel(
    "Allow only the destinations you need.",
    "Allowed Destinations",
    51,
    132,
    (done) => (
      <>
        <text x={36} y={99} fill={faint} fontSize={14}>
          North America
        </text>
        <rect
          x={36}
          y={119}
          width={20}
          height={20}
          rx={5}
          fill={done ? mint : ink}
          stroke={done ? mint : line}
        />
        {done && (
          <Check x={38} y={121} size={16} color={ink} strokeWidth={2.6} />
        )}
        <text x={72} y={136}>
          United States
        </text>
        <Action width={80} pressed={done}>
          Save
        </Action>
      </>
    ),
  ),
  panel(
    "Choose Assign connection/app.",
    "Connections and applications",
    395,
    129,
    (done) => (
      <>
        <rect
          x={36}
          y={101}
          width={408}
          height={42}
          rx={7}
          fill={done ? "#305046" : ink}
          stroke={done ? mint : line}
        />
        <Plus x={52} y={112} size={19} color={mint} />
        <text x={82} y={128}>
          Assign connection/app
        </text>
      </>
    ),
  ),
  panel(
    "Select your SIP connection and save.",
    "Assign connection/app",
    417,
    49,
    (done) => (
      <>
        <text x={36} y={99} fill={faint} fontSize={14}>
          SIP connection
        </text>
        <Field x={36} y={113} width={408} selected={!done}>
          Switchboard
        </Field>
        <ChevronDown x={411} y={122} size={18} color={faint} />
        <Action width={82} pressed={done}>
          Save
        </Action>
      </>
    ),
  ),
];

const securityScenes: Scene[] = [
  panel(
    "Edit your connection in SIP Trunking.",
    "SIP Connections",
    432,
    137,
    (done) => (
      <>
        <text x={36} y={98} fill={faint} fontSize={14}>
          Name
        </text>
        <text x={241} y={98} fill={faint} fontSize={14}>
          Type
        </text>
        <text x={36} y={139}>
          Switchboard
        </text>
        <text x={241} y={139}>
          Credentials
        </text>
        <rect
          x={405}
          y={116}
          width={36}
          height={36}
          rx={8}
          fill={done ? "#305046" : ink}
        />
        <Pencil x={414} y={125} size={18} color={mint} />
      </>
    ),
  ),
  panel("Open the Outbound tab.", "Switchboard", 375, 112, (done) => (
    <>
      <g fill={faint} fontSize={16}>
        <text x={36} y={109}>
          Configuration
        </text>
        <text x={198} y={109}>
          Inbound
        </text>
        <text x={325} y={109} fill={done ? mint : faint}>
          Outbound
        </text>
      </g>
      <path d="M36 128H444" stroke={line} />
      <path
        d={done ? "M325 128H402" : "M36 128H139"}
        stroke={mint}
        strokeWidth={3}
      />
    </>
  )),
  panel("Enable Encrypted Media and save.", "Outbound", 400, 126, (done, t) => (
    <>
      <Action width={78} pressed={done}>
        Save
      </Action>
      <text x={36} y={114} fontWeight={550}>
        Encrypted Media
      </text>
      <text x={36} y={141} fontSize={15} fill={faint}>
        SRTP
      </text>
      <rect
        x={380}
        y={102}
        width={59}
        height={32}
        rx={16}
        fill={done ? mint : "#5c6169"}
      />
      <circle
        cx={396 + 27 * ease((t - 0.48) * 7)}
        cy={118}
        r={12}
        fill={done ? ink : "white"}
      />
    </>
  )),
];

const callerScenes: Scene[] = [
  panel(
    "Check the connection in My Numbers.",
    "My Numbers",
    425,
    141,
    (done) => (
      <>
        <text x={36} y={99} fill={faint} fontSize={14}>
          Number
        </text>
        <text x={237} y={99} fill={faint} fontSize={14}>
          SIP connection
        </text>
        <text x={36} y={137}>
          {number}
        </text>
        <Field x={237} y={113} width={207} selected={done}>
          Switchboard
        </Field>
        <Pencil x={411} y={122} size={17} color={faint} />
      </>
    ),
  ),
  panel("Copy an active voice number.", "My Numbers", 213, 141, (done) => (
    <>
      <g fill={faint} fontSize={14}>
        <text x={36} y={98}>
          Number
        </text>
        <text x={266} y={98}>
          Status
        </text>
        <text x={372} y={98}>
          Features
        </text>
      </g>
      <text x={36} y={142} fontWeight={550}>
        {number}
      </text>
      {done ? (
        <Check x={198} y={126} size={20} color={mint} />
      ) : (
        <Copy x={198} y={126} size={19} color={faint} />
      )}
      <circle cx={271} cy={136} r={4} fill={mint} />
      <text x={282} y={142}>
        Active
      </text>
      <Phone x={391} y={126} color={mint} size={19} />
    </>
  )),
  panel(
    "Paste it into Outbound caller ID.",
    "Switchboard · Example",
    260,
    140,
    (done) => (
      <>
        <text x={36} y={100} fontWeight={500}>
          Outbound caller ID
        </text>
        <Field x={36} y={115} width={408} selected={done}>
          {done ? number : ""}
        </Field>
      </>
    ),
  ),
  panel(
    "Check any override for normal calls.",
    "SIP connection  /  Outbound",
    264,
    142,
    (done) => (
      <>
        <text x={36} y={99} fontWeight={550}>
          Caller ID Override
        </text>
        <Field x={36} y={113} width={408} selected={done}>
          {number}
        </Field>
      </>
    ),
  ),
];

const scenes = {
  telnyx: numberScenes,
  sip: sipScenes,
  security: securityScenes,
  outbound: profileScenes,
  callerId: callerScenes,
};
const captions = (items: Scene[]) => items.map((item) => item.caption);
export const carrierFilms = {
  telnyx: captions(numberScenes),
  sip: captions(sipScenes),
  security: captions(securityScenes),
  outbound: captions(profileScenes),
  callerId: captions(callerScenes),
};

export function TelnyxFrame({
  name,
  index,
  t,
}: {
  name: TelnyxStep;
  index: number;
  t: number;
}) {
  return (
    <g fontSize={17} letterSpacing={-0.2}>
      <rect
        x={16}
        y={14}
        width={448}
        height={167}
        rx={13}
        fill="#25262c"
        stroke={line}
      />
      {scenes[name][index].draw(t)}
    </g>
  );
}
