/** The one tone set shared by every component (cards, badges, alerts, buttons in dialogs). */
export type Tone = "neutral" | "primary" | "success" | "warning" | "danger" | "info";

/** Tinted surface: cards, alerts, badges. */
export const toneSurface: Record<Tone, string> = {
  neutral: "bg-card text-card-foreground border-border",
  primary: "bg-primary/5 text-foreground border-primary/25",
  success: "bg-success/10 text-foreground border-success/25",
  warning: "bg-warning/10 text-foreground border-warning/40",
  danger: "bg-destructive/10 text-foreground border-destructive/25",
  info: "bg-info/10 text-foreground border-info/25",
};

/** Accent text/icon colour. Warning uses its dark foreground to stay readable. */
export const toneText: Record<Tone, string> = {
  neutral: "text-muted-foreground",
  primary: "text-primary",
  success: "text-success",
  warning: "text-warning-foreground dark:text-warning",
  danger: "text-destructive",
  info: "text-info",
};
