import { useId } from "react";
import {
  ArrowUpRight,
  Check,
  Clipboard,
  Copy,
  CreditCard,
  Folder,
  KeyRound,
  MousePointer2,
  PhoneOff,
  Plus,
  Smartphone,
  Timer,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { costMinutes, isTelnyxStep } from "./setup";
import { carrierFilms, TelnyxFrame } from "./TelnyxFilm";
import { money, time, type Config } from "./model";

export const chapterMs = 3700;
export const films = {
  openai: [
    "Pick a project with API billing.",
    "Create a new secret key.",
    "Copy your key once.",
    "Paste, import, then check access.",
  ],
  ...carrierFilms,
  limits: [
    "The first limit stops the call.",
    "You pay for actual usage.",
    "Set a daily cap with your carrier.",
  ],
  review: [
    "Answer your phone.",
    "Say a test word.",
    "Listen for the same word.",
    "Your assistant ends the call.",
  ],
};
export type Topic = keyof typeof films;

type Slide = [string, LucideIcon, string, string, LucideIcon];
const slides: Slide[] = [
  [
    "OpenAI Platform  /  Projects",
    Folder,
    "Switchboard",
    "Billing active",
    CreditCard,
  ],
  ["OpenAI Platform  /  API keys", KeyRound, "Secret key", "Create", Plus],
  ["New secret key", KeyRound, "••••••••••••••", "Copy", Copy],
  [
    "Switchboard  /  API key",
    Clipboard,
    "••••••••••••••",
    "Import",
    ArrowUpRight,
  ],
];
const clip = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => 1 - (1 - clip(x)) ** 4;
const accent = "var(--accent)",
  mint = "var(--mint)",
  muted = "#bdc0ca";
function OpenAIFrame({ index, t }: { index: number; t: number }) {
  const [path, Icon, title, action, Action] = slides[index];
  const clicked = ease((t - 0.53) * 7);
  const progress = ease((t - 0.13) * 1.65);
  const pop = Math.sin(clip((t - 0.49) * 8) * Math.PI);
  const checked = clicked > 0.45;
  const after = ["Billing active", "Created", "Copied", "Check access"][index];
  const label = checked ? after : action;
  const next = index === 3;
  const ButtonIcon = checked ? (next ? ArrowUpRight : Check) : Action;
  const width = Math.max(95, Math.max(action.length, after.length) * 8.1 + 48);
  const x = 406 - width / 2;
  return (
    <g>
      <rect
        x="55"
        y="38"
        width="370"
        height="133"
        rx="17"
        fill="#000"
        opacity=".24"
      />
      <rect
        x="55"
        y="32"
        width="370"
        height="133"
        rx="17"
        fill="#25262c"
        stroke="#43454f"
      />
      {[0, 1, 2].map((i) => (
        <circle key={i} cx={76 + 13 * i} cy="58" r="4" fill="#777983" />
      ))}
      <text x="126" y="64" fontSize="15" fill={muted}>
        {path}
      </text>
      <path d="M56 82H424" stroke="#3b3c43" />
      <g transform={"translate(0 " + 9 * (1 - ease(t * 5)) + ")"}>
        <Icon x={76} y={111} size={23} color={accent} strokeWidth={1.8} />
        <text x={110} y="129" fontSize="17" fontWeight="550">
          {title}
        </text>
        <g
          transform={
            "translate(" + x + " 123) scale(" + (1 - pop * 0.065) + ")"
          }
        >
          <rect
            x={-width / 2}
            y={-20}
            width={width}
            height={40}
            rx={10}
            fill={checked && !next ? "#185341" : "var(--film-action)"}
          />
          <ButtonIcon
            x={-width / 2 + 13}
            y={-8}
            size={16}
            color={checked && !next ? "white" : "var(--primary-foreground)"}
            strokeWidth={2.25}
          />
          <text
            fill={checked && !next ? "white" : "var(--primary-foreground)"}
            x={12}
            y={5.5}
            textAnchor="middle"
            fontSize={15}
            fontWeight="550"
          >
            {label}
          </text>
        </g>
      </g>
      <circle
        cx={x + 14}
        cy="133"
        r={5 + 29 * clicked}
        fill="none"
        stroke={accent}
        strokeWidth={2}
        opacity={Math.sin(clicked * Math.PI)}
      />
      <g
        transform={
          "translate(" +
          (x + 10 + 64 * (1 - progress)) +
          " " +
          (129 + 47 * (1 - progress)) +
          ") scale(" +
          (1 - 0.13 * pop) +
          ")"
        }
      >
        <MousePointer2
          size={28}
          fill="white"
          color="#141416"
          strokeWidth={1.4}
        />
      </g>
    </g>
  );
}

function Race({
  config,
  t,
  index,
}: {
  config: Config;
  t: number;
  index: number;
}) {
  if (index === 2)
    return (
      <g>
        <rect
          x={70}
          y={34}
          width={340}
          height={130}
          rx={17}
          fill="#24252a"
          stroke="#44454b"
        />
        <Wallet x={91} y={54} size={22} color={mint} />
        <text x="124" y="71" fontSize={17} fontWeight="550">
          Daily carrier cap
        </text>
        <text x="387" y="71" fill={muted} textAnchor="end" fontSize="14">
          Example
        </text>
        {Array.from({ length: 10 }, (_, i) => (
          <rect
            key={i}
            x={92 + i * 30}
            y={93}
            width={25}
            height={15}
            rx={4}
            fill={i < 10 * ease(t * 1.25) ? mint : "#45454c"}
          />
        ))}
        <text x="92" y="139" fontSize="15" fill={muted}>
          Where supported
        </text>
        <text x="387" y="139" textAnchor="end" fontWeight="600" fontSize="18">
          $5.00
        </text>
      </g>
    );
  const max = costMinutes(config);
  if (
    !Number.isFinite(max) ||
    !Number.isFinite(config.seconds) ||
    !Number.isFinite(config.budget) ||
    max <= 0 ||
    config.carrierRate < 0
  )
    return (
      <text x="240" y="105" fontSize={18} textAnchor="middle">
        Check your limits
      </text>
    );
  const f =
    ((index === 0 ? 1 : 0.42) * (1 - Math.cos(Math.PI * clip(t * 1.55)))) / 2;
  const minutes = max * f;
  const spend = minutes * (0.05 + config.carrierRate);
  return (
    <g>
      {(
        [
          [
            Timer,
            "Time",
            time(minutes * 60000),
            time(config.seconds * 1000),
            (minutes * 60) / config.seconds,
            accent,
          ],
          [
            Wallet,
            "Estimate",
            money(spend),
            money(config.budget),
            spend / config.budget,
            mint,
          ],
        ] as const
      ).map(([Icon, label, value, cap, portion, color], i) => (
        <g key={i} transform={"translate(53 " + (46 + 74 * i) + ")"}>
          <Icon size={20} color={color} />
          <text x={29} y="16" fontSize={17} fontWeight="550">
            {label}
          </text>
          <text
            x="374"
            y="16"
            fontSize={17}
            textAnchor="end"
            style={{ fontVariantNumeric: "tabular-nums" }}
          >
            <tspan fill={color}>{value}</tspan>
            <tspan fill={muted}> / {cap}</tspan>
          </text>
          <rect y={31} width={374} height={11} rx={5.5} fill="#3c3e46" />
          <rect
            y={31}
            width={374 * clip(portion)}
            height={11}
            rx={5.5}
            fill={color}
          />
          {portion > 0.9999 && (
            <g>
              <circle cx={374} cy={36.5} r={11} fill={color} />
              <Check x={366} y={28.5} size={16} color="#111" strokeWidth={3} />
            </g>
          )}
        </g>
      ))}
    </g>
  );
}

function TestCall({ index, t }: { index: number; t: number }) {
  if (index === 0 || index === 3) {
    const ringing = index === 0;
    const Icon = ringing ? Smartphone : PhoneOff;
    const ink = ringing ? mint : muted;
    return (
      <g>
        {[0, 1, 2].map((n) => {
          const r = (n / 3 + t * 1.8) % 1;
          return (
            <circle
              key={n}
              cx={240}
              cy={83}
              r={35 + 27 * r}
              fill="none"
              stroke={ink}
              opacity={ringing ? 0.48 * (1 - r) : 0}
            />
          );
        })}
        <circle
          cx={240}
          cy={83}
          r="34"
          fill={ringing ? "#194c40" : "#363740"}
        />
        <Icon
          x={224}
          y={67}
          size={32}
          color={ink}
          strokeWidth={1.8}
          transform={
            "rotate(" + (ringing ? Math.sin(t * 65) * 4 : 0) + " 240 83)"
          }
        />
        <text
          x="240"
          y="158"
          fontWeight="560"
          fontSize="19"
          textAnchor="middle"
        >
          {ringing ? "Test call" : "Test call ended"}
        </text>
      </g>
    );
  }
  const visible = ease(t * 3);
  return (
    <g>
      <rect
        x={181}
        y={22}
        width={226}
        height={43}
        rx={16}
        fill="var(--action)"
      />
      <text
        fill="var(--primary-foreground)"
        x={294}
        y={49}
        textAnchor="middle"
        fontSize={17}
      >
        Can you hear me?
      </text>
      <g
        opacity={index === 1 ? visible : 1}
        transform={
          "translate(0 " + (index === 1 ? 12 * (1 - visible) : 0) + ")"
        }
      >
        <rect x={70} y={74} width={177} height={43} rx={16} fill="#373941" />
        <text x={158} y={101} textAnchor="middle" fontSize={17}>
          Yes. Say “blue.”
        </text>
      </g>
      {index === 2 && (
        <g
          opacity={visible}
          transform={"translate(0 " + 12 * (1 - visible) + ")"}
        >
          <rect
            x={246}
            y={126}
            width={161}
            height={43}
            rx={16}
            fill="var(--action)"
          />
          <text
            fill="var(--primary-foreground)"
            x={326}
            y={153}
            textAnchor="middle"
            fontSize={17}
          >
            Blue. Thanks!
          </text>
        </g>
      )}
    </g>
  );
}

// The same time-based artwork drives the interactive player and video exports.
export function FilmFrame({
  name,
  config,
  elapsed,
}: {
  name: Topic;
  config: Config;
  elapsed: number;
}) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const frame = elapsed / chapterMs;
  const index = Math.min(films[name].length - 1, Math.floor(frame));
  const t = frame - index;
  const intro = index === 0 && !isTelnyxStep(name) ? 1 : ease(t * 10);
  const outro =
    index === films[name].length - 1 && !isTelnyxStep(name)
      ? 1
      : ease((1 - t) * 12);
  return (
    <svg viewBox="0 0 480 270" aria-hidden="true" fill="#f5f5f7">
      <defs>
        <pattern
          id={"dots" + id}
          width="15"
          height="15"
          patternUnits="userSpaceOnUse"
        >
          <circle cx="7.5" cy="7.5" r="1" fill="#ffffff1a" />
        </pattern>
        <radialGradient id={"glow" + id}>
          <stop
            stopColor={isTelnyxStep(name) ? mint : accent}
            stopOpacity=".14"
          />
          <stop offset="1" stopColor="#191a1e" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse
        cx="240"
        cy="84"
        rx="298"
        ry="171"
        fill={"url(#glow" + id + ")"}
      />
      <rect width="480" height="189" fill={"url(#dots" + id + ")"} />
      <g
        opacity={intro * outro}
        transform={"translate(0 " + 10 * (outro - intro) + ")"}
      >
        {isTelnyxStep(name) ? (
          <TelnyxFrame name={name} index={index} t={t} />
        ) : name === "openai" ? (
          <OpenAIFrame index={index} t={t} />
        ) : name === "limits" ? (
          <Race config={config} t={t} index={index} />
        ) : (
          <TestCall index={index} t={t} />
        )}
      </g>
    </svg>
  );
}
