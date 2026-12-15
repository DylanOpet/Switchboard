import assert from "node:assert/strict";

// Exercise the actual beUI control, including the keyboard-accessible listbox.
export async function choose(scope, label, value) {
  const trigger = scope.getByRole("button", { name: label });
  await trigger.click();
  const options = scope.getByRole("listbox");
  assert.equal(
    await options.getAttribute("id"),
    await trigger.getAttribute("aria-controls"),
  );
  await options.locator(`[role=option][value="${value}"]`).click();
  await options.waitFor({ state: "hidden" });
}
