export type Theme =
  | "love"
  | "birthday"
  | "wedding"
  | "anniversary"
  | "family"
  | "graduation"
  | "travel"
  | "friendship"
  | "general";

export interface FrameOpening {
  /** Target-space units: target width is 1.0. */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
}

export interface GiftTarget {
  id: string;
  index: number;
  targetAspectRatio: number;
  opening: FrameOpening;
  videoUrl: string;
  videoSources?: Array<{ url: string; width: number; height: number; label: string }>;
  posterUrl?: string;
  videoAspectRatio: number;
}

export interface PublicGift {
  id: string;
  recipientName?: string;
  senderName?: string;
  message?: string;
  endingMessage?: string;
  theme: Theme;
  /** A single compiled MindAR data set; each target maps through its index. */
  targetSetUrl: string;
  targets: GiftTarget[];
  audioUrl?: string;
  secondSurprise?: { label: string; url: string };
}

export type TrackingState = "idle" | "scanning" | "found" | "grace" | "lost";
