export const interactionPatternCatalog = [
  { id: "toggle-squash", name: "Toggle squash", acceptance: "Build a controlled or locally controlled toggle with a visible pressed state, a brief scale squash on activation, an accessible button role, aria-pressed, and keyboard activation." },
  { id: "hold-confirm", name: "Hold to confirm", acceptance: "Build a pointer- and keyboard-operable press-and-hold confirmation with a visible progress indicator, cancellation on release or pointer cancellation, and a configurable duration. Do not make keyboard users hold a key without an accessible alternative." },
  { id: "magnetic-button", name: "Magnetic button", acceptance: "Build a button whose visual surface follows pointer position by a restrained amount and resets on pointer leave; disable pointer-following on coarse pointers and preserve normal keyboard behavior." },
  { id: "tab-pill-glide", name: "Tab pill glide", acceptance: "Build semantic tabs with keyboard navigation, aria-selected and an animated active pill that follows the selected tab; respect reduced-motion preferences." },
  { id: "skeleton-handoff", name: "Skeleton handoff", acceptance: "Build an accessible loading skeleton that transitions to actual content when data is ready; mark decorative skeletons aria-hidden and expose loading state to assistive technology." },
  { id: "button-to-progress", name: "Button to progress", acceptance: "Build a submit button state machine for idle, pending, success and error; prevent duplicate submissions, expose progress/status accessibly, and return to a retryable state on error." },
  { id: "origin-aware-menu", name: "Origin-aware menu", acceptance: "Build a menu anchored to its trigger with an origin-aware scale/opacity transition, Escape dismissal, outside-click dismissal, focus management and correct menu semantics." },
  { id: "search-expand", name: "Search expand", acceptance: "Build a compact search trigger that expands into a labelled search input, transfers focus when opened, supports Escape to close, and retains entered text." },
  { id: "velocity-tilt", name: "Velocity tilt", acceptance: "Build a restrained pointer-responsive surface tilt with bounded transforms and reset on pointer leave; disable it for reduced motion and coarse pointers." },
  { id: "liquid-heart", name: "Liquid heart", acceptance: "Build an accessible like toggle with an animated heart state, aria-pressed and a non-animated fallback; do not rely on color alone to communicate state." }
] as const;

export type InteractionPatternId = typeof interactionPatternCatalog[number]["id"];

const patternAliases: Record<InteractionPatternId, RegExp> = {
  "toggle-squash": /toggle squash/i,
  "hold-confirm": /hold to confirm/i,
  "magnetic-button": /magnetic button/i,
  "tab-pill-glide": /tab pill glide/i,
  "skeleton-handoff": /skeleton handoff/i,
  "button-to-progress": /button to progress/i,
  "origin-aware-menu": /origin-aware menu/i,
  "search-expand": /search expand/i,
  "velocity-tilt": /velocity tilt/i,
  "liquid-heart": /liquid heart/i
};

export function getInteractionImplementationContract(prompt: string, platform = ""): string {
  const selected = interactionPatternCatalog.filter(pattern => patternAliases[pattern.id].test(prompt));
  if (!selected.length) return "";
  const webTarget = /web|react|website|browser|frontend/i.test(platform) ||
    /website|web app|react|frontend/i.test(prompt);
  const targetGuidance = webTarget
    ? "For a React/web target, implement these as real reusable components or hooks with colocated CSS (or the project's existing styling system). Do not merely add a demo page or documentation."
    : "Use the project's existing framework and conventions. Translate each acceptance criterion into real native interactions; do not add React/web-only code to a non-web project.";
  return [
    "APPFORGE SELECTED INTERACTION PATTERNS — IMPLEMENTATION CONTRACT",
    "Only implement the selected patterns listed below. Do not add unselected patterns.",
    targetGuidance,
    "Keep the implementation integrated into the actual requested screens and flows, not isolated showcase-only examples.",
    "Use semantic controls, keyboard access, visible focus, reduced-motion support, responsive behavior and bounded animation. Avoid unnecessary dependencies.",
    ...selected.map(pattern => `- ${pattern.name} (${pattern.id}): ${pattern.acceptance}`),
    "Add focused tests or a clear deterministic verification path for each selected interaction. Include all required source and style files in the generated file set."
  ].join("\n");
}
