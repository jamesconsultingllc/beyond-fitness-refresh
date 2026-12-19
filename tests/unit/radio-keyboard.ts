import { fireEvent, waitFor } from "@testing-library/react";

export async function move(from: HTMLElement, key: string, to: HTMLElement) {
  from.focus();
  fireEvent.keyDown(from, { key });
  await waitFor(() => {
    expect(to).toHaveFocus();
    expect(to).toHaveAttribute("aria-checked", "true");
  });
  fireEvent.keyUp(to, { key });
}
