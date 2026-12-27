import type { KeyboardEvent } from "react";

export function navigateTabs(e: KeyboardEvent<HTMLElement>) {
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const tabs = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button[role="tab"]:enabled')];
  const active = tabs.findIndex((tab) => tab === e.target);
  if (active < 0) return;
  let next: number;
  switch (e.key) {
    case "Home": next = 0; break;
    case "End": next = tabs.length - 1; break;
    case "ArrowRight": next = (active + 1) % tabs.length; break;
    case "ArrowLeft": next = (active + tabs.length - 1) % tabs.length; break;
    default: return;
  }
  e.preventDefault();
  tabs[next].focus();
  tabs[next].click();
}
