// The shared React components. Looks live in /styles.css (fg-*), usage in DESIGN.md.
(() => {
  const h = React.createElement;
  const cx = (...names) => names.filter(Boolean).join(" ");
  // Status names map to a dot color; the words carry the meaning.
  const STATE = { teal: "is-good", amber: "is-warn", coral: "is-bad" };
  const TONE = { top: "is-good", good: "is-good", caution: "is-warn", blocked: "is-bad", neutral: "" };

  function Button({ variant = "primary", size = "md", className, children, ...rest }) {
    return h("button", { type: "button", className: cx("fg-btn", "fg-btn--" + variant, size !== "md" && "fg-btn--" + size, className), ...rest }, children);
  }
  function Badge({ variant = "cream", children, style }) {
    return h("span", { className: STATE[variant] ? "fg-status " + STATE[variant] : "fg-chip", style }, children);
  }
  function VerdictBadge({ tone = "good", children, style }) {
    return h("span", { className: cx("fg-status", TONE[tone]), style }, children);
  }
  function SectionLabel({ children, style }) {
    return h("div", { className: "fg-label", style }, children);
  }
  function StatCard({ label, value, hint, style }) {
    return h("div", { className: "fg-stat", style },
      h("div", { className: "fg-stat__label" }, label),
      h("div", { className: "fg-stat__value" }, value),
      hint ? h("div", { className: "fg-stat__hint" }, hint) : null);
  }
  function Tile({ label, value, style }) {
    return h("div", { className: "fg-tile", style }, h("span", null, label), h("strong", null, value));
  }
  function Chip({ active = false, children, ...rest }) {
    return h("button", { type: "button", "aria-pressed": active, className: "fg-choice", ...rest }, children);
  }
  function Input({ size, invalid = false, style, ...rest }) {
    return h("input", { "aria-invalid": invalid || undefined, style: { width: "100%", ...style }, ...rest });
  }
  window.CollegeForgeDesignSystem_e95e63 = { Button, Badge, VerdictBadge, SectionLabel, StatCard, Tile, Chip, Input };
})();
