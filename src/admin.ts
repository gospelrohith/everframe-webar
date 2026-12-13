type Theme = "love" | "birthday" | "wedding" | "anniversary" | "family" | "graduation" | "travel" | "friendship" | "general";
import { analyzeTargetImage, type TargetQualityAnalysis } from "./services/TargetQualityAnalyzer";
type Gift = { id: string; publicId: string; recipientName: string | null; status: string; theme: Theme; targets: number; updatedAt: string };
type TargetUpload = { mediaId: string; width: number; height: number; quality: TargetQualityAnalysis };
type VideoUpload = { deliveryMediaId: string; deliveryMediaIds: string[]; posterMediaId: string; width: number; height: number };

let csrfToken = "";

export function mountAdmin(root: HTMLElement): void {
  void new AdminExperience(root).start();
}

class AdminExperience {
  private selectedGift: Gift | undefined;
  private target: TargetUpload | undefined;
  private video: VideoUpload | undefined;
  private targetFile: File | undefined;

  constructor(private readonly root: HTMLElement) {}

  async start(): Promise<void> {
    try {
      csrfToken = await getCsrf();
      const gifts = await request<Gift[]>("/api/admin/gifts");
      this.renderDashboard(gifts);
    } catch {
      this.renderLogin();
    }
  }

  private renderLogin(error?: string): void {
    const form = document.createElement("form");
    form.className = "admin-card";
    const email = input("email", "Email", "email");
    const password = input("password", "Password", "password");
    const submit = button("primary-button", "Sign in");
    form.append(adminTitle("Everframe studio", "Sign in to manage gifts."), email.label, email.input, password.label, password.input, submit);
    if (error) form.append(note(error, true));
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.login(email.input.value, password.input.value);
    });
    this.root.replaceChildren(adminShell(form));
  }

  private async login(email: string, password: string): Promise<void> {
    try {
      const response = await request<{ csrfToken: string }>("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      csrfToken = response.csrfToken;
      this.renderDashboard(await request<Gift[]>("/api/admin/gifts"));
    } catch (error) {
      this.renderLogin(error instanceof Error ? error.message : "Sign-in failed.");
    }
  }

  private renderDashboard(gifts: Gift[], message?: string): void {
    const create = document.createElement("form");
    create.className = "admin-card create-gift";
    const recipient = input("recipient", "Recipient name (optional)");
    const sender = input("sender", "Sender name (optional)");
    const theme = document.createElement("select");
    for (const optionName of ["general", "love", "birthday", "wedding", "anniversary", "family", "graduation", "travel", "friendship"] as Theme[]) {
      const option = document.createElement("option"); option.value = optionName; option.textContent = optionName; theme.append(option);
    }
    const selectLabel = document.createElement("label"); selectLabel.textContent = "Theme"; selectLabel.append(theme);
    const submit = button("primary-button", "Create permanent gift");
    create.append(adminTitle("Create a gift", "The QR URL is created now and never needs to change."), recipient.label, recipient.input, sender.label, sender.input, selectLabel, submit);
    create.addEventListener("submit", (event) => { event.preventDefault(); void this.createGift({ recipientName: recipient.input.value || undefined, senderName: sender.input.value || undefined, theme: theme.value as Theme }); });

    const list = document.createElement("section");
    list.className = "admin-card";
    list.append(adminTitle("Gifts", "Drafts cannot be opened by recipients."));
    if (!gifts.length) list.append(note("No gifts yet. Create one to start.", false));
    for (const gift of gifts) {
      const row = document.createElement("button");
      row.type = "button"; row.className = "gift-row";
      row.textContent = `${gift.recipientName || "Untitled gift"} · ${gift.status} · ${gift.targets} target${gift.targets === 1 ? "" : "s"}`;
      row.addEventListener("click", () => { this.selectedGift = gift; this.renderComposer(); });
      list.append(row);
    }
    const children: Node[] = [adminTitle("Everframe studio", "A durable, camera-first AR gift platform."), create, list];
    if (message) children.splice(1, 0, note(message, false));
    this.root.replaceChildren(adminShell(...children));
  }

  private async createGift(inputData: { recipientName?: string; senderName?: string; theme: Theme }): Promise<void> {
    try {
      this.selectedGift = await request<Gift>("/api/admin/gifts", { method: "POST", body: JSON.stringify(inputData) });
      this.target = undefined; this.video = undefined; this.targetFile = undefined;
      this.renderComposer();
    } catch (error) { this.renderDashboard(await request<Gift[]>("/api/admin/gifts"), error instanceof Error ? error.message : "Unable to create gift."); }
  }

  private renderComposer(message?: string): void {
    const gift = this.selectedGift;
    if (!gift) return;
    const card = document.createElement("section"); card.className = "admin-card";
    const back = button("secondary-button", "← All gifts"); back.addEventListener("click", () => void this.start());
    const targetPicker = filePicker("Target photograph", "image/jpeg,image/png,image/webp");
    targetPicker.input.addEventListener("change", () => { const file = targetPicker.input.files?.[0]; if (file) void this.uploadTarget(file); });
    const videoPicker = filePicker("Memory video", "video/mp4,video/webm");
    videoPicker.input.addEventListener("change", () => { const file = videoPicker.input.files?.[0]; if (file) void this.uploadVideo(file); });
    const compile = button("primary-button", "Compile target and attach video");
    compile.disabled = !this.target || !this.video || !this.targetFile;
    compile.addEventListener("click", () => void this.compileAndAttach());
    const publish = button("secondary-button", gift.status === "published" ? "Published" : "Publish gift");
    publish.disabled = gift.targets < 1 && !this.target;
    publish.addEventListener("click", () => void this.publish());
    const qr = document.createElement("a"); qr.href = `/api/admin/gifts/${encodeURIComponent(gift.publicId)}/qr.svg`; qr.textContent = "Download print QR (SVG)"; qr.className = "admin-link";
    card.append(back, adminTitle(gift.recipientName || "Untitled gift", `Permanent URL: /g/${gift.publicId}`), targetPicker.label, targetPicker.input, targetPicker.status, videoPicker.label, videoPicker.input, videoPicker.status, compile, publish, qr);
    if (this.target) card.append(note(`Target check: ${this.target.quality.label}. ${this.target.quality.reasons[0]}`, this.target.quality.label === "Poor"));
    if (message) card.append(note(message, true));
    this.root.replaceChildren(adminShell(card));
  }

  private async uploadTarget(file: File): Promise<void> {
    this.targetFile = file;
    try {
      const [uploaded, quality] = await Promise.all([upload<Omit<TargetUpload, "quality">>(this.selectedGift!.id, "target_original", file), analyzeTargetImage(file)]);
      this.target = { ...uploaded, quality };
      this.renderComposer();
    } catch (error) { this.renderComposer(error instanceof Error ? error.message : "Target upload failed."); }
  }

  private async uploadVideo(file: File): Promise<void> {
    try {
      this.video = await upload<VideoUpload>(this.selectedGift!.id, "video_original", file);
      this.renderComposer();
    } catch (error) { this.renderComposer(error instanceof Error ? error.message : "Video upload or processing failed."); }
  }

  private async compileAndAttach(): Promise<void> {
    const gift = this.selectedGift; const target = this.target; const video = this.video; const targetFile = this.targetFile;
    if (!gift || !target || !video || !targetFile) return;
    try {
      const data = await compileMindTarget(targetFile);
      const dataCopy = new Uint8Array(data);
      const set = await upload<{ mediaId: string }>(gift.id, "target_set", new File([dataCopy.buffer as ArrayBuffer], "targets.mind", { type: "application/octet-stream" }));
      const targetAspect = target.height / target.width;
      const videoAspect = video.width / video.height;
      await request(`/api/admin/gifts/${gift.id}/targets`, { method: "POST", body: JSON.stringify({ targetSetMediaId: set.mediaId, compilerVersion: "mind-ar@1.2.5", targets: [{ targetOriginalMediaId: target.mediaId, videoDeliveryMediaId: video.deliveryMediaId, videoDeliveryMediaIds: video.deliveryMediaIds, posterMediaId: video.posterMediaId, targetAspectRatio: target.width / target.height, videoAspectRatio: videoAspect, qualityReport: target.quality, opening: { x: 0.5, y: targetAspect / 2, width: 1, height: targetAspect, rotation: 0 } }] }) });
      this.selectedGift = { ...gift, targets: 1 };
      this.renderComposer("Target compiled and attached. Print the original target image at its natural aspect ratio, then test before publishing.");
    } catch (error) { this.renderComposer(error instanceof Error ? error.message : "Target compilation failed."); }
  }

  private async publish(): Promise<void> {
    if (!this.selectedGift) return;
    try {
      await request(`/api/admin/gifts/${this.selectedGift.id}/status`, { method: "PATCH", body: JSON.stringify({ status: "published" }) });
      this.selectedGift = { ...this.selectedGift, status: "published", targets: Math.max(1, this.selectedGift.targets) };
      this.renderComposer("Published. Scan the downloaded QR code from a real print before sending it.");
    } catch (error) { this.renderComposer(error instanceof Error ? error.message : "Publishing failed."); }
  }
}

async function getCsrf(): Promise<string> { return (await request<{ csrfToken: string }>("/api/csrf")).csrfToken; }
async function request<T = unknown>(url: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(url, { ...init, credentials: "same-origin", headers: { "content-type": "application/json", "x-csrf-token": csrfToken, ...(init.headers ?? {}) } });
  if (!response.ok) { const body = await response.json().catch(() => ({ error: "Request failed." })) as { error?: string }; throw new Error(body.error ?? "Request failed."); }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}
async function upload<T>(giftId: string, kind: string, file: File): Promise<T> {
  const form = new FormData(); form.append("kind", kind); form.append("file", file);
  const response = await fetch(`/api/admin/gifts/${giftId}/media`, { method: "POST", credentials: "same-origin", headers: { "x-csrf-token": csrfToken }, body: form });
  if (!response.ok) { const body = await response.json().catch(() => ({ error: "Upload failed." })) as { error?: string }; throw new Error(body.error ?? "Upload failed."); }
  return response.json() as Promise<T>;
}
async function compileMindTarget(file: File): Promise<Uint8Array> {
  const image = new Image(); const sourceUrl = URL.createObjectURL(file); image.src = sourceUrl;
  try {
    await image.decode();
    const module = await import("mind-ar/dist/mindar-image.prod.js") as unknown as { Compiler: new () => { compileImageTargets(images: HTMLImageElement[], callback: (percent: number) => void): Promise<unknown>; exportData(): Uint8Array } };
    const compiler = new module.Compiler();
    await compiler.compileImageTargets([image], () => undefined);
    return compiler.exportData();
  } finally { URL.revokeObjectURL(sourceUrl); }
}
function adminShell(...children: Node[]): HTMLElement { const main = document.createElement("main"); main.className = "admin-shell"; main.append(...children); return main; }
function adminTitle(title: string, subtitle: string): HTMLElement { const header = document.createElement("header"); header.className = "admin-title"; header.append(Object.assign(document.createElement("h1"), { textContent: title }), Object.assign(document.createElement("p"), { textContent: subtitle })); return header; }
function input(id: string, labelText: string, type = "text"): { label: HTMLLabelElement; input: HTMLInputElement } { const label = document.createElement("label"); label.htmlFor = id; label.textContent = labelText; const element = document.createElement("input"); element.id = id; element.type = type; element.required = type === "email" || type === "password"; label.append(element); return { label, input: element }; }
function filePicker(labelText: string, accept: string): { label: HTMLLabelElement; input: HTMLInputElement; status: HTMLElement } { const label = document.createElement("label"); label.textContent = labelText; const element = document.createElement("input"); element.type = "file"; element.accept = accept; const status = note("Choose a file. Upload validation checks the actual bytes, not its filename.", false); label.append(element); return { label, input: element, status }; }
function note(value: string, error: boolean): HTMLElement { const element = document.createElement("p"); element.className = error ? "admin-note error-note" : "admin-note"; element.textContent = value; return element; }
function button(className: string, value: string): HTMLButtonElement { const element = document.createElement("button"); element.className = className; element.type = "button"; element.textContent = value; return element; }
