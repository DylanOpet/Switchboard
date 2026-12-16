import { Button, Field, Problem, showSaveSuccess } from "./Controls";
import { useState } from "react";
import { LockKeyhole, Mic2, Eye, EyeOff } from "lucide-react";
import { Dialog, EmptyState } from "./Common";
import { IdentityFields } from "./SetupFields";
import {
  api,
  fieldLabels,
  native,
  type PrivateDetails,
  type ProfileSummary,
  type DetailField,
} from "./model";

const fields = Object.keys(fieldLabels) as DetailField[];
const limits = {
  fullName: 120,
  birthDate: 10,
  phone: 36,
  email: 254,
  address: 240,
};
const hints = {
  fullName: "As it appears on file",
  birthDate: "YYYY-MM-DD",
  phone: "+1 (000) 000-0000",
  email: "name@example.com",
  address: "Street, unit, city, state and ZIP",
};

export function Profile({
  profile,
  close,
  saved,
}: {
  profile: ProfileSummary;
  close: () => void;
  saved: (p: ProfileSummary) => void;
}) {
  const [identity, setIdentity] = useState(profile.identity);
  const [details, setDetails] = useState<PrivateDetails | null>(null);
  const [hidden, hide] = useState(true);
  const [pending, wait] = useState(false);
  const [complete, markSaved] = useState(false);
  const [error, fail] = useState("");
  const { revision, available } = profile;
  const noDetails = hidden && !details && !available.length;
  async function run(save: boolean) {
    if (pending) return;
    wait(true);
    fail("");
    try {
      if (save) {
        const result = await api<ProfileSummary>("save_profile", {
          revision,
          identity,
          details,
        });
        markSaved(true);
        await showSaveSuccess();
        saved(result);
      } else {
        setDetails(await api<PrivateDetails>("profile_details", { revision }));
        hide(false);
      }
    } catch (e) {
      fail(String(e));
    } finally {
      wait(false);
    }
  }
  return (
    <Dialog
      heading="Assistant profile"
      wide
      close={() => {
        if (!pending) close();
      }}
    >
      <div className="dialog-body profile">
        {!native && (
          <p className="warning">
            Browser preview only. Use sample data. Changes disappear on reload.
          </p>
        )}
        <h3>
          <Mic2 />
          Public introduction
        </h3>
        <IdentityFields identity={identity} change={setIdentity} />
        <section className="verification">
          <div className="flex items-center justify-between gap-2">
            <h3>
              <LockKeyhole />
              Private details
            </h3>
            <Button
              className="compact"
              disabled={pending}
              onClick={() => (details ? hide(!hidden) : run(false))}
            >
              {hidden ? <Eye /> : <EyeOff />}
              {!hidden
                ? "Hide details"
                : details
                  ? "Show details"
                  : available.length
                    ? "Edit private details"
                    : "Add private details"}
            </Button>
          </div>
          {noDetails ? (
            <div className="empty-state-surface profile-empty">
              <EmptyState
                icon={<LockKeyhole />}
                title="No private details yet."
              >
                Add details like your birthday to share on calls with your
                approval.
              </EmptyState>
            </div>
          ) : hidden ? (
            <p
              className={
                available.length && !details
                  ? "saved-fields safe"
                  : "saved-fields muted"
              }
            >
              {details
                ? "Edits hidden until you save or cancel."
                : available.length
                  ? available.map((f) => fieldLabels[f]).join(" · ")
                  : "No saved details"}
            </p>
          ) : (
            details && (
              <div className="profile-grid">
                {fields.map((f) => (
                  <label key={f} className={f === "address" ? "span-all" : ""}>
                    {fieldLabels[f]}
                    <Field
                      autoComplete="off"
                      spellCheck={false}
                      autoCapitalize="off"
                      type={
                        f === "phone" ? "tel" : f === "email" ? "email" : "text"
                      }
                      placeholder={hints[f]}
                      maxLength={limits[f]}
                      value={details[f]}
                      onChange={(value) =>
                        setDetails({ ...details, [f]: value })
                      }
                    />
                  </label>
                ))}
                <p className="muted span-all">
                  All fields are optional. Clear a field and save to remove it.
                  Never enter passwords, codes or account numbers.
                </p>
              </div>
            )
          )}
          {!noDetails && (
            <p className="muted">
              {native && "Saved in your operating system’s credential store. "}
              Choose individual details in review or send one during a live
              call. Each new call starts with none selected. Spoken details can
              appear in transcripts.
            </p>
          )}
        </section>
      </div>
      {error && <Problem className="dialog-error">{error}</Problem>}
      <div className="actions">
        <Button disabled={pending} onClick={close}>
          Cancel
        </Button>
        <Button
          className="primary"
          disabled={pending || !identity.assistant.trim()}
          pending={pending}
          saved={complete}
          savedText="Profile saved"
          pendingText="Saving…"
          onClick={() => run(true)}
        >
          Save profile
        </Button>
      </div>
    </Dialog>
  );
}
