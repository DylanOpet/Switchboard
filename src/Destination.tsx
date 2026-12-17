import { useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  autoUpdate,
  computePosition,
  flip,
  offset,
  shift,
  size,
} from "@floating-ui/dom";
import { Check, Phone, Plus, UserRound } from "lucide-react";
import { Button, Field } from "./Controls";
import { NumberEditor } from "./AllowedNumbers";
import { phone, type Config } from "./model";
import { destinations, destinationInput } from "./destinations";
import "./destination.css";

export type SaveDestination = (
  patch: Pick<Config, "allowlist" | "allowlistNames">,
) => Promise<void>;

export function Destination({
  value,
  config,
  change,
  save,
  locked,
}: {
  value: string;
  config: Config;
  change: (value: string) => void;
  save: SaveDestination;
  locked: boolean;
}) {
  const id = useId();
  const anchor = useRef<HTMLLabelElement>(null);
  const popup = useRef<HTMLDivElement>(null);
  const [expanded, expand] = useState(false);
  const [adding, addNumber] = useState("");
  const [cursor, move] = useState<number | null>(null);
  const { matches, add, allowed, own, target, autocomplete } = destinations(
    config,
    value,
  );
  const count = matches.length + Number(!!add);
  const active = cursor ?? (matches.length && autocomplete ? 0 : -1);
  const open =
    expanded && !locked && !adding && !own && (count > 0 || !!value.trim());
  const selected = matches[active];
  const optionId = (i: number) => id + "-" + i;
  const close = () => {
    expand(false);
    move(null);
  };
  const choose = (index: number) => {
    const item = matches[index];
    close();
    if (item) change(item.number);
    else if (add && index === matches.length) addNumber(add);
  };
  useLayoutEffect(() => {
    const ref = anchor.current;
    const list = popup.current;
    if (!open || !ref || !list) return;
    return autoUpdate(ref, list, () => {
      void computePosition(ref, list, {
        strategy: "fixed",
        placement: "bottom-start",
        middleware: [
          offset(6),
          flip({ padding: 8 }),
          shift({ padding: 8 }),
          size({
            padding: 8,
            apply({ availableHeight, rects }) {
              list.style.width = rects.reference.width + "px";
              list.style.maxHeight = Math.min(288, availableHeight) + "px";
            },
          }),
        ],
      }).then(({ x, y }) =>
        Object.assign(list.style, {
          left: x + "px",
          top: y + "px",
          visibility: "visible",
        }),
      );
    });
  }, [open]);
  useLayoutEffect(() => {
    if (!open) return;
    if (active < 0) popup.current?.scrollTo(0, 0);
    else popup.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [open, active, value]);
  return (
    <>
      <label ref={anchor}>
        Destination
        <Field
          type="tel"
          inputMode="text"
          role="combobox"
          leftIcon={<Phone />}
          autoComplete="off"
          spellCheck={false}
          maxLength={100}
          placeholder="Name or phone number"
          aria-expanded={open}
          aria-autocomplete="list"
          aria-controls={open ? id : undefined}
          aria-activedescendant={
            open && active >= 0 ? optionId(active) : undefined
          }
          value={value}
          onChange={(next) => {
            change(destinationInput(next));
            move(null);
            expand(true);
          }}
          onClick={() => expand(true)}
          onBlur={close}
          onKeyDown={(event) => {
            if (
              event.nativeEvent.isComposing ||
              event.altKey ||
              event.ctrlKey ||
              event.metaKey
            )
              return;
            const key = event.key;
            if (key === "ArrowDown" || key === "ArrowUp") {
              if (!count) return;
              event.preventDefault();
              expand(true);
              const from = open ? active : -1;
              move(
                key === "ArrowDown"
                  ? (from + 1) % count
                  : from <= 0
                    ? count - 1
                    : from - 1,
              );
            } else if (open && key === "Escape") {
              event.preventDefault();
              close();
            } else if (open && key === "Enter") {
              event.preventDefault();
              choose(active < 0 && add ? matches.length : active);
            } else if (
              open &&
              key === "Tab" &&
              !event.shiftKey &&
              selected &&
              (autocomplete || cursor !== null)
            ) {
              choose(active);
            }
          }}
        />
      </label>
      {open &&
        createPortal(
          <div
            id={id}
            ref={popup}
            className="destination-list"
            role="listbox"
            aria-label="Allowed numbers"
            onMouseDown={(event) => event.preventDefault()}
          >
            {matches.map(({ number, name }, index) => (
              <div
                key={number}
                id={optionId(index)}
                role="option"
                aria-selected={index === active}
                onPointerMove={() => move(index)}
                onClick={() => choose(index)}
              >
                {name ? <UserRound /> : <Phone />}
                <div>
                  <strong>{name || phone(number)}</strong>
                  {name && <span>{phone(number)}</span>}
                </div>
                {number === target ? (
                  <Check />
                ) : (
                  index === active && <kbd aria-hidden="true">Tab</kbd>
                )}
              </div>
            ))}
            {add && (
              <div
                className="destination-add"
                id={optionId(matches.length)}
                role="option"
                aria-selected={active === matches.length}
                onClick={() => choose(matches.length)}
              >
                <Plus />
                <div>
                  <strong>Add to allowed numbers</strong>
                  <span>{phone(add)}</span>
                </div>
              </div>
            )}
            {!count && (
              <div role="option" aria-disabled="true" aria-selected="false">
                {/\p{L}/u.test(value)
                  ? "No matching contacts"
                  : "Enter a full phone number"}
              </div>
            )}
          </div>,
          document.body,
        )}
      {(own || allowed || add) && (
        <div
          className="quick-allow"
          aria-live="polite"
          style={{ visibility: open || adding ? "hidden" : undefined }}
        >
          {own ? (
            <span className="warning">
              Choose a different number from your caller ID.
            </span>
          ) : allowed ? (
            <span className="safe">
              <Check />
              {config.allowlistNames?.[target]
                ? "Allowed · " + config.allowlistNames[target]
                : "Allowed number"}
            </span>
          ) : (
            <Button
              type="button"
              className="link-button"
              onClick={() => addNumber(add)}
            >
              <Plus />
              Add to allowed numbers
            </Button>
          )}
        </div>
      )}
      {adding && (
        <NumberEditor
          config={config}
          initial={{ name: "", number: adding }}
          immediate
          close={() => addNumber("")}
          onSave={async (patch, number) => {
            await save(patch);
            change(number);
          }}
        />
      )}
    </>
  );
}
